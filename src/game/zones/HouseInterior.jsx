import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { isTouchDevice } from '../../lib/device'
import { mulberry32 } from '../world/heightfield'
import { env } from '../world/environment'
import { BODY, DISPLAY } from '../world/labels'
import { HOUSE, interactables, ROOM } from '../world/layout'
import { certifications, profile } from '../../data/portfolio'
import { shaped } from '../world/glow'
import { NOT_REFLECTED } from '../world/mirror'
import { interior } from '../enter'
import { camera as view, player } from '../player/playerState'
import { world } from '../world/uniforms'
import { useGameStore } from '../../store/useGameStore'
import { HINGE } from './cabin/cabin'
import { life } from './cabin/life'
import { BED, CERTIFICATE, CLOCK, DESK, furnish, hand, LAPTOP, PIECES, printed, rugPattern, SHELF } from './cabin/furnish'
import { indoor, indoors, innerPane } from './cabin/indoors'
import { clothSkin, dustSkin, flameSkin, furnitureSkin, hearthSkin, pieces, sparkSkin, steamSkin, stoveGlass, surfaceSkin } from './cabin/roomSkins'

// The inside of the cabin. What stands where is in cabin/furnish.js, what it's made of in cabin/roomSkins.js, and all its
// light in cabin/indoors.js.
const RUG = isTouchDevice() ? 512 : 1024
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

// Breaks a paragraph into lines that fit. Returns where the next one would start.
function paragraph(c, text, x, y, width, step) {
  let line = ''
  for (const word of text.split(' ')) {
    if (c.measureText(`${line} ${word}`).width > width && line) { c.fillText(line, x, y); y += step; line = word } else line = line ? `${line} ${word}` : word
  }
  c.fillText(line, x, y)
  return y + step
}
// Everything with words or a pattern on it. Drawn large and read at a slant, so the words stay sharp, and drawn one to a frame by
// `prepare` below, once the site's fonts are in.
const PRINTS = { screen: [1024, 640, (c, w, h) => screen(c, w, h)], diploma: [1024, 780, (c, w, h) => diploma(c, w, h)], sheet: [1024, 1024, (c) => printed(c, BODY)], rug: [RUG, RUG, (c) => rugPattern(c, RUG)] }
const draw = (name) => { const t = canvasTexture(...PRINTS[name]); t.anisotropy = 16; return t }

// The laptop shows the About text itself, word for word, so what you can read on the desk is what opens.
function screen(c, w, h) {
  c.fillStyle = '#14122a'; c.fillRect(0, 0, w, h)
  c.fillStyle = '#211e42'; c.fillRect(0, 0, w, 58)
  ;['#ff7a59', '#ffc27a', '#2fb7a8'].forEach((hex, i) => { c.fillStyle = hex; c.beginPath(); c.arc(36 + i * 34, 29, 10, 0, 7); c.fill() })
  c.textBaseline = 'alphabetic'; c.textAlign = 'left'
  c.fillStyle = '#ffc27a'; c.font = `700 34px ${BODY}`; c.fillText(profile.title, 56, 128)
  c.fillStyle = '#fff4e3'; c.font = `800 76px ${DISPLAY}`; c.fillText(profile.name, 54, 204)
  c.fillStyle = '#ff7a59'; c.fillRect(56, 232, 130, 7)
  c.fillStyle = '#efe6f6'; c.font = `500 35px ${BODY}`
  let y = 296
  for (const text of profile.bio) y = paragraph(c, text, 56, y, w - 112, 46) + 16
}
function Laptop({ lit, map }) {
  const skin = useMemo(() => new THREE.MeshBasicMaterial({ map, fog: false }), [map]), mesh = useRef()
  useEffect(() => () => skin.dispose(), [skin])
  useFrame(() => {
    mesh.current.visible = pieces.uGone.value[LAPTOP] < 0.4
    skin.color.setScalar(0.62 + env.dark * 0.1 + lit.current[0] * 0.24)
  })
  return (
    <group position={[ROOM.desk[0] + 0.02, 0.81, ROOM.desk[1]]} rotation-y={Math.PI / 2}>
      <group position={[0, 0.02, -0.21]} rotation-x={-0.24}>
        <mesh ref={mesh} position={[0, 0.2, 0.004]} material={skin}><planeGeometry args={[0.585, 0.366]} /></mesh>
      </group>
    </group>
  )
}

