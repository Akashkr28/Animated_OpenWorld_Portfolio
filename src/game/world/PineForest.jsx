import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { PINE_MIX } from './pines'

const REACH = { full: [34, 88], light: [16, 48] } // metres each level of detail lasts
const MARGIN = 3 // trees switch back a little later than they switched, so none flicker at the line
const MOVED = 2.5
const dummy = new THREE.Object3D(), color = new THREE.Color()

// Hundreds of pines from a handful of draws. Each kind has three instanced meshes, near to far, and
// every tree moves between them as the camera travels.
export default function PineForest({ kit, items, dense }) {
  const camera = useThree((s) => s.camera)
  const kinds = useMemo(() => {
    const kinds = PINE_MIX.map(() => [])
    for (const item of items) {
      let roll = Math.abs(Math.sin(item.x * 12.9898 + item.z * 78.233) * 43758.5453) % 1, k = 0
      while (k < PINE_MIX.length - 1 && roll > PINE_MIX[k]) roll -= PINE_MIX[k++]
      dummy.position.set(item.x, item.y - 0.12, item.z)
      dummy.rotation.set(0, item.rot, 0)
      dummy.scale.setScalar(item.scale)
      dummy.updateMatrix()
      const shift = Math.sin(item.rot * 7) * 0.07
      kinds[item.kind ?? k].push({ x: item.x, z: item.z, matrix: dummy.matrix.clone(), color: [item.tint * (1 + shift), item.tint, item.tint * (1 - shift)], level: -1 })
    }
    return kinds
  }, [items])

  const meshes = useMemo(() => kinds.map((trees, k) => kit.levels[k].map((geometry, level) => {
    const mesh = new THREE.InstancedMesh(geometry, kit.material, Math.max(1, trees.length))
    mesh.setColorAt(0, color.set('#ffffff'))
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.castShadow = level < 2 // the last level is always beyond the shadows' reach
    mesh.customDepthMaterial = kit.depth
    return mesh
  })), [kinds, kit])
  useEffect(() => () => meshes.flat().forEach((m) => m.dispose()), [meshes])

  const last = useRef(new THREE.Vector3(Infinity))
  useFrame(() => {
    if (last.current.distanceToSquared(camera.position) < MOVED * MOVED) return
    last.current.copy(camera.position)
    const [near, mid] = REACH[dense ? 'full' : 'light']
    kinds.forEach((trees, k) => {
      let changed = false
      for (const tree of trees) {
        const d = Math.hypot(tree.x - camera.position.x, tree.z - camera.position.z)
        const edge = (limit, level) => limit + (tree.level >= 0 && tree.level <= level ? MARGIN : 0)
        const level = d < edge(near, 0) ? 0 : d < edge(mid, 1) ? 1 : 2
        if (level !== tree.level) { tree.level = level; changed = true }
      }
      if (!changed) return
      const counts = [0, 0, 0]
      for (const tree of trees) {
        const mesh = meshes[k][tree.level], i = counts[tree.level]++
        mesh.setMatrixAt(i, tree.matrix)
        mesh.setColorAt(i, color.setRGB(...tree.color))
      }
      meshes[k].forEach((mesh, level) => {
        mesh.count = counts[level]
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
      })
    })
  })
  return meshes.flat().map((mesh, i) => <primitive key={i} object={mesh} />)
}
