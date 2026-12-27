import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { prefersReducedMotion } from '../../../lib/device'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { MILL } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { world } from '../../world/uniforms'
import { canvas } from '../camp/canvas'
import { glass, ice, plaster, snow, timber } from '../cabin/materials'
import { life } from '../cabin/life'
import { buildCap, buildTower, HUB } from './millShape'
import { TOP } from './plan'
import { buildSails } from './sails'
import { buildYard } from './yard'

const { cart, sacks, turn } = MILL
const VEER = 0.65 // how far the cap turns either side of the door to face the wind
const FAR = 95 // metres past which the sacks, cart and fence are too small to see
const lit = new THREE.MeshBasicMaterial({ vertexColors: true })

// How fast the sails turn, in radians a second. A light breeze only just moves them.
const pace = (wind, t) => (0.1 + wind * 0.72) * (1 + Math.sin(t * 0.37) * 0.09 + Math.sin(t * 0.93 + 2) * 0.06)

export default function Windmill() {
  const y = heightAt(MILL.x, MILL.z), top = useRef(), sails = useRef(), winter = useRef([]), small = useRef()
  const { tower, cap, rotor, yard } = useMemo(() => ({ tower: buildTower(), cap: buildCap(), rotor: buildSails(), yard: buildYard() }), [])
  useEffect(() => () => [tower, cap, rotor, yard.parts].forEach((set) => Object.values(set).forEach((g) => g.dispose())), [tower, cap, rotor, yard])
  const move = useRef({ speed: 0.25, still: prefersReducedMotion() })

  useFrame((_, raw) => {
    const dt = Math.min(Math.max(raw, 0), 0.1), m = move.current, t = world.uTime.value
    for (const g of winter.current) if (g) g.visible = env.seasonMix.winter > 0.02
    small.current.visible = Math.hypot(player.position.x - MILL.x, player.position.z - MILL.z) < FAR
    // Dark rooms by day, lamplight after dusk.
    lit.color.setScalar(0.07 + env.dark * 0.92 * (0.7 + life.fire * 0.3))
    if (m.still) return
    // Heavy, so they take a while to answer the wind, and whichever sail is falling hurries them a little.
    m.speed += (pace(env.wind, t) - m.speed) * (1 - Math.exp(-dt * 0.45))
    sails.current.rotation.z -= dt * m.speed * (1 + Math.sin(sails.current.rotation.z) * 0.05)
    // The cap creeps round to face the wind. Sails point back the way it blows from.
    const into = Math.atan2(-Math.cos(env.windAngle), -Math.sin(env.windAngle)) - turn
    top.current.rotation.y += (Math.sin(into) * VEER * (Math.cos(into) < 0 ? 0.6 : 1) - top.current.rotation.y) * (1 - Math.exp(-dt * 0.12))
  })

  const snowOn = (i) => (g) => { winter.current[i] = g }
  return (
    <>
      <group position={[MILL.x, y, MILL.z]} rotation-y={turn}>
        <mesh geometry={tower.walls} material={plaster} castShadow receiveShadow />
        <mesh geometry={tower.solid} material={timber} castShadow receiveShadow />
        <mesh geometry={tower.glow} material={lit} />
        <mesh geometry={tower.glass} material={glass} layers={NOT_REFLECTED} />
        <group ref={small}>
          <mesh geometry={yard.parts.solid} material={timber} castShadow receiveShadow />
          <mesh geometry={yard.parts.canvas} material={canvas} castShadow receiveShadow />
          <mesh ref={snowOn(3)} geometry={yard.parts.snow} material={snow} receiveShadow />
        </group>
        <group ref={snowOn(0)}>
          <mesh geometry={tower.snow} material={snow} receiveShadow />
          <mesh geometry={tower.ice} material={ice} layers={NOT_REFLECTED} />
        </group>
        <group ref={top} position-y={TOP}>
          <mesh geometry={cap.solid} material={timber} castShadow receiveShadow />
          <group ref={snowOn(1)}>
            <mesh geometry={cap.snow} material={snow} receiveShadow />
            <mesh geometry={cap.ice} material={ice} layers={NOT_REFLECTED} />
          </group>
          {/* The axle tips up a little, so the sails swing clear of the balcony. */}
          <group position={[0, HUB.y, HUB.z]} rotation-x={-HUB.tilt}>
            <group ref={sails} rotation-z={0.5}>
              <mesh geometry={rotor.solid} material={timber} castShadow receiveShadow />
              <mesh geometry={rotor.canvas} material={canvas} castShadow receiveShadow />
              <mesh ref={snowOn(2)} geometry={rotor.snow} material={snow} receiveShadow />
            </group>
          </group>
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[4.2, 2.7]} position={[MILL.x, y + 4.2, MILL.z]} />
      </RigidBody>
      <RigidBody type="fixed" colliders={false} position={[MILL.x, y, MILL.z]} rotation={[0, turn, 0]}>
        <CuboidCollider args={[0.85, 0.4, 0.55]} position={[0, 0, 3.1]} />
        <CuboidCollider args={[0.95, 0.7, 0.72]} position={[cart.x, 0.6, cart.z]} rotation={[0, cart.turn, 0]} />
        <CylinderCollider args={[0.45, 0.6]} position={[sacks.x, 0.45, sacks.z]} />
        {yard.spans.map(({ at, turn: a, half }) => <CuboidCollider key={at.join()} args={[half, 0.5, 0.09]} position={at} rotation={[0, a, 0]} />)}
      </RigidBody>
    </>
  )
}
