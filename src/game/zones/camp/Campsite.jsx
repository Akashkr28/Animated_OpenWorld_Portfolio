import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { fire, LAMP, updateCampfire } from '../../world/campfire'
import { shaped } from '../../world/glow'
import { heightAt } from '../../world/heightfield'
import { CAMP } from '../../world/layout'
import { Smoke } from '../cabin/CabinLife'
import { charred, heat, snow, timber } from '../cabin/materials'
import { buildCamp } from './camp'
import { canvas } from './canvas'
import Flames from './Flames'

const { tent } = CAMP
const lampAt = [tent.x + tent.face[0] * LAMP.along, LAMP.height, tent.z + tent.face[1] * LAMP.along]
const smoulder = () => 0.4 + (1 - fire.heat) * 0.6 // thicker once rain has put it out

export default function Campsite() {
  const y = heightAt(CAMP.x, CAMP.z)
  const drifts = useRef()
  const parts = useMemo(buildCamp, [])
  const flame = useMemo(() => shaped(new THREE.MeshBasicMaterial({ color: '#ffb95e' })), [])
  useFrame((_, dt) => {
    updateCampfire(Math.min(dt, 0.1))
    heat.value = Math.max(0, fire.heat * fire.flicker)
    drifts.current.visible = env.seasonMix.winter > 0.02
    flame.color.set('#ffb95e').multiplyScalar(0.6 + env.dark * 0.32)
  })
  return (
    <>
      <group position={[CAMP.x, y, CAMP.z]}>
        <mesh geometry={parts.solid} material={timber} castShadow receiveShadow />
        <mesh geometry={parts.canvas} material={canvas} castShadow receiveShadow />
        <mesh geometry={parts.fire} material={charred} castShadow receiveShadow />
        <mesh ref={drifts} geometry={parts.snow} material={snow} castShadow receiveShadow />
        <mesh position={lampAt} material={flame}><cylinderGeometry args={[0.092, 0.092, 0.27, 6]} /></mesh>
        <Flames />
        <Smoke position={[0, 1.05, 0]} size={0.62} amount={smoulder} />
      </group>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[1.2, 1.7]} position={[CAMP.x + tent.x, y + 1.2, CAMP.z + tent.z]} />
        <CylinderCollider args={[0.5, 0.65]} position={[CAMP.x, y + 0.5, CAMP.z]} />
      </RigidBody>
    </>
  )
}