const award = certifications[0]
function diploma(c, w, h) {
  c.fillStyle = '#fbf3df'; c.fillRect(0, 0, w, h)
  c.strokeStyle = '#b98a3e'; c.lineWidth = 12; c.strokeRect(34, 34, w - 68, h - 68); c.lineWidth = 3; c.strokeRect(56, 56, w - 112, h - 112)
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'
  c.fillStyle = '#7a4a24'; c.font = `800 92px ${DISPLAY}`; c.fillText('Certificate', w / 2, 206)
  c.fillStyle = '#b98a3e'; c.fillRect(w / 2 - 90, 240, 180, 6)
  c.fillStyle = '#1c1a3a'; c.font = `700 58px ${BODY}`; c.fillText(profile.name, w / 2, 342)
  c.font = `800 62px ${DISPLAY}`; c.fillText(award.degree, w / 2, 452)
  c.fillStyle = '#4a4560'; c.font = `600 46px ${BODY}`; c.fillText(award.school, w / 2, 532); c.font = `500 38px ${BODY}`; c.fillText(award.when, w / 2, 592)
  c.fillStyle = '#d9694b'; c.beginPath(); for (let k = 0; k < 40; k++) { const a = (k / 40) * Math.PI * 2, r = k % 2 ? 44 : 50; c.lineTo(w / 2 + Math.cos(a) * r, 672 + Math.sin(a) * r) } c.fill()
  c.strokeStyle = '#fbf3df'; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, 672, 34, 0, 7); c.stroke()
}
function Certificate({ lit, map }) {
  const sheet = useMemo(() => indoor(new THREE.MeshStandardMaterial({ map, roughness: 0.8, emissive: '#ffb469', emissiveMap: map, emissiveIntensity: 0 })), [map])
  useEffect(() => () => sheet.dispose(), [sheet])
  useFrame(() => { sheet.emissiveIntensity = lit.current[1] * 0.3 })
  return <mesh position={[ROOM.certificate[0] + 0.016, 1.75, ROOM.certificate[1]]} rotation-y={Math.PI / 2} material={sheet}><planeGeometry args={[0.88, 0.67]} /></mesh>
}

// The ledger, the calculator's window and the clock's face, and the clock's two hands. It keeps the island's own time.
function Printed({ geometry, map }) {
  const hour = useRef(), minute = useRef()
  const made = useMemo(() => ({ paper: indoor(new THREE.MeshStandardMaterial({ map, roughness: 0.85 })), ink: indoor(new THREE.MeshStandardMaterial({ color: '#26221e', roughness: 0.5 })), short: hand(0.092, 0.0062), long: hand(0.14, 0.0042) }), [map])
  useEffect(() => () => Object.values(made).forEach((p) => p.dispose()), [made])
  useFrame(() => { minute.current.rotation.z = -((env.time * 24) % 1) * Math.PI * 2; hour.current.rotation.z = -((env.time * 2) % 1) * Math.PI * 2 })
  return (
    <>
      <mesh geometry={geometry} material={made.paper} />
      <group position={[CLOCK.at[0] + 0.006, CLOCK.at[1], CLOCK.at[2]]} rotation-y={Math.PI / 2}>
        <mesh ref={hour} geometry={made.short} material={made.ink} />
        <mesh ref={minute} geometry={made.long} material={made.ink} position-z={0.0045} />
      </group>
    </>
  )
}

