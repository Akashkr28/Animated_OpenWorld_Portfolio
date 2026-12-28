import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { homes } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { Smoke } from '../cabin/CabinLife'
import { glass, ice, paintedBrick, room, snow, timber } from '../cabin/materials'
import { flame, flameGeometry, pane, paneGeometry } from '../lamps/flame'
import Keeper from './Keeper'
import { MODELS } from './models'

// One building from the config in data/village.js: its model, whatever moves on it, and its keeper at the door.
export function Home({ home, model }) {
  const { build, Live } = model, y = heightAt(home.x, home.z), winter = useRef()
  const { parts, boards } = useMemo(() => {
    const parts = build(home)
    // Painted on the boards, and lit a little by itself so it can be read after dark.
    const boards = [].concat(parts.sign ?? []).map((sign) => ({ ...sign, material: new THREE.MeshStandardMaterial({ map: sign.texture, transparent: true, depthWrite: false, roughness: 0.75, emissive: '#ffffff', emissiveMap: sign.texture, emissiveIntensity: 0.3 }) }))
    return { parts, boards }
  }, [build, home])
  useEffect(() => () => {
    [parts.timber, parts.brick, parts.room, parts.glass, parts.ice, ...(parts.snow ?? []), ...boards.flatMap((b) => [b.texture, b.material, b.geometry])].forEach((p) => p?.dispose())
  }, [parts, boards])
  useFrame(() => { winter.current.visible = env.seasonMix.winter > 0.02; for (const { material } of boards) material.emissiveIntensity = 0.34 + env.dark * 0.28 })
  return (
    <group position={[home.x, y, home.z]} rotation-y={home.turn}>
      {parts.timber && <mesh geometry={parts.timber} material={timber} castShadow receiveShadow />}
      {parts.brick && <mesh geometry={parts.brick} material={paintedBrick} castShadow receiveShadow />}
      {parts.room && <mesh geometry={parts.room} material={room} />}
      {parts.glass && <mesh geometry={parts.glass} material={glass} layers={NOT_REFLECTED} />}
      {boards.map((b) => <mesh key={b.at.join()} position={b.at} rotation={b.turn ?? [0, 0, 0]} material={b.material} geometry={b.geometry}>{b.size && <planeGeometry args={b.size} />}</mesh>)}
      <group ref={winter}>
        {parts.snow?.map((g, i) => <mesh key={i} geometry={g} material={snow} receiveShadow />)}
        {parts.ice && <mesh geometry={parts.ice} material={ice} layers={NOT_REFLECTED} />}
      </group>
      {parts.lamp && (
        <group position={parts.lamp.position} scale={parts.lamp.size}>
          <mesh geometry={flameGeometry} material={flame} renderOrder={3} frustumCulled={false} />
          <mesh geometry={paneGeometry} material={pane} renderOrder={4} layers={NOT_REFLECTED} />
        </group>
      )}
      {parts.smoke && <Smoke {...parts.smoke} />}
      {Live && <Live parts={parts} home={home} />}
      <RigidBody type="fixed" colliders={false}>
        {parts.colliders.map(({ box, at, turn = 0 }) => <CuboidCollider key={at.join()} args={box} position={at} rotation={[0, turn, 0]} />)}
      </RigidBody>
    </group>
  )
}

export default function Village() {
  return homes.filter((h) => !h.project.zone).map((home) => (
    <group key={home.id}>
      <Home home={home} model={MODELS[home.model]} />
      <Keeper home={home} />
    </group>
  ))
}
