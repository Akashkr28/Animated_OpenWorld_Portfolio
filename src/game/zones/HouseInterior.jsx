import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { isTouchDevice } from '../../lib/device'
import { mulberry32 } from '../world/heightfield'
import { HOUSE, ROOM } from '../world/layout'
import { certifications, profile } from '../../data/portfolio'
import { shaped } from '../world/glow'
import { NOT_REFLECTED } from '../world/mirror'
import { player } from '../player/playerState'
import { furnish, rugPattern } from './cabin/furnish'
import { indoor, indoors, innerPane } from './cabin/indoors'
import { clothSkin, flameSkin, hearthSkin, steamSkin, stoveGlass, surfaceSkin } from './cabin/roomSkins'

// The inside of the cabin. What stands where is in cabin/furnish.js, what it's made of in cabin/roomSkins.js, and all its
// light in cabin/indoors.js.
const SHOW_WITHIN = 6.5 // metres from the door, which opens a crack at 6

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const BULB = new THREE.Color('#ffe2ad'), BULB_OFF = new THREE.Color('#8f8678'), LIT_SHADE = new THREE.Color('#ffb469')

function Laptop() {
  const screen = useMemo(() => canvasTexture(320, 200, (c, w, h) => {
    c.fillStyle = '#16142e'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ff7a59'
    c.fillRect(0, 0, w, 16)
    c.fillStyle = '#fff4e3'
    c.font = 'bold 24px Figtree, sans-serif'
    c.fillText(profile.name, 18, 54)
    c.fillStyle = '#ffc27a'
    c.font = '15px Figtree, sans-serif'
    c.fillText(profile.title, 18, 76)
    const rand = mulberry32(5)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = ['#2fb7a8', '#c8b6ff', '#ffc27a'][i % 3]
      c.fillRect(18 + (i % 3) * 14, 98 + i * 15, 50 + rand() * 170, 6)
    }
  }), [])
  return (
    <group position={[ROOM.desk[0] + 0.02, 0.81, ROOM.desk[1]]} rotation-y={Math.PI / 2}>
      <group position={[0, 0.02, -0.21]} rotation-x={-0.24}>
        <mesh position={[0, 0.2, 0.004]}><planeGeometry args={[0.57, 0.355]} /><meshBasicMaterial map={screen} color="#c4c4c4" /></mesh>
      </group>
    </group>
  )
}

function Certificate() {
  const paper = useMemo(() => canvasTexture(320, 240, (c, w, h) => {
    c.fillStyle = '#fff8ea'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#c9a15a'
    c.lineWidth = 5
    c.strokeRect(12, 12, w - 24, h - 24)
    c.textAlign = 'center'
    c.fillStyle = '#6b4632'
    c.font = 'bold 22px Figtree, sans-serif'
    c.fillText('Certificate', w / 2, 62)
    c.font = 'bold 21px Figtree, sans-serif'
    c.fillStyle = '#1c1a3a'
    c.fillText(certifications[0].degree, w / 2, 112)
    c.font = '18px Figtree, sans-serif'
    c.fillText(certifications[0].school, w / 2, 146)
    c.fillStyle = '#ff7a59'
    c.beginPath()
    c.arc(w / 2, 188, 18, 0, Math.PI * 2)
    c.fill()
  }), [])
  const sheet = useMemo(() => indoor(new THREE.MeshStandardMaterial({ map: paper, roughness: 0.8 })), [paper])
  return <mesh position={[ROOM.certificate[0] + 0.016, 1.75, ROOM.certificate[1]]} rotation-y={Math.PI / 2} material={sheet}><planeGeometry args={[0.88, 0.67]} /></mesh>
}

