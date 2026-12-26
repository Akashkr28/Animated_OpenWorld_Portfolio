import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { world } from '../../world/uniforms'
import { waveHeight } from '../../world/waves'
import { afloat, snow, timber } from '../cabin/materials'
import { boatCut } from './boatCut'
import { buildBoat, buildMooring, CLEAT, RING } from './boatShape'
import { frameOf, POST_OUT, RAIL_LOW } from './frame'

const NEAR = 70, SEEN = 170 // metres: beyond the first the ropes hold still, beyond the second it all rests
const a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)

// Rides the sea's own waves: lifted by the water under it, and tipped by how it slopes from end to
// end and side to side. Heavy enough to lag a little behind.
export default function Boat({ x, z }) {
  const hull = useRef(), drifts = useRef()
  const { parts, rest, posts } = useMemo(() => {
    const pier = frameOf('pier'), mooring = buildMooring()
    const post = (u) => { const k = Math.round(u / pier.spacing) * pier.spacing, [px, pz] = pier.at(k, -(pier.width + POST_OUT)); return new THREE.Vector3(px + 0.1, pier.top(k) + RAIL_LOW - 0.3, pz) }
    const u = z - pier.a.z
    return { parts: buildBoat(), rest: mooring, posts: [[RING, post(u + 3.6)], [CLEAT, post(u - 3.2)]] }
  }, [z])
  const lines = useMemo(() => posts.map(() => {
    const line = rest.clone()
    // Its shape changes every frame but never strays from the boat, so one fixed bound does for hiding it.
    line.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 0.5, z), 6)
    return line
  }), [posts, rest, x, z])
  const pose = useRef({ y: 0, pitch: 0, roll: 0 })

  const all = useRef()
  useFrame(({ camera }, dt) => {
    all.current.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < SEEN
    if (!all.current.visible) return
    const g = hull.current, s = pose.current, t = world.uTime.value, ease = 1 - Math.exp(-Math.min(dt, 0.1) * 5)
    // The bow points out to sea, along +z.
    const bow = waveHeight(x, z + 1.7), stern = waveHeight(x, z - 1.7), left = waveHeight(x - 0.7, z), right = waveHeight(x + 0.7, z)
    s.y += ((bow + stern + left + right) / 4 - 0.035 - s.y) * ease
    s.pitch += (Math.atan2(bow - stern, 3.4) * 0.8 - s.pitch) * ease
    s.roll += (Math.atan2(left - right, 1.4) * 0.6 + Math.sin(t * 1.3) * 0.018 - s.roll) * ease
    const swing = Math.sin(t * 0.31) * 0.035 + Math.sin(t * 0.17 + 1) * 0.03, out = Math.sin(t * 0.23) * 0.12
    g.position.set(x + out, s.y, z + Math.sin(t * 0.19) * 0.1)
    g.rotation.set(s.roll, -Math.PI / 2 + swing, s.pitch, 'YXZ')
    g.updateMatrixWorld()
    boatCut.value.set(g.position.x, g.position.z, Math.cos(g.rotation.y), Math.sin(g.rotation.y))
    drifts.current.visible = env.seasonMix.winter > 0.02
    if (camera.position.distanceTo(g.position) > NEAR) return

    posts.forEach(([ring, post], i) => {
      a.copy(ring).applyMatrix4(g.matrixWorld)
      b.copy(post)
      const span = a.distanceTo(b), slack = Math.max(0.06, 0.55 - (span - 2.2) * 0.35)
      along.subVectors(b, a).normalize()
      side.crossVectors(along, UP).normalize()
      up.crossVectors(side, along)
      const from = rest.attributes.position, to = lines[i].attributes.position
      for (let k = 0; k < from.count; k++) {
        const u = from.getX(k)
        mid.lerpVectors(a, b, u).addScaledVector(up, from.getY(k)).addScaledVector(side, from.getZ(k))
        to.setXYZ(k, mid.x, mid.y - slack * 4 * u * (1 - u), mid.z)
      }
      to.needsUpdate = true
    })
  })
  return (
    <group ref={all}>
      <group ref={hull}>
        <mesh geometry={parts.wood} material={afloat} castShadow receiveShadow />
        <mesh ref={drifts} geometry={parts.snow} material={snow} receiveShadow />
      </group>
      {lines.map((geometry, i) => <mesh key={i} geometry={geometry} material={timber} castShadow />)}
    </group>
  )
}
