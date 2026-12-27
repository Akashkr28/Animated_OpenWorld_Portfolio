import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { heightAt } from '../world/heightfield'
import { MAILBOX, TOWER, ZONES } from '../world/layout'
import { world } from '../world/uniforms'
import { env } from '../world/environment'
import { zoneText } from '../../data/portfolio'
import { useGameStore } from '../../store/useGameStore'
import ZoneMarker from './ZoneMarker'
import { bulb } from '../world/glow'
import { NOT_REFLECTED } from '../world/mirror'
import { ice, paintedBrick, snow, timber } from './cabin/materials'
import { beamGeometry, beamMaterial, lensMaterial, updateBeam } from './lamps/beam'
import { paneMaterial, panes } from './lamps/flame'
import { buildLens, buildLighthouse, LENS_AT, TOP } from './lamps/lighthouseShape'

function Mailbox() {
  const flag = useRef()
  const y = heightAt(MAILBOX.x, MAILBOX.z)
  useFrame((_, dt) => {
    const near = useGameStore.getState().nearby?.id === 'contact'
    flag.current.rotation.z = THREE.MathUtils.damp(flag.current.rotation.z, near ? 0 : -Math.PI / 2, 8, dt)
  })
  return (
    <group position={[MAILBOX.x, y, MAILBOX.z]} rotation-y={Math.PI * 0.85}>
      <mesh position-y={0.6} castShadow>
        <boxGeometry args={[0.16, 1.2, 0.16]} />
        <meshStandardMaterial roughness={0.85} color="#6b4632" />
      </mesh>
      <mesh position-y={1.32} castShadow>
        <boxGeometry args={[0.62, 0.42, 0.95]} />
        <meshStandardMaterial roughness={0.85} color="#2fb7a8" />
      </mesh>
      <mesh position-y={1.53} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.31, 0.31, 0.95, 8, 1, false, 0, Math.PI]} />
        <meshStandardMaterial roughness={0.85} color="#2fb7a8" flatShading side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.38, 0.485]}>
        <boxGeometry args={[0.5, 0.42, 0.03]} />
        <meshStandardMaterial roughness={0.85} color="#1f8a80" />
      </mesh>
      <group ref={flag} position={[0.36, 1.3, 0.1]}>
        <mesh position-y={0.25}>
          <boxGeometry args={[0.04, 0.5, 0.04]} />
          <meshStandardMaterial roughness={0.85} color="#ff7a59" />
        </mesh>
        <mesh position={[0, 0.43, 0.13]}>
          <boxGeometry args={[0.04, 0.2, 0.26]} />
          <meshStandardMaterial roughness={0.85} color="#ff7a59" />
        </mesh>
      </group>
    </group>
  )
}

export default function ContactTower() {
  const y = heightAt(TOWER.x, TOWER.z)
  const head = useRef(), winter = useRef()
  const parts = useMemo(() => {
    const { glass, ...tower } = buildLighthouse()
    return { tower, lens: buildLens(), beam: beamGeometry(), glass: panes(12, 1.24, glass[0] - LENS_AT, glass[1] - LENS_AT, -Math.PI / 6), clear: paneMaterial(5, 0.35) }
  }, [])
  useEffect(() => () => [...Object.values(parts.tower), ...Object.values(parts.lens), parts.beam, parts.glass, parts.clear].forEach((p) => p.dispose()), [parts])

  useFrame(() => {
    const angle = world.uTime.value * 0.5
    head.current.rotation.y = angle
    updateBeam(angle)
    winter.current.visible = env.seasonMix.winter > 0.02
  })

  return (
    <>
      <ZoneMarker zone={{ ...ZONES.contact, x: MAILBOX.x, z: MAILBOX.z }} label={zoneText.contact.label} height={6} />
      <group position={[TOWER.x, y, TOWER.z]}>
        <mesh geometry={parts.tower.body} material={paintedBrick} castShadow receiveShadow />
        <mesh geometry={parts.tower.solid} material={timber} castShadow receiveShadow />
        <mesh geometry={parts.tower.glow} material={bulb('#ffb45a')} />
        <group ref={winter}>
          <mesh geometry={parts.tower.snow} material={snow} receiveShadow />
          <mesh geometry={parts.tower.ice} material={ice} layers={NOT_REFLECTED} />
        </group>
        <group ref={head} position-y={LENS_AT}>
          <mesh geometry={parts.lens.glass} material={lensMaterial} />
          <mesh geometry={parts.lens.frame} material={timber} />
          {[0, Math.PI].map((a) => <mesh key={a} rotation-y={a} geometry={parts.beam} material={beamMaterial} renderOrder={6} layers={NOT_REFLECTED} frustumCulled={false} />)}
        </group>
        <mesh position-y={LENS_AT} geometry={parts.glass} material={parts.clear} renderOrder={5} layers={NOT_REFLECTED} />
      </group>
      <Mailbox />
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[TOP / 2 + 2, 3.1]} position={[TOWER.x, y + TOP / 2 + 2, TOWER.z]} />
        <CuboidCollider args={[0.35, 0.9, 0.5]} position={[MAILBOX.x, heightAt(MAILBOX.x, MAILBOX.z) + 0.9, MAILBOX.z]} rotation={[0, Math.PI * 0.85, 0]} />
      </RigidBody>
    </>
  )
}
