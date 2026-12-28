import * as THREE from 'three'
import { PLANS } from '../../world/layout'
import { DISPLAY } from '../../world/labels'
import { METAL, SHAKE, STONE, WOOD } from '../../world/textures'
import { around, BRICKWORK, brickStack, lanternBody, windowGlass, windowRoom, windowWood } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { buildCap, drape, hangIcicles, Snow, straightEdge } from '../cabin/snow'
import { lanternSnow } from '../lamps/lampShape'
import { IRON, KNOB, lathe, mesher, rod, STONES, V } from '../shapes'

// A small brick works with a saw-toothed roof: three glazed teeth to let the north light in, a roller door, a brick
// stack, and a signal light as tall as the building. +z is the front.
const { w: W, d: D, door: DOOR, lamp: LAMP } = PLANS.factory
const H = 2.7, T = 0.25, TOOTH = W / 3, RISE = 0.95, DOOR_W = 2.0, DOOR_H = 2.05
const BRICK = '#b8604a', MORTARED = '#c67a5c', STEEL = '#4f8390', STEEL_DARK = '#33525e', SHEET = '#6d7f86', SHEET_DARK = '#5d6e76', HOUSING = '#253a45', YELLOW = '#f0a52a', FRAME = '#5b4636', LINTEL = '#a39b8f', CREAM = '#efe2cd', AMBER = '#e0982a', CRATE = '#b98a5a', CRATE_DARK = '#96693f', RUST = '#7a4f3a'
const SURFACES = [
  ...[STEEL, STEEL_DARK, SHEET, SHEET_DARK, AMBER].map((c) => [c, [METAL, 0.85]]), [RUST, [METAL, 0]], [FRAME, [WOOD, 0]], [LINTEL, [STONE, 0]], [CREAM, [WOOD, 1]], [CRATE, [WOOD, 0]], [CRATE_DARK, [WOOD, 0]],
  ...BRICKWORK.map((c) => [c, [STONE, 0]]), [BRICK, [STONE, 0]], [MORTARED, [STONE, 0]], ['#cdbfb2', [STONE, 0]], ['#8f887e', [STONE, 0]], ['#8f4b39', [STONE, 0]], ['#c39a68', [SHAKE, 0]],
]
const onWall = (x, z, turn) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
const FRONT = { frame: onWall(0, D / 2, 0) }, BACK = { frame: onWall(0, -D / 2, Math.PI) }, LEFT = { frame: onWall(-W / 2, 0, -Math.PI / 2) }, RIGHT = { frame: onWall(W / 2, 0, Math.PI / 2) }
const win = (wall, x, y, w, h) => ({ wall, x, y, w, h, open: null, view: null })
const teeth = [0, 1, 2].map((i) => ({ x0: -W / 2 + i * TOOTH, wall: { frame: onWall(-W / 2 + i * TOOTH, 0, -Math.PI / 2) } }))
const WINDOWS = [win(FRONT, 1.72, 1.52, 1.12, 1.14), win(LEFT, 0, 1.52, 1.5, 1.1), win(RIGHT, -0.9, 1.52, 1.1, 1.1), win(RIGHT, 0.9, 1.52, 1.1, 1.1), win(BACK, -1.3, 1.52, 1.2, 1.1), win(BACK, 1.3, 1.52, 1.2, 1.1)]
const SKYLIGHTS = teeth.flatMap(({ wall }) => [-1.32, 0, 1.32].map((x) => win(wall, x, H + 0.5, 1.12, 0.66)))
const DOORWAY = { x: DOOR, y: DOOR_H / 2, w: DOOR_W, h: DOOR_H }
// Height of the roof over any x: each tooth is tall at its left and falls to the right.
const roofAt = (x) => { const u = ((x + W / 2) / TOOTH) % 1; return H + RISE * (1 - Math.min(1, Math.max(0, u))) }

// Bricks laid by the shader, so walls can be plain slabs. This counts them along and up each face.
function layBricks(g) {
  const p = g.attributes.position, n = g.attributes.normal, laid = []
  for (let i = 0; i < p.count; i++) { const side = Math.abs(n.getX(i)) > 0.6; laid.push((side ? p.getZ(i) : p.getX(i)) / 0.27, (Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : p.getY(i)) / 0.115) }
  return g.setAttribute('aBrick', new THREE.Float32BufferAttribute(laid, 2))
}

const SIGNAL = { x: -W / 2 - 0.42, z: D / 2 + 0.36, y: 4.05, gap: 0.62 }