// Points with three random numbers each.
function seeded(count, seed, place) {
  const rand = mulberry32(seed), g = new THREE.BufferGeometry(), at = [], seeds = []
  for (let i = 0; i < count; i++) { at.push(...place(rand)); seeds.push(rand(), rand(), rand()) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 3))
  return g
}
function Dust() {
  const [motes, skin] = useMemo(() => [seeded(isTouchDevice() ? 110 : 260, 43, (rand) => [(rand() - 0.5) * 6.6, 0.35 + rand() * 2.7, (rand() - 0.5) * 5.6]), dustSkin()], [])
  useEffect(() => () => { motes.dispose(); skin.dispose() }, [motes, skin])
  useFrame(({ camera, gl }) => {
    const u = skin.uniforms
    u.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
    u.uSunward.value.copy(env.light.dir)
    u.uSunTint.value.copy(env.light.color).multiplyScalar(env.light.intensity * (0.3 - env.night * 0.18))
  })
  return <points geometry={motes} material={skin} frustumCulled={false} renderOrder={9} layers={NOT_REFLECTED} />
}

// The fire: glowing logs and ash in a brick-lined box, three sheets of flame one behind another, and sooty glass in front.
// What it does to the room is in cabin/indoors.js.
function Fire({ hearth }) {
  const made = useMemo(() => ({
    inside: hearthSkin(), sparks: sparkSkin(), specks: seeded(14, 41, () => [0, 0, 0]), glass: stoveGlass(), pane: new THREE.PlaneGeometry(0.34, 0.315),
    flames: [[-0.11, 0.8, 0.9, 0.1, 0.55], [-0.02, 1.0, 0.72, 0.47, 0.85], [0.07, 1.25, 0.5, 0.81, 1]].map(([x, pace, tall, shift, hot]) => ({ x, skin: flameSkin(pace, tall, shift, hot) })), sheet: new THREE.PlaneGeometry(0.42, 0.42).translate(0, 0.21, 0),
  }), [])
  useEffect(() => () => [made.inside, made.sparks, made.specks, made.glass, made.pane, made.sheet, ...made.flames.map((f) => f.skin)].forEach((p) => p.dispose()), [made])
  useFrame(({ camera, gl }) => { made.sparks.uniforms.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5] })
  return (
    <group position={[ROOM.stove[0], 0.58, ROOM.stove[1]]}>
      <mesh geometry={hearth} material={made.inside} />
      {made.flames.map(({ x, skin }, i) => <mesh key={x} geometry={made.sheet} material={skin} position={[x, -0.2 + i * 0.008, 0]} rotation-y={Math.PI / 2 + (i - 1) * 0.16} renderOrder={2 + i} layers={NOT_REFLECTED} />)}
      <points geometry={made.specks} material={made.sparks} renderOrder={5} layers={NOT_REFLECTED} />
      <mesh geometry={made.pane} material={made.glass} position={[0.291, 0.02, 0]} rotation-y={Math.PI / 2} renderOrder={6} layers={NOT_REFLECTED} />
    </group>
  )
}

function Steam({ at }) {
  const [skin, sheet] = useMemo(() => [steamSkin(), new THREE.PlaneGeometry(0.17, 0.36).translate(0, 0.18, 0)], [])
  useEffect(() => () => { skin.dispose(); sheet.dispose() }, [skin, sheet])
  return <mesh position={at} geometry={sheet} material={skin} frustumCulled={false} renderOrder={8} layers={NOT_REFLECTED} />
}

// What can be used from where he stands: which piece glows, where to tap it, and the prompt it belongs to.
const USES = [['about', LAPTOP, [-3.25, 1.05, 1], [0.6, 0.6, 0.8]], ['certificate', CERTIFICATE, [-3.68, 1.75, -1.5], [0.2, 0.85, 1.05]], ['shelf', SHELF, [0, 1.2, 2.98], [1.9, 2.4, 0.5]]]
  .map(([id, piece, at, size]) => ({ ...interactables.find((i) => i.id === id), piece, at, size }))
