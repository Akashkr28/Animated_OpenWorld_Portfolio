import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { player } from '../player/playerState'
import { mirror } from './mirror'
import { rainUniforms } from './rain'

const SIZE = 128 // each side of the cube
const EVERY = 10 // frames between sides, so a full turn takes about a second

// Takes the picture of the surroundings one side at a time, which keeps it cheap. Grass, weather and
// the robot himself sit on another layer and are left out.
export default function Reflections() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const count = useRef(0)
  const rig = useMemo(() => {
    const target = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    const cube = new THREE.CubeCamera(0.4, 260, target)
    cube.coordinateSystem = gl.coordinateSystem
    cube.updateCoordinateSystem()
    return { target, cube }
  }, [gl])

  const [blank] = useState(() => mirror.uMirror.value)
  useEffect(() => {
    return () => {
      mirror.uMirrorOn.value = 0
      mirror.uMirror.value = blank
      rig.target.dispose()
      count.current = 0
    }
  }, [rig, blank])

  useFrame(() => {
    const n = count.current++
    // The first full turn happens at once, so nothing ever reflects a blank.
    if (n > 5 && n % EVERY) return
    const side = n <= 5 ? n : (n / EVERY) % 6
    const { cube, target } = rig, shadows = gl.shadowMap
    if (side === 0 || n <= 5) cube.position.set(player.position.x, player.position.y + 1.1, player.position.z)
    cube.updateMatrixWorld()
    const before = gl.getRenderTarget(), auto = shadows.autoUpdate, due = shadows.needsUpdate
    shadows.autoUpdate = shadows.needsUpdate = false // reuse this frame's shadows
    // Puddles mirror this picture and are in it too. They go back to a plain sky while it's being taken.
    mirror.uMirrorOn.value = 0
    mirror.uMirror.value = blank
    gl.setRenderTarget(target, side)
    gl.render(scene, cube.children[side])
    gl.setRenderTarget(before)
    shadows.autoUpdate = auto
    shadows.needsUpdate = due
    if (side === 0 || n <= 5) rainUniforms.uMirrorAt.value.copy(cube.position)
    if (n >= 5) {
      mirror.uMirror.value = target.texture
      mirror.uMirrorOn.value = 1
    }
  })
  return null
}
