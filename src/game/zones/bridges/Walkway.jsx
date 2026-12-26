import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { NOT_REFLECTED } from '../../world/mirror'
import { ice, snow, timber } from '../cabin/materials'
import { buildWalkway } from './walkwayShape'

// The part you can stand on. It's the same set of plain blocks it has always been.
function deckColliders({ a, b, ya, yb, arch, width, pieces }) {
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz)
  const heightOn = (t) => ya + (yb - ya) * t + arch * Math.sin(Math.PI * t)
  return Array.from({ length: pieces }, (_, i) => {
    const t0 = i / pieces, t1 = (i + 1) / pieces, tm = (t0 + t1) / 2
    const rise = heightOn(t1) - heightOn(t0), run = length / pieces
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(rise, run), yaw, 0, 'YXZ')), 'XYZ')
    return { position: [a.x + dx * tm, heightOn(tm) - 0.14, a.z + dz * tm], rotation: [e.x, e.y, e.z], half: [width, 0.12, Math.hypot(rise, run) / 2 + 0.05] }
  })
}

export default function Walkway({ frame }) {
  const winter = useRef()
  const { parts, colliders } = useMemo(() => ({ parts: buildWalkway(frame), colliders: deckColliders(frame) }), [frame])
  useFrame(() => { winter.current.visible = env.seasonMix.winter > 0.02 })
  return (
    <>
      <group matrix={frame.matrix} matrixAutoUpdate={false}>
        <mesh geometry={parts.wood} material={timber} castShadow receiveShadow />
        <group ref={winter}>
          <mesh geometry={parts.snow} material={snow} receiveShadow />
          {parts.ice && <mesh geometry={parts.ice} material={ice} layers={NOT_REFLECTED} />}
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}>
        {colliders.map((c, i) => <CuboidCollider key={i} args={c.half} position={c.position} rotation={c.rotation} />)}
      </RigidBody>
    </>
  )
}