// The fire: glowing logs and ash in a brick-lined box, three sheets of flame one behind another, and sooty glass in front.
// What it does to the room is in cabin/indoors.js.
function Fire({ hearth }) {
  const made = useMemo(() => ({
    inside: hearthSkin(), glass: stoveGlass(), pane: new THREE.PlaneGeometry(0.34, 0.315),
    flames: [[-0.11, 0.8, 0.9, 0.1, 0.55], [-0.02, 1.0, 0.72, 0.47, 0.85], [0.07, 1.25, 0.5, 0.81, 1]].map(([x, pace, tall, shift, hot]) => ({ x, skin: flameSkin(pace, tall, shift, hot) })), sheet: new THREE.PlaneGeometry(0.42, 0.42).translate(0, 0.21, 0),
  }), [])
  useEffect(() => () => [made.inside, made.glass, made.pane, made.sheet, ...made.flames.map((f) => f.skin)].forEach((p) => p.dispose()), [made])
  return (
    <group position={[ROOM.stove[0], 0.58, ROOM.stove[1]]}>
      <mesh geometry={hearth} material={made.inside} />
      {made.flames.map(({ x, skin }, i) => <mesh key={x} geometry={made.sheet} material={skin} position={[x, -0.2 + i * 0.008, 0]} rotation-y={Math.PI / 2 + (i - 1) * 0.16} renderOrder={2 + i} layers={NOT_REFLECTED} />)}
      <mesh geometry={made.pane} material={made.glass} position={[0.291, 0.02, 0]} rotation-y={Math.PI / 2} renderOrder={6} layers={NOT_REFLECTED} />
    </group>
  )
}

function Steam({ at }) {
  const [skin, sheet] = useMemo(() => [steamSkin(), new THREE.PlaneGeometry(0.17, 0.36).translate(0, 0.18, 0)], [])
  useEffect(() => () => { skin.dispose(); sheet.dispose() }, [skin, sheet])
  return <mesh position={at} geometry={sheet} material={skin} frustumCulled={false} renderOrder={8} layers={NOT_REFLECTED} />
}

export default function HouseInterior() {
  const group = useRef(), beyond = useRef()
  const room = useMemo(() => {
    const size = isTouchDevice() ? 512 : 1024, pattern = canvasTexture(size, size, (c) => rugPattern(c, size))
    pattern.anisotropy = 8
    return { parts: furnish(), pattern, surface: surfaceSkin(), cloth: clothSkin(), rug: clothSkin({ map: pattern }), shade: clothSkin({ emissive: '#ffffff', emissiveIntensity: 0 }), bulb: shaped(new THREE.MeshBasicMaterial()) }
  }, [])
  useEffect(() => () => Object.values({ ...room, ...room.parts }).forEach((p) => p.dispose?.()), [room])
  useFrame(() => {
    // Nothing in here can be seen until you're at the door, so it costs nothing out in the world.
    group.current.visible = player.indoors || Math.hypot(player.position.x - HOUSE.doorX, player.position.z - HOUSE.doorZ) < SHOW_WITHIN
    beyond.current.visible = player.indoors
    const on = indoors.uLamps.value
    room.bulb.color.lerpColors(BULB_OFF, BULB, on)
    room.shade.emissive.copy(LIT_SHADE)
    room.shade.emissiveIntensity = on * 0.85
  })
  const { parts } = room
  return (
    <group ref={group} name="room">
      {/* Nearest first, and all of it before the island outside, so nothing is lit only to be covered up. */}
      <mesh geometry={parts.cloth} material={room.cloth} renderOrder={-5} />
      <mesh geometry={parts.solid} material={room.surface} renderOrder={-4} />
      <mesh geometry={parts.carpet} material={room.rug} renderOrder={-3} />
      <mesh geometry={parts.shell} material={room.surface} renderOrder={-2} />
      <mesh ref={beyond} geometry={parts.beyond} material={room.surface} renderOrder={-2} />
      <mesh geometry={parts.shade} material={room.shade} />
      <mesh geometry={parts.bulb} material={room.bulb} />
      {parts.panes.map(({ at, size, turn }) => <mesh key={at.join()} position={at} rotation-y={turn} material={innerPane} layers={NOT_REFLECTED} renderOrder={7}><planeGeometry args={size} /></mesh>)}
      <Laptop />
      <Certificate />
      <Fire hearth={parts.hearth} />
      <Steam at={parts.mug} />
    </group>
  )
}
