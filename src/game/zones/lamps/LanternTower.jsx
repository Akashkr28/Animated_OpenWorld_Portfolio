import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { landmark } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { ice, snow, timber } from '../cabin/materials'
import { paneMaterial, panes } from './flame'
import { buildLanternTower, LAMP_AT, ROOM } from './towerShape'

// Its lantern's flame and glass are drawn with all the others, in LampPosts.
export default function LanternTower() {
  const { x, z } = landmark('isle'), y = heightAt(x, z), winter = useRef()
  const parts = useMemo(() => {
    const { half, floor, top } = ROOM
    return { ...buildLanternTower(), glass: panes(4, half * Math.SQRT2, floor + 0.2 - LAMP_AT, top - 0.1 - LAMP_AT, Math.PI / 12), clear: paneMaterial(3.4, 0.55) }
  }, [])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose()), [parts])
  useFrame(() => { winter.current.visible = env.seasonMix.winter > 0.02 })
  return (
    <>
      <group position={[x, y, z]}>
        <mesh geometry={parts.solid} material={timber} castShadow receiveShadow />
        <mesh position-y={LAMP_AT} geometry={parts.glass} material={parts.clear} renderOrder={5} layers={NOT_REFLECTED} />
        <group ref={winter}>
          <mesh geometry={parts.snow} material={snow} castShadow receiveShadow />
          <mesh geometry={parts.ice} material={ice} layers={NOT_REFLECTED} />
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[2.5, 1.5]} position={[x, y + 2.5, z]} />
      </RigidBody>
    </>
  )
}
