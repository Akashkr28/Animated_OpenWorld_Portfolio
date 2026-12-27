import { useEffect, useMemo, useRef } from 'react'
import { Object3D } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { heightAt, mulberry32 } from '../world/heightfield'
import { stones, ZONES } from '../world/layout'
import { env } from '../world/environment'
import { snow } from './cabin/materials'
import { boulder, rockMaterial } from './Yard'
import { stoneCap, stoneGeometry, stoneMaterial } from './journey/standingStone'
import { zoneText } from '../../data/portfolio'
import { useGameStore } from '../../store/useGameStore'
import ZoneMarker from './ZoneMarker'

const packing = [boulder(7, 1), boulder(21, 1)], place = new Object3D()

function Stone({ stone }) {
  const revealed = useGameStore((s) => !!s.milestonesSeen[stone.index])
  const winter = useRef()
  const y = heightAt(stone.x, stone.z), yaw = Math.atan2(stone.triggerX - stone.x, stone.triggerZ - stone.z)
  const parts = useMemo(() => {
    const rand = mulberry32(stone.index * 7 + 3)
    const geometry = stoneGeometry(stone.index * 13 + 5)
    return {
      geometry, material: stoneMaterial(stone.index + 1),
      cap: stoneCap(geometry, 1100 + stone.index),
      foot: mergeGeometries(Array.from({ length: 6 }, (_, k) => {
        const a = (k / 6) * 6.283 + rand(), r = 0.62 + rand() * 0.22
        place.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r * 0.7)
        place.rotation.set(rand(), rand() * 6, rand())
        place.scale.setScalar(0.13 + rand() * 0.13)
        place.updateMatrix()
        return packing[k % 2].clone().applyMatrix4(place.matrix)
      })),
    }
  }, [stone.index])
  useEffect(() => () => { parts.geometry.dispose(); parts.material.dispose(); parts.cap.dispose(); parts.foot.dispose() }, [parts])
  useFrame((_, dt) => {
    const awake = parts.material.userData.awake
    awake.value += ((revealed ? 1 : 0) - awake.value) * (1 - Math.exp(-2.5 * dt))
    winter.current.visible = env.seasonMix.winter > 0.02
  })
  return (
    <group position={[stone.x, y, stone.z]} rotation-y={yaw}>
      <mesh geometry={parts.geometry} material={parts.material} castShadow receiveShadow />
      <mesh geometry={parts.foot} material={rockMaterial} receiveShadow />
      <mesh ref={winter} geometry={parts.cap} material={snow} receiveShadow />
    </group>
  )
}

export default function JourneyPath() {
  return (
    <>
      <ZoneMarker zone={ZONES.journey} label={zoneText.journey.label} height={11} />
      {stones.map((s) => <Stone key={s.index} stone={s} />)}
      <RigidBody type="fixed" colliders={false}>
        {stones.map((s) => <CylinderCollider key={s.index} args={[1.2, 0.68]} position={[s.x, heightAt(s.x, s.z) + 1, s.z]} />)}
      </RigidBody>
    </>
  )
}