function signText(project) {
  const c = document.createElement('canvas')
  c.width = 1024; c.height = 192
  const x = c.getContext('2d')
  x.textAlign = 'center'; x.textBaseline = 'middle'
  let size = 118
  do { size -= 4; x.font = `800 ${size}px ${DISPLAY}` } while (x.measureText(project.title).width > 900)
  x.fillStyle = 'rgba(40,18,8,.5)'
  x.fillText(project.title, 515, 91)
  x.fillStyle = '#fff1da'
  x.fillText(project.title, 512, 86)
  x.fillStyle = project.color
  x.beginPath(); x.roundRect(512 - 330, 160, 660, 9, 5); x.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export function buildFactory(home) {
  const m = mesher(2101, SURFACES), b = mesher(2102, SURFACES), room = mesher(2103), glass = mesher(2104), rand = m.rand, s = new Snow(), caps = [], icy = []
  const stone = () => STONES[Math.floor(rand() * 4)]

  // ---- Walls: brick slabs round real openings, on a base of rough stone.
  const wall = ({ frame }, half, holes, y0 = 0.3, y1 = H, thick = T) => b.at(frame, () => around(holes, -half, half, y0, y1, (xa, xb, ya, yb) => b.box([xb - xa, yb - ya, thick], [(xa + xb) / 2, (ya + yb) / 2, -thick / 2], BRICK, { bevel: 0.001, shade: 0 })))
  const holesIn = (w) => [...WINDOWS, ...SKYLIGHTS].filter((q) => q.wall === w)
  wall(FRONT, W / 2, [...holesIn(FRONT), DOORWAY]); wall(BACK, W / 2, holesIn(BACK)); wall(LEFT, D / 2 - T, holesIn(LEFT)); wall(RIGHT, D / 2 - T, holesIn(RIGHT))
  for (const t of teeth) {
    // Thin at the very top, where the roof is already falling away behind it.
    wall(t.wall, D / 2 - T, holesIn(t.wall), H, H + RISE - 0.14)
    wall(t.wall, D / 2 - T, [], H + RISE - 0.14, H + RISE, 0.05)
    for (const z of [D / 2, -D / 2 + T]) b.beam([[t.x0, H], [t.x0 + TOOTH, H], [t.x0, H + RISE]], (x, y, e) => V(x, y, z - e * T), BRICK, 0)
  }
  for (const [{ frame }, half] of [[FRONT, W / 2], [BACK, W / 2], [LEFT, D / 2], [RIGHT, D / 2]]) m.at(frame, () => {
    for (const [y, tall, deep] of [[-0.12, 0.5, 0.34], [0.3, 0.17, 0.29]]) for (let x = -half - 0.08; x < half + 0.04;) {
      const wide = Math.min(0.36 + rand() * 0.4, half + 0.1 - x), over = frame === FRONT.frame && x + wide > DOOR - DOOR_W / 2 - 0.12 && x < DOOR + DOOR_W / 2 + 0.12
      if (wide > 0.12 && !over) m.box([wide - 0.018, tall, deep], [x + wide / 2, y + tall / 2 - 0.05, -0.05 + rand() * 0.015], stone(), { bevel: 0.035, wobble: 0.02, shade: 0.12 })
      x += wide
    }
    // A course of bricks on end along the top, standing a little proud.
    for (let x = -half; x < half - 0.05; x += 0.126) m.box([0.112, 0.2, 0.08], [x + 0.063, H - 0.13, 0.012 + rand() * 0.006], BRICKWORK[Math.floor(rand() * 4)], { bevel: 0.012, shade: 0.12 })
  })
  // Corners of dressed stone, long and short by turns.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 7; k++) { const long = k % 2 ? 0.44 : 0.3; m.box([long, 0.325, k % 2 ? 0.3 : 0.44], [sx * (W / 2 - long / 2 + 0.035), 0.42 + k * 0.335, sz * (D / 2 - (k % 2 ? 0.15 : 0.22) + 0.035)], stone(), { bevel: 0.026, wobble: 0.01, shade: 0.1 }) }

  for (const q of [...WINDOWS, ...SKYLIGHTS]) {
    windowWood(m, q); windowRoom(room, q); windowGlass(glass, q)
    if (SKYLIGHTS.includes(q)) continue
    m.at(q.wall.frame, () => { m.box([q.w + 0.42, 0.2, 0.17], [q.x, q.y + q.h / 2 + 0.2, 0.03], LINTEL, { bevel: 0.025, wobble: 0.008 }) })
    const at = V(q.x, q.y - q.h / 2 - 0.005, 0.12).applyMatrix4(q.wall.frame), turned = Math.abs(q.wall.frame.elements[0]) < 0.5
    caps.push({ at: at.toArray(), size: turned ? [0.22, q.w + 0.2] : [q.w + 0.2, 0.22], depth: 0.09, seed: 2200 + caps.length })
  }

  // ---- Roof: painted sheets with standing seams, down each tooth, and flashing round the edges.
  const slope = Math.atan2(RISE, TOOTH), long = Math.hypot(RISE, TOOTH) + 0.1, out = 0.2
  teeth.forEach(({ x0 }, i) => {
    const plane = new THREE.Matrix4().makeRotationZ(-slope).setPosition(x0 - 0.03, H + RISE + 0.045, 0), many = 15, wide = (D + out * 2) / many
    m.at(plane, () => {
      for (let k = 0; k < many; k++) {
        const z = -D / 2 - out + (k + 0.5) * wide, hex = rand() < 0.28 ? SHEET_DARK : SHEET, slip = (rand() - 0.5) * 0.03
        m.box([long, 0.03, wide - 0.004], [long / 2 + slip, 0, z], hex, { bevel: 0.007, shade: 0.12 })
        m.box([long, 0.042, 0.045], [long / 2 + slip, 0.03, z - wide / 2 + 0.03], hex, { bevel: 0.012, shade: 0.08 })
      }
      for (const z of [-1, 1]) m.box([long + 0.02, 0.15, 0.045], [long / 2, -0.055, z * (D / 2 + out + 0.018)], FRAME, { bevel: 0.014 })
    })
    m.box([0.17, 0.05, D + out * 2 + 0.08], [x0 - 0.01, H + RISE + 0.085, 0], STEEL_DARK, { bevel: 0.016 })
    m.box([0.06, 0.13, D + out * 2 + 0.06], [x0 - 0.085, H + RISE + 0.03, 0], STEEL_DARK, { bevel: 0.014 })
    // Its foot, where water runs off: a gutter in the valley, or along the right-hand wall.
    m.beam([[-0.08, 0.09], [-0.09, -0.02], [-0.03, -0.07], [0.05, -0.07], [0.1, 0.0], [0.09, 0.1]], (u, v, e) => V(x0 + TOOTH + (i === 2 ? 0.1 : -0.035) + u, H + (i === 2 ? -0.03 : 0.05) + v, (e ? 1 : -1) * (D / 2 + out)), STEEL_DARK)
    drape(s, {
      columns: 18, rows: 26, depth: 0.19, seed: 2230 + i,
      place: (u, w) => { const d = 0.12 + u * (long - 0.22); return { point: V(x0 - 0.03 + d * Math.cos(slope) + 0.06 * Math.sin(slope), H + RISE + 0.075 - d * Math.sin(slope), w * (D / 2 + out - 0.03)), up: V(Math.sin(slope), Math.cos(slope), 0), uv: [d, w * D * 0.5] } },
    })
    for (const z of [-1, 1]) icy.push(straightEdge(V(x0 + 0.06, H + RISE - 0.06, z * (D / 2 + out + 0.02)), V(x0 + TOOTH, H - 0.02, z * (D / 2 + out + 0.02)), i * 3 + z))
  })
  icy.push(straightEdge(V(W / 2 + 0.12, H - 0.1, -D / 2 - 0.1), V(W / 2 + 0.12, H - 0.1, D / 2 + 0.1), 17))
  rod(m, V(W / 2 + 0.11, H - 0.08, D / 2 + 0.06), V(W / 2 + 0.11, 0.12, D / 2 + 0.06), 0.045, 0.045, STEEL_DARK, { sides: 10 })
  for (const y of [0.7, 1.7]) m.box([0.13, 0.04, 0.13], [W / 2 + 0.1, y, D / 2 + 0.05], IRON, { bevel: 0.01 })

  // ---- Roller door: slats on a steel frame, with the drum boxed in above, over a worn concrete sill.
  m.at(FRONT.frame, () => {
    for (let y = 0.1, k = 0; y < DOOR_H - 0.06; y += 0.128, k++) m.beam([[0.004, 0], [0.02, 0.03], [0.064, 0.042], [0.108, 0.03], [0.124, 0], [0.124, -0.03], [0.004, -0.03]], (v, o, e) => V(DOOR + (e ? 1 : -1) * (DOOR_W / 2 - 0.03), y + v, -0.1 + o), k % 5 === 2 ? STEEL_DARK : STEEL, 0.07)
    m.box([DOOR_W - 0.1, 0.09, 0.07], [DOOR, 0.085, -0.09], STEEL_DARK, { bevel: 0.016 })
    for (const q of [-1, 1]) {
      m.box([0.13, DOOR_H + 0.02, 0.3], [DOOR + q * (DOOR_W / 2 + 0.02), DOOR_H / 2, -0.06], STEEL_DARK, { bevel: 0.018 })
      m.box([0.26, 0.05, 0.05], [DOOR + q * 0.42, 0.3, -0.035], IRON, { bevel: 0.014 })
      // Kerbs that keep the carts off the frame.
      m.box([0.18, 0.62, 0.2], [DOOR + q * (DOOR_W / 2 + 0.2), 0.18, 0.16], AMBER, { bevel: 0.03, wobble: 0.008 })
      caps.push({ at: [DOOR + q * (DOOR_W / 2 + 0.2), 0.485, D / 2 + 0.16], size: [0.17, 0.19], depth: 0.07, seed: 2250 + q })
    }
    m.box([DOOR_W + 0.42, 0.34, 0.36], [DOOR, DOOR_H + 0.15, 0.03], STEEL, { bevel: 0.03 })
    for (const q of [-0.8, 0, 0.8]) m.box([0.07, 0.36, 0.38], [DOOR + q, DOOR_H + 0.15, 0.035], STEEL_DARK, { bevel: 0.012 })
    m.box([DOOR_W + 0.5, 0.34, 0.9], [DOOR, -0.1, 0.28], LINTEL, { bevel: 0.04, wobble: 0.015 })
  })

  // ---- The sign, on iron brackets across the teeth, and a cog beside the door.
  const board = { x: 0.32, y: H + 0.47, w: 4.0, h: 0.8, z: D / 2 + out + 0.17 }
  for (let k = 0; k < 4; k++) m.box([board.w - rand() * 0.03, board.h / 4 - 0.008, 0.07], [board.x + (rand() - 0.5) * 0.02, board.y - board.h / 2 + (k + 0.5) * (board.h / 4), board.z + rand() * 0.006], '#6a4532', { bevel: 0.012, shade: 0.1 })
  for (const q of [-1, 1]) { m.box([0.09, board.h + 0.16, 0.05], [board.x + q * (board.w / 2 - 0.24), board.y, board.z + 0.045], IRON, { bevel: 0.012 }); rod(m, V(board.x + q * 1.5, board.y - 0.1, D / 2 - 0.05), V(board.x + q * 1.5, board.y - 0.1, board.z), 0.028, 0.028, IRON) }
  m.box([board.w + 0.1, 0.07, 0.16], [board.x, board.y + board.h / 2 + 0.03, board.z + 0.02], IRON, { bevel: 0.016 })
  caps.push({ at: [board.x, board.y + board.h / 2 + 0.06, board.z + 0.02], size: [board.w + 0.06, 0.16], depth: 0.13, seed: 2260 })
  icy.push(straightEdge(V(board.x - board.w / 2, board.y - board.h / 2, board.z + 0.03), V(board.x + board.w / 2, board.y - board.h / 2, board.z + 0.03), 40))
  // Between the roller door and the window: a cast cog, as wide as a hand is long.
  m.at(new THREE.Matrix4().setPosition(0.52, 1.0, D / 2 + 0.035), () => {
    m.add(new THREE.TorusGeometry(0.15, 0.03, 8, 28), RUST, { shade: 0 })
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; m.box([0.055, 0.06, 0.055], [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], RUST, { bevel: 0.01, turn: [0, 0, a - Math.PI / 2], shade: 0.05 }) }
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; rod(m, V(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0), V(-Math.cos(a) * 0.14, -Math.sin(a) * 0.14, 0), 0.016, 0.016, RUST, { sides: 6 }) }
    m.add(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 16), RUST, { turn: [Math.PI / 2, 0, 0] })
  })

  // ---- The stack, a vent, and pipework down the left side.
  const stack = { x: 1.55, z: -1.25, size: 0.84, from: 2.4, top: 6.05 }
  brickStack(m, stack)
  for (const y of [4.6, 5.62]) m.box([stack.size + 0.1, 0.1, stack.size + 0.1], [stack.x, y, stack.z], LINTEL, { bevel: 0.025 })
  caps.push({ at: [stack.x, stack.top + 0.06, stack.z], size: [stack.size + 0.18, stack.size + 0.16], depth: 0.15, seed: 2270 })
  const vent = V(-0.35, roofAt(-0.35), 1.0)
  rod(m, vent.clone().add(V(0, -0.2, 0)), vent.clone().add(V(0, 0.62, 0)), 0.13, 0.13, STEEL_DARK, { sides: 16 })
  m.add(lathe([[0, 0.98], [0.06, 0.96], [0.27, 0.8], [0.28, 0.76], [0.2, 0.75], [0.2, 0.6], [0.13, 0.58]], 20), STEEL, { at: vent.toArray(), shade: 0 })
  rod(m, V(-W / 2 - 0.09, 0.2, -1.35), V(-W / 2 - 0.09, H + 0.1, -1.35), 0.055, 0.055, RUST, { sides: 12 })
  rod(m, V(-W / 2 - 0.09, 0.85, -1.35), V(-W / 2 - 0.09, 0.85, -0.95), 0.04, 0.04, RUST, { sides: 10 })
  m.add(new THREE.TorusGeometry(0.09, 0.014, 6, 18), '#b0402f', { at: [-W / 2 - 0.2, 0.85, -1.15], turn: [0, Math.PI / 2, 0] })
  rod(m, V(-W / 2 - 0.09, 0.85, -1.15), V(-W / 2 - 0.2, 0.85, -1.15), 0.016, 0.016, IRON)

  // ---- The signal: three lamps you can read from the gallery's gate, hooded against the sun, on a riveted mast.
  const { x: sx, z: sz, y: sy, gap } = SIGNAL
  m.box([0.62, 0.42, 0.62], [sx, 0.0, sz], LINTEL, { bevel: 0.05, wobble: 0.015 })
  m.add(lathe([[0.2, 0.2], [0.2, 0.25], [0.11, 0.3], [0.085, 0.42]], 18), STEEL_DARK, { at: [sx, 0, sz] })
  rod(m, V(sx, 0.2, sz), V(sx, sy + gap * 1.5 + 0.12, sz), 0.08, 0.07, HOUSING, { sides: 14 })
  rod(m, V(sx, sy - 0.3, sz), V(-W / 2 + 0.05, sy - 0.75, D / 2 - 0.12), 0.03, 0.03, IRON)
  m.beam(chamfered(-0.39, 0.39, -gap * 1.5 - 0.1, gap * 1.5 + 0.1, 0.1), (u, v, e) => V(sx + u, sy + v, sz + 0.12 + e * 0.05), YELLOW, 0.03)
  m.beam(chamfered(-0.31, 0.31, -gap * 1.5 - 0.02, gap * 1.5 + 0.02, 0.08), (u, v, e) => V(sx + u, sy + v, sz + 0.1 + e * 0.3), HOUSING, 0.03)
  for (let k = 0; k < 3; k++) {
    const y = sy + (k - 1) * gap
    m.add(new THREE.TorusGeometry(0.235, 0.026, 10, 32), IRON, { at: [sx, y, sz + 0.41], shade: 0 })
    // Each hood is a half pipe, longer over the top.
    for (let i = 0; i < 12; i++) { const a0 = (-0.1 + (i / 12) * 1.2) * Math.PI, a1 = (-0.1 + ((i + 1) / 12) * 1.2) * Math.PI, r = 0.262, far = (a) => 0.1 + 0.2 * Math.max(0, Math.sin(a)) ** 0.7
      m.beam([[0, 0], [1, 0], [1, 0.018], [0, 0.018]], (u, n, e) => { const a = u ? a1 : a0; return V(sx + Math.cos(a) * (r + n), y + Math.sin(a) * (r + n), sz + 0.39 + (e ? far(a) : 0)) }, HOUSING, 0.02) }
    caps.push({ at: [sx, y + 0.28, sz + 0.5], size: [0.3, 0.2], depth: 0.07, seed: 2280 + k })
  }
  m.box([0.72, 0.06, 0.44], [sx, sy + gap * 1.5 + 0.12, sz + 0.24], HOUSING, { bevel: 0.018 })
  caps.push({ at: [sx, sy + gap * 1.5 + 0.15, sz + 0.24], size: [0.72, 0.44], depth: 0.15, seed: 2290 })

  // ---- The lantern by the door, on a bracket.
  const [lx, ly, lz] = LAMP, size = 1.05, hook = ly + 0.46 * size + 0.05
  rod(m, V(lx, hook + 0.02, D / 2 - 0.02), V(lx, hook + 0.02, lz + 0.05), 0.02, 0.02, IRON)
  rod(m, V(lx, hook - 0.24, D / 2), V(lx, hook, lz - 0.12), 0.015, 0.015, IRON)
  m.box([0.1, 0.4, 0.04], [lx, hook - 0.1, D / 2 + 0.03], IRON, { bevel: 0.012 })
  m.at(new THREE.Matrix4().makeScale(size, size, size).setPosition(lx, ly, lz), (q) => lanternBody(q, 0))
  lanternSnow(s, lx, ly, lz, size, 2300)

  // ---- Crates and a drum beside the window, waiting to go in.
  const crate = (x, z, y, w, turn) => {
    m.at(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z), () => {
      m.box([w - 0.05, w - 0.05, w - 0.05], [0, w / 2, 0], CRATE_DARK, { bevel: 0.01 })
      for (const [a, q] of [[0, 1], [0, -1], [1, 1], [1, -1]]) m.at(new THREE.Matrix4().makeRotationY(a * Math.PI / 2).setPosition(0, 0, 0), () => {
        for (let k = 0; k < 4; k++) m.box([w - 0.02, w / 4 - 0.012, 0.025], [0, (k + 0.5) * (w / 4), q * (w / 2 - 0.018)], CRATE, { bevel: 0.007, shade: 0.12 })
        for (const e of [-1, 1]) m.box([0.075, w, 0.03], [e * (w / 2 - 0.05), w / 2, q * (w / 2 + 0.004)], CRATE_DARK, { bevel: 0.008 })
      })
      for (let k = 0; k < 4; k++) m.box([w - 0.01, 0.025, w / 4 - 0.01], [0, w - 0.005, (k - 1.5) * (w / 4)], CRATE, { bevel: 0.007, shade: 0.12 })
    })
    caps.push({ at: [x, y + w, z], turn, size: [w * 0.94, w * 0.94], depth: 0.13, seed: 2310 + caps.length })
  }
  crate(W / 2 + 0.62, 1.35, -0.04, 0.66, 0.14); crate(W / 2 + 0.68, 0.55, -0.04, 0.56, -0.2); crate(W / 2 + 0.6, 1.32, 0.62, 0.46, 0.5)
  m.add(lathe([[0, 0.8], [0.24, 0.8], [0.25, 0.83], [0.275, 0.83], [0.28, 0.79], [0.27, 0.56], [0.288, 0.55], [0.288, 0.51], [0.27, 0.5], [0.27, 0.28], [0.288, 0.27], [0.288, 0.23], [0.27, 0.22], [0.275, -0.06]], 26), '#2f7f86', { at: [W / 2 + 0.5, 0, -0.2], shade: 0 })
  m.add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), KNOB, { at: [W / 2 + 0.62, 0.815, -0.13] })
  caps.push({ at: [W / 2 + 0.5, 0.82, -0.2], size: [0.48, 0.48], depth: 0.11, seed: 2330 })

  const flat = buildCap(caps)
  return {
    timber: m.geometry(), brick: layBricks(b.geometry()), room: room.geometry(), glass: glass.geometry(), snow: [flat, s.geometry()], ice: hangIcicles(icy, { seed: 2340, gap: 0.17, longest: 0.42 }),
    sign: { texture: signText(home.project), at: [board.x, board.y, board.z + 0.044], size: [board.w - 0.1, ((board.w - 0.1) * 192) / 1024] },
    smoke: { position: [stack.x - 0.16, stack.top + 0.46, stack.z + 0.05], size: 1.05 },
    lamp: { position: LAMP, size },
    signal: { at: [sx, sy, sz + 0.4], gap, r: 0.215 },
    colliders: [
      { box: [W / 2, (H + 0.7) / 2, D / 2], at: [0, (H + 0.7) / 2, 0] }, { box: [0.44, 3, 0.44], at: [stack.x, 3, stack.z] }, { box: [0.32, 2.5, 0.32], at: [sx, 2.5, sz] },
      { box: [0.42, 0.55, 0.85], at: [W / 2 + 0.6, 0.55, 1.0] }, { box: [0.27, 0.41, 0.27], at: [W / 2 + 0.5, 0.41, -0.2] },
    ],
  }
}
