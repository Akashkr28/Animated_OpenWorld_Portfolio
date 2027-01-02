import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { heightAt } from '../world/heightfield'
import { HOUSE, ROOM, ZONES } from '../world/layout'
import { camera, seeThrough } from '../player/playerState'
import { zoneText } from '../../data/portfolio'
import { sfx } from '../../lib/audio'
import LazyInterior from './cabin/LazyInterior'
import ZoneMarker from './ZoneMarker'
import { env } from '../world/environment'
import { NOT_REFLECTED } from '../world/mirror'
import { buildCabin, D, DOOR_H, DOOR_W, H, HINGE, T, W } from './cabin/cabin'
import { GroundLight, Lantern, Smoke, SnowSlides } from './cabin/CabinLife'
import { updateIndoors } from './cabin/indoors'
import { life, updateLife } from './cabin/life'
import { glass, ice, room, snow, timber, updateCabinLight } from './cabin/materials'
import { buildIcicles, buildSnow } from './cabin/snow'

const ROOF = 2.8
const SIDE = (D - DOOR_W) / 2

// What the visitor bumps into, as [centre, full size]. The cabin is drawn around these same boxes.
const WALLS = [
  [[0, H / 2, -D / 2 + T / 2], [W, H, T]],
  [[0, H / 2, D / 2 - T / 2], [W, H, T]],
  [[-W / 2 + T / 2, H / 2, 0], [T, H, D]],
]
const FRONT = [
  [[W / 2 - T / 2, H / 2, -(DOOR_W + SIDE) / 2], [T, H, SIDE]],
  [[W / 2 - T / 2, H / 2, (DOOR_W + SIDE) / 2], [T, H, SIDE]],
  [[W / 2 - T / 2, (H + DOOR_H) / 2, 0], [T, H - DOOR_H, DOOR_W]],
]
const FURNITURE = [
  [[ROOM.desk[0], 0.4, ROOM.desk[1]], [0.85, 0.8, 2]],
  [[ROOM.stool[0], 0.22, ROOM.stool[1]], [0.4, 0.44, 0.4]],
  [[ROOM.bed[0], 0.33, ROOM.bed[1]], [2.4, 0.66, 1.26]],
  [[ROOM.shelf[0], 1.2, ROOM.shelf[1]], [1.82, 2.4, 0.4]],
  [[ROOM.plant[0], 0.3, ROOM.plant[1]], [0.5, 0.6, 0.5]],
  [[ROOM.stove[0], 0.5, ROOM.stove[1]], [0.6, 1, 0.6]],
  [[-2.28, 0.18, 2.99], [0.54, 0.36, 0.42]], // firewood
]

// The camera may look through furniture, which fades, but never through a wall.
const lookPast = (collider) => { if (!collider) return; seeThrough.add(collider.handle); return () => seeThrough.delete(collider.handle) }

// The door wall, porch and door. The warm cards behind the front windows are only for the view from outside.
function Front({ parts, snows, icicles }) {
  const cards = useRef()
  useFrame(() => { cards.current.visible = !camera.inside })
  return (
    <group>
      <mesh geometry={parts.front} material={timber} castShadow receiveShadow />
      <mesh ref={cards} geometry={parts.roomFront} material={room} />
      <mesh geometry={parts.glassFront} material={glass} layers={NOT_REFLECTED} />
      <Lantern geometry={parts.lamp} />
      <Door parts={parts} />
      <Winter snows={snows.front} icicles={icicles.front} />
    </group>
  )
}

// Opens a crack as the visitor comes near, and all the way once they're at the step.
function Door({ parts }) {
  const hinge = useRef()
  const wreath = useRef(), light = useRef()
  useFrame(() => {
    light.current.visible = !camera.inside
    hinge.current.rotation.y = life.door
    wreath.current.visible = env.seasonMix.winter > 0.5
  })
  return (
    <group ref={hinge} position={[HINGE.x, 0, HINGE.z]}>
      <mesh geometry={parts.leaf} material={timber} castShadow receiveShadow />
      <mesh ref={light} geometry={parts.leafLight} material={room} />
      <mesh ref={wreath} geometry={parts.leaves} material={timber} castShadow />
    </group>
  )
}

// Grows and melts with the season, so the cabin is bare wood and shingles the rest of the year.
function Winter({ snows, icicles }) {
  const group = useRef()
  useFrame(() => {
    group.current.visible = env.seasonMix.winter > 0.02
  })
  return (
    <group ref={group}>
      <mesh geometry={snows} material={snow} castShadow receiveShadow />
      <mesh geometry={icicles} material={ice} layers={NOT_REFLECTED} />
    </group>
  )
}

export default function AboutHouse() {
  const y = heightAt(HOUSE.x, HOUSE.z), cards = useRef()
  const { parts, snows, icicles } = useMemo(() => ({ parts: buildCabin(), snows: buildSnow(), icicles: buildIcicles() }), [])
  useFrame((_, dt) => {
    if (updateLife(Math.min(dt, 0.1))) sfx('door')
    updateCabinLight()
    updateIndoors()
    // From outside, each window shows a painted room. From inside they'd be in the way of the view.
    cards.current.visible = !camera.inside
  })

  return (
    <>
      <ZoneMarker zone={{ ...ZONES.about, x: HOUSE.x, z: HOUSE.z }} label={zoneText.about.label} height={11} base={6.6} />
      <group position={[HOUSE.x, y, HOUSE.z]}>
        <mesh geometry={parts.shell} material={timber} castShadow receiveShadow />
        <mesh ref={cards} geometry={parts.room} material={room} />
        <mesh geometry={parts.glass} material={glass} layers={NOT_REFLECTED} />
        <Winter snows={snows.house} icicles={icicles.house} />
        <mesh position-y={H + 0.03}>
          <boxGeometry args={[W, 0.06, D]} />
          <meshStandardMaterial roughness={0.85} color="#fff1dc" />
        </mesh>
        <Front parts={parts} snows={snows} icicles={icicles} />
        <GroundLight />
        <Smoke />
        <SnowSlides />
        <LazyInterior />
      </group>
      <RigidBody type="fixed" colliders={false} position={[HOUSE.x, y, HOUSE.z]}>
        {[...WALLS, ...FRONT].map(([position, size]) => <CuboidCollider key={position.join()} args={size.map((v) => v / 2)} position={position} />)}
        {FURNITURE.map(([position, size]) => <CuboidCollider key={position.join()} ref={lookPast} args={size.map((v) => v / 2)} position={position} />)}
        <CuboidCollider args={[W / 2, ROOF / 2, D / 2]} position={[0, H + ROOF / 2, 0]} />
      </RigidBody>
    </>
  )
}