const REACH = 1.9 // metres past the prompt's own range at which it starts to glow
function Taps() {
  const nothing = useMemo(() => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), [])
  return USES.map(({ id, at, size, x, z, radius, panel }) => (
    <mesh
      key={id} position={at} material={nothing} renderOrder={-6}
      onClick={(e) => {
        // A drag is a look round, and it has to be within reach.
        const game = useGameStore.getState()
        if (e.delta > 8 || game.panel || game.fading || player.sleeping || Math.hypot(x - player.position.x, z - player.position.z) > radius + REACH) return
        e.stopPropagation()
        game.openPanel(panel)
      }}
    ><boxGeometry args={size} /></mesh>
  ))
}

// Fades whatever stands between the camera and the robot, and lights up what he could use.
const ray = new THREE.Ray(), him = new THREE.Vector3(), eye = new THREE.Vector3(), hit = new THREE.Vector3()
const BOXES = PIECES.map((c) => c && new THREE.Box3(new THREE.Vector3(...c[0]), new THREE.Vector3(...c[1])))
function attend(camera, dt, lit) {
  const at = indoors.uRoomAt.value, { uGone, uNear } = pieces
  eye.copy(camera.position).sub(at)
  for (let i = 1; i < BOXES.length; i++) {
    let hides = view.inside && BOXES[i].distanceToPoint(eye) < 0.28
    for (const y of [0.45, 1.0, 1.5]) {
      if (hides || !view.inside) break
      him.copy(player.position).sub(at).setY(player.position.y - at.y + y)
      ray.origin.copy(eye); ray.direction.subVectors(him, eye)
      const far = ray.direction.length()
      ray.direction.divideScalar(far)
      hides = !!ray.intersectBox(BOXES[i], hit) && hit.distanceTo(eye) < far - 0.38
    }
    // Asleep, he's in the bed, so it stays. The laptop goes with its desk.
    const goal = (hides && !(player.sleeping && i === BED)) || (i === LAPTOP && uGone.value[DESK] > 0.3) ? 0.84 : 0
    uGone.value[i] += (goal - uGone.value[i]) * (1 - Math.exp(-dt * 9))
    if (uGone.value[i] < 0.004) uGone.value[i] = 0
  }
  USES.forEach((u, k) => {
    const far = Math.hypot(u.x - player.position.x, u.z - player.position.z), goal = player.indoors && !player.sleeping ? 1 - THREE.MathUtils.smoothstep(far, u.radius * 0.75, u.radius + REACH) : 0
    lit.current[k] += (goal - lit.current[k]) * (1 - Math.exp(-dt * 4))
    uNear.value[u.piece] = lit.current[k] * (0.2 + 0.05 * Math.sin(world.uTime.value * 2.2)) * (0.7 + env.dark * 0.3)
  })
}

// Built a few milliseconds at a time, so the walk up to the door stays smooth. It's kept from then on: leaving for the classic
// page only frees what's on the graphics card, and it goes back up by itself.
let built = null
export async function prepare() {
  if (built) return
  const steps = furnish(), frame = () => new Promise(requestAnimationFrame)
  let step
  while (!(step = steps.next()).done) await frame()
  await Promise.all([`700 34px ${BODY}`, `800 76px ${DISPLAY}`].map((font) => document.fonts.load(font))).catch(() => {})
  const maps = {}
  for (const name in PRINTS) { await frame(); maps[name] = draw(name) }
  built = { ...step.value, maps }
}
export default function HouseInterior() {
  const group = useRef(), door = useRef(), lit = useRef([0, 0, 0]), shade = useRef(), steam = useRef()
  const room = useMemo(() => {
    const parts = built
    return { parts, surface: surfaceSkin(), furniture: furnitureSkin(), cloth: clothSkin(), rug: clothSkin({ map: parts.maps.rug }), shade: clothSkin({ emissive: '#ffffff', emissiveIntensity: 0 }), bulb: shaped(new THREE.MeshBasicMaterial()) }
  }, [])
  // Its shaders are made ready in the background before it's first shown, or the walk up to the door would catch on them. They
  // have to be made for the kind of picture the island is really drawn into, which isn't the screen itself.
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene), lens = useThree((s) => s.camera), made = useRef(false), here = useRef(false)
  useEffect(() => {
    let gone = false
    here.current = true
    const like = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }), meshes = [], seen = new Set()
    group.current.traverse((o) => { if (o.material && !seen.has(o.material)) { seen.add(o.material); meshes.push(o) } })
    // One at a time, with a few frames between, because the graphics card can't draw while it's compiling.
    const done = (async () => {
      for (const mesh of meshes) {
        if (gone) break
        const before = gl.getRenderTarget()
        gl.setRenderTarget(like)
        const ready = gl.compileAsync(mesh, lens, scene)
        gl.setRenderTarget(before)
        await ready
        for (let k = 0; k < 3; k++) await new Promise(requestAnimationFrame)
      }
      like.dispose()
      if (!gone) made.current = interior.ready = true
    })()
    return () => {
      gone = true
      here.current = made.current = interior.ready = false
      // Not before the compiler has let go of them, and not if React has put it straight back.
      done.finally(() => here.current || Object.values({ ...room, ...room.parts, ...room.parts.maps }).forEach((p) => p.dispose?.()))
    }
  }, [gl, scene, lens, room])
  useFrame(({ camera }, dt) => {
    // Nothing in here can be seen until you're at the door, so it costs nothing out in the world.
    group.current.visible = made.current && (player.indoors || view.inside || Math.hypot(player.position.x - HOUSE.doorX, player.position.z - HOUSE.doorZ) < SHOW_WITHIN)
    if (!group.current.visible) return
    door.current.rotation.y = life.door
    attend(camera, Math.min(dt, 0.1), lit)
    shade.current.visible = pieces.uGone.value[BED] < 0.4
    steam.current.visible = pieces.uGone.value[DESK] < 0.4
    const on = indoors.uLamps.value
    room.bulb.color.lerpColors(BULB_OFF, BULB, on)
    room.shade.emissive.copy(LIT_SHADE)
    room.shade.emissiveIntensity = on * 0.85
  })
  const { parts } = room
  return (
    <group ref={group} name="room">
      {/* Nearest first, and all of it before the island outside, so nothing is lit only to be covered up. */}
      <mesh geometry={parts.cloth} material={room.cloth} renderOrder={-5} frustumCulled={false} />
      <mesh geometry={parts.solid} material={room.furniture} renderOrder={-4} />
      <mesh geometry={parts.carpet} material={room.rug} renderOrder={-3} />
      <mesh geometry={parts.shell} material={room.surface} renderOrder={-2} />
      <group ref={door} position={[HINGE.x, 0, HINGE.z]}><mesh geometry={parts.door} material={room.surface} /></group>
      <mesh ref={shade} geometry={parts.shade} material={room.shade} />
      <mesh geometry={parts.bulb} material={room.bulb} />
      {parts.panes.map(({ at, size, turn }) => <mesh key={at.join()} position={at} rotation-y={turn} material={innerPane} layers={NOT_REFLECTED} renderOrder={7}><planeGeometry args={size} /></mesh>)}
      <Laptop lit={lit} map={parts.maps.screen} />
      <Certificate lit={lit} map={parts.maps.diploma} />
      <Printed geometry={parts.prints} map={parts.maps.sheet} />
      <Fire hearth={parts.hearth} />
      <group ref={steam}><Steam at={parts.mug} /></group>
      <Dust />
      <Taps />
    </group>
  )
}
