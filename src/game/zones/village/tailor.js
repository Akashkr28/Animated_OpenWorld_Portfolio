import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTouchDevice } from '../../../lib/device'
import { DISPLAY } from '../../world/labels'
import { PLANS } from '../../world/layout'
import { METAL, SHAKE, WOOD } from '../../world/textures'
import { around, brickStack, lanternBody, roof, roofShape, windowGlass, windowRoom, windowWood } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { buildCap, hangIcicles, roofSnow, Snow, straightEdge } from '../cabin/snow'
import { lanternSnow, peakSnow } from '../lamps/lampShape'
import { IRON, KNOB, lathe, mesher, placed, rod, rope, STONES, TAU, V } from '../shapes'

// A tailor's shop, for the project that tailors resumes. Its gable faces the street over a blue shopfront, with a
// half-made jacket and a sewing machine in the window. Outside, a board shows one line being checked, as the app does it.
// +z is the front.
const { w: W, d: D, door: DOOR, lamp: LAMP, board: BOARD, spool: SPOOL } = PLANS.tailor
const H = 3.05, T = 0.22, BLUE = '#2f74b2', BLUES = ['#3a80bf', '#2e72b0'], DEEP = '#215d94', CREAM = '#fbf1da', CREAMS = ['#fdf1d8', '#f3e6ca', '#fff6e0'], TIMBER = '#5f4433', BOARDS = '#a07650', STEEL = '#b9c0c8', THREAD = '#2a74bb', THREADS = ['#2a74bb', '#2468aa'], RED = '#c03a34'
const SLATES = ['#59636f', '#66707c', '#4d5762', '#717b86'], CLOTHS = ['#2b5f94', '#b8483c', '#d9b25c', '#4c7a62', '#7d5a86', '#d8cbb2'], WICKER = '#a67c4c'
const SURFACES = [
  ...[BLUE, ...BLUES, DEEP, CREAM, ...CREAMS].map((c) => [c, [WOOD, 0.4]]), ...[TIMBER, BOARDS].map((c) => [c, [WOOD, 0]]), [STEEL, [METAL, 0]],
  ...[...THREADS, ...CLOTHS, WICKER, ...SLATES].map((c) => [c, [SHAKE, 0]]),
]
const onWall = (x, z, turn) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
const FRONT = { frame: onWall(0, D / 2, 0) }, BACK = { frame: onWall(0, -D / 2, Math.PI) }, LEFT = { frame: onWall(-W / 2, 0, -Math.PI / 2) }, RIGHT = { frame: onWall(W / 2, 0, Math.PI / 2) }
const win = (wall, x, y, w, h, view = null) => ({ wall, x, y, w, h, open: null, view })
const WINDOWS = [win(LEFT, 0, 1.75, 1.2, 1.15, 'shelf'), win(RIGHT, 0, 1.75, 1.2, 1.15, 'plant'), win(BACK, 0, 1.75, 1.3, 1.15, 'lamp')], LOFT = win(FRONT, 0, 4.05, 0.9, 0.86, 'lamp')
const SHOW = { wall: FRONT, x: -0.88, y: 1.44, w: 2.44, h: 1.62 }, DOORWAY = { x: DOOR, y: 1.06, w: 0.98, h: 2.12 }, PEEP = win(FRONT, DOOR, 1.5, 0.54, 0.8)
// Its ridge runs front to back, so it's drawn along x like the others and then turned.
const ROOF = roofShape({ x0: -D / 2 - 0.42, x1: D / 2 + 0.5, half: W / 2 + 0.45, ridge: 5.5, eave: 2.94, sag: 0.03 }), TURNED = new THREE.Matrix4().makeRotationY(-Math.PI / 2)

// ---- Lettering: one sheet for the shop's name, the board and its two marks.
const SHEET = 2048, PLACES = { name: [0, 0, 2048, 300], board: [0, 320, 1560, 1140], tick: [1600, 330, 200, 200], cross: [1600, 560, 200, 200] }
function painted(name, w, h, matrix) {
  const [x, y, pw, ph] = PLACES[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv
  for (let i = 0; i < 4; i++) uv.setXY(i, (x + uv.getX(i) * pw) / SHEET, 1 - (y + (1 - uv.getY(i)) * ph) / SHEET)
  return matrix ? g.applyMatrix4(matrix) : g
}
// The same three lines the app's own home page uses to explain itself.
const LINES = [['Original', 'Helped move two services into Docker', '#eef1f4', '#2a3340'], ['Supported', 'Contributed to moving two services into Docker', '#d6e7f6', '#123f6c'], ['Made up', 'Led the migration to Docker and Kubernetes', '#f9dcd9', '#9c1f1c']]
const ROW = { top: 250, tall: 262, gap: 30 }
function sheet(project) {
  const canvas = document.createElement('canvas'), k = isTouchDevice() ? 0.5 : 1
  canvas.width = canvas.height = SHEET * k
  const c = canvas.getContext('2d')
  c.scale(k, k)
  c.textBaseline = 'middle'; c.textAlign = 'center'
  c.font = `800 210px ${DISPLAY}`
  c.fillStyle = 'rgba(4,20,40,.55)'; c.fillText(project.title, 1029, 138)
  c.fillStyle = '#fff3dc'; c.fillText(project.title, 1024, 131)
  // Underlined in running stitch.
  c.strokeStyle = '#f0bf4c'; c.lineWidth = 11; c.lineCap = 'round'; c.setLineDash([44, 30])
  c.beginPath(); c.moveTo(330, 268); c.lineTo(1718, 268); c.stroke(); c.setLineDash([])
  const [X, Y, BW, BH] = PLACES.board
  c.fillStyle = '#fbf8f0'; c.fillRect(X, Y, BW, BH)
  c.textAlign = 'left'
  c.fillStyle = '#14202e'; c.font = `800 118px ${DISPLAY}`; c.fillText('Every line is checked', X + 60, Y + 130)
  let wide = 0
  LINES.forEach(([tag, text, back, ink], i) => {
    const y = Y + ROW.top + i * (ROW.tall + ROW.gap)
    c.fillStyle = back; c.beginPath(); c.roundRect(X + 50, y, BW - 100, ROW.tall, 20); c.fill()
    c.fillStyle = ink; c.font = `800 62px ${DISPLAY}`; c.fillText(tag, X + 90, y + 70)
    c.font = `600 52px ${DISPLAY}`; wide = c.measureText(text).width
    c.fillText(text, X + 90, y + 176)
  })
  for (const [name, back] of [['tick', '#1a6bb5'], ['cross', '#c42a26']]) {
    const [x, y, s] = PLACES[name], m = (a) => a * s
    c.fillStyle = back; c.beginPath(); c.arc(x + s / 2, y + s / 2, s * 0.47, 0, 7); c.fill()
    c.strokeStyle = '#ffffff'; c.lineWidth = s * 0.11; c.lineJoin = 'round'; c.beginPath()
    if (name === 'tick') { c.moveTo(x + m(0.28), y + m(0.53)); c.lineTo(x + m(0.44), y + m(0.68)); c.lineTo(x + m(0.73), y + m(0.35)) } else { c.moveTo(x + m(0.33), y + m(0.33)); c.lineTo(x + m(0.67), y + m(0.67)); c.moveTo(x + m(0.67), y + m(0.33)); c.lineTo(x + m(0.33), y + m(0.67)) }
    c.stroke()
  }
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return { texture: t, struck: wide / BW } // and how much of the board's width the struck-out line takes
}

// The scissors that hang outside: cut from plate, open a little, with brass bows. Hung from the top, so they can swing.
function scissors() {
  const m = mesher(4102, SURFACES)
  for (const q of [-1, 1]) m.at(new THREE.Matrix4().makeRotationZ(q * 0.2).setPosition(0, -0.52, q * 0.02), () => {
    m.beam([[-0.052, 0.04], [0.052, 0.04], [0.06, -0.1], [0.012, -0.72], [-0.012, -0.74], [-0.05, -0.1]], (u, v, e) => V(u * q, v, (e - 0.5) * 0.034), STEEL, 0.03)
    m.beam([[-0.04, 0], [0.04, 0], [0.07, 0.24], [0.02, 0.25]], (u, v, e) => V(u * q, v, (e - 0.5) * 0.04), STEEL, 0.03)
    m.add(new THREE.TorusGeometry(0.115, 0.026, 10, 28), KNOB, { at: [q * 0.085, 0.35, 0], scale: [0.86, 1.15, 1], shade: 0.02 })
  })
  m.add(lathe([[0.001, 0.05], [0.03, 0.045], [0.042, 0.03], [0.042, -0.03], [0.03, -0.045], [0.001, -0.05]], 18), KNOB, { at: [0, -0.52, 0], turn: [Math.PI / 2, 0, 0] })
  for (const q of [-1, 1]) for (let k = 0; k < 3; k++) m.add(new THREE.TorusGeometry(0.02, 0.006, 5, 10), IRON, { at: [q * (0.145 - k * 0.006), -0.018 - k * 0.032, 0], turn: [0, (k % 2) * (Math.PI / 2), 0] })
  return m.geometry()
}
// The checker's glass: a brass ring on a turned handle, held by a slide. Its middle is at 0.
function magnifier() {
  const m = mesher(4103, SURFACES)
  m.add(new THREE.TorusGeometry(0.135, 0.019, 10, 36), KNOB, { shade: 0.02 })
  m.add(new THREE.TorusGeometry(0.135, 0.01, 8, 36), IRON, { at: [0, 0, 0.016], shade: 0 })
  m.add(lathe([[0.001, 0.25], [0.022, 0.24], [0.03, 0.2], [0.022, 0.12], [0.026, 0.05], [0.018, 0.0], [0.001, 0]], 16), TIMBER, { at: [0.15, 0, 0], turn: [0, 0, -Math.PI / 2] })
  m.box([0.07, 0.1, 0.07], [0.37, 0, -0.005], KNOB, { bevel: 0.012 })
  return m.geometry()
}

export function buildTailor(home) {
  const m = mesher(4101, SURFACES), room = mesher(4104), glass = mesher(4105), rand = m.rand, s = new Snow(), caps = [], icy = []
  const stone = () => STONES[Math.floor(rand() * 4)], pick = (list) => list[Math.floor(rand() * list.length)]

  // ---- Walls: cream boards on a stone base. The front is left dark below the sign, where the shopfront covers it.
  const lapped = (holes, a, b, y0, y1, hexes, reach) => {
    for (let y = y0; y < y1 - 0.03;) {
      const tall = Math.min(0.2 + rand() * 0.05, y1 - y), edge = reach ? reach(y + tall) : Infinity, left = Math.max(a, -edge), right = Math.min(b, edge), joint = left + (right - left) * (0.25 + rand() * 0.5), proud = 0.034 + rand() * 0.01
      if (right - left > 0.1) for (const [p, q] of [[left, joint], [joint, right]]) { const hex = pick(hexes); around(holes, p, q, y, y + tall, (xa, xb, ya, yb) => { if (xb - xa > 0.03) m.beam([[ya + 0.003, 0], [ya + 0.003, proud + 0.01], [ya + 0.018, proud + 0.02], [yb - 0.016, proud], [yb - 0.003, proud - 0.012], [yb - 0.003, 0]], (v, o, e) => V(e ? xb - 0.004 : xa + 0.004, v, o), hex, 0.05) }) }
      y += tall
    }
  }
  const under = (x) => ROOF.ridge - 0.06 - (Math.abs(x) * (ROOF.ridge - ROOF.eave)) / ROOF.half, reach = (y) => ((ROOF.ridge - 0.06 - y) * ROOF.half) / (ROOF.ridge - ROOF.eave)
  for (const [wall, half, holes, tall] of [[FRONT, W / 2, [SHOW, DOORWAY], H], [BACK, W / 2, [WINDOWS[2]], H], [LEFT, D / 2, [WINDOWS[0]], H], [RIGHT, D / 2, [WINDOWS[1]], H]]) m.at(wall.frame, () => {
    around(holes, -half + 0.01, half - 0.01, 0.1, tall, (xa, xb, ya, yb) => m.box([xb - xa, yb - ya, T], [(xa + xb) / 2, (ya + yb) / 2, -T / 2], wall === FRONT ? DEEP : CREAMS[1], { bevel: 0.001, shade: 0 }))
    if (wall !== FRONT) lapped(holes, -half + 0.06, half - 0.06, 0.44, tall, CREAMS)
    for (const [y, h] of [[-0.14, 0.4], [0.22, 0.24]]) for (let x = -half - 0.08; x < half + 0.05;) {
      const wide = Math.min(0.32 + rand() * 0.4, half + 0.1 - x), over = wall === FRONT && (y > 0 || (x + wide > DOOR - 0.6 && x < DOOR + 0.6))
      if (wide > 0.12 && !over) m.box([wide - 0.018, h + rand() * 0.04, 0.24 + rand() * 0.05], [x + wide / 2, y + h / 2, 0], stone(), { bevel: 0.045, wobble: 0.028, shade: 0.1 })
      x += wide
    }
  })
  for (const x of [-1, 1]) for (const z of [-1, 1]) { m.box([0.22, H - 0.34, 0.22], [x * (W / 2 - 0.02), (H + 0.42) / 2, z * (D / 2 - 0.02)], z > 0 ? BLUE : TIMBER, { bevel: 0.034, wobble: 0.008 }); m.box([0.42, 0.62, 0.42], [x * (W / 2 - 0.01), 0.12, z * (D / 2 - 0.01)], stone(), { bevel: 0.06, wobble: 0.035 }) }
  // Both gables, boarded, with dark timbers over the boards at the front.
  for (const wall of [FRONT, BACK]) m.at(wall.frame, () => {
    const holes = wall === FRONT ? [LOFT] : [], low = V(0, 3.4, 0)
    around(holes, -W / 2 + 0.05, W / 2 - 0.05, H, LOFT.y + LOFT.h / 2, (xa, xb, ya, yb) => { const y1 = Math.min(yb, under(Math.max(Math.abs(xa), Math.abs(xb)))); if (y1 - ya > 0.02) m.box([xb - xa, y1 - ya, 0.1], [(xa + xb) / 2, (ya + y1) / 2, -0.08], CREAMS[1], { bevel: 0.001, shade: 0 }) })
    const t = LOFT.y + LOFT.h / 2
    m.beam([[-reach(t), t], [reach(t), t], [0, ROOF.ridge - 0.07]], (x, y, e) => V(x, y, -0.03 - e * 0.1), CREAMS[1], 0)
    for (const q of [-1, 1]) m.beam([[q * 0.46, H], [q * (W / 2 - 0.02), H], [q * (W / 2 - 0.02), under(W / 2)], [q * 0.46, under(0.46)]], (x, y, e) => V(x, y, -0.03 - e * 0.1), CREAMS[1], 0)
    lapped(holes, -W / 2 + 0.04, W / 2 - 0.04, H + 0.04, ROOF.ridge - 0.16, CREAMS, reach)
    if (wall === BACK) return
    m.box([W + 0.1, 0.17, 0.12], [0, H + 0.03, 0.08], TIMBER, { bevel: 0.026 })
    for (const q of [-1, 1]) { m.box([0.15, under(1.2) - H, 0.1], [q * 1.2, (H + under(1.2)) / 2, 0.072], TIMBER, { bevel: 0.022 }); m.box([0.13, 0.95, 0.09], [q * 0.86, 3.5, 0.066], TIMBER, { bevel: 0.02, turn: [0, 0, q * 0.55] }) }
    m.box([0.14, 0.72, 0.1], [0, 4.97, 0.072], TIMBER, { bevel: 0.02 }); m.box([1.9, 0.14, 0.1], [0, 4.66, 0.076], TIMBER, { bevel: 0.022 })
    low.set(0, 0, 0)
  })
  m.at(TURNED, () => roof(m, ROOF, { row: 0.31, thick: 0.07, rafters: 0.62, tones: SLATES }))
  s.frame = TURNED
  roofSnow(s, ROOF, { depth: 0.3, seat: 0.15, seed: 4110, bare: 0.12, columns: 64 })
  s.frame = new THREE.Matrix4()
  for (const q of [-1, 1]) icy.push(straightEdge(V(q * (ROOF.half + 0.04), ROOF.eave - 0.12, -ROOF.x1 + 0.1), V(q * (ROOF.half + 0.04), ROOF.eave - 0.12, ROOF.x1 - 0.1), q * 4))
  const stack = { x: 1.15, z: -1.05, size: 0.66, from: 3.6, top: 6.1 }
  brickStack(m, stack)
  caps.push({ at: [stack.x, stack.top + 0.06, stack.z], size: [stack.size + 0.16, stack.size + 0.14], depth: 0.13, seed: 4111 })

  for (const q of [...WINDOWS, LOFT]) {
    windowWood(m, q); windowRoom(room, q); windowGlass(glass, q)
    const at = V(q.x, q.y - q.h / 2 - 0.005, 0.11).applyMatrix4(q.wall.frame), turned = Math.abs(q.wall.frame.elements[0]) < 0.5
    caps.push({ at: at.toArray(), size: turned ? [0.21, q.w + 0.2] : [q.w + 0.2, 0.21], depth: 0.085, seed: 4120 + caps.length })
  }

  // ---- The shopfront: painted panels, a great window, a door with a light, and pilasters between them.
  const x0 = SHOW.x - SHOW.w / 2, x1 = SHOW.x + SHOW.w / 2, y0 = SHOW.y - SHOW.h / 2, y1 = SHOW.y + SHOW.h / 2
  m.at(FRONT.frame, () => {
    for (const x of [-W / 2 + 0.14, 0.72, W / 2 - 0.14]) {
      m.box([0.25, 2.1, 0.13], [x, 1.25, 0.07], BLUE, { bevel: 0.02, shade: 0.03 }); m.box([0.12, 1.5, 0.03], [x, 1.35, 0.142], BLUES[0], { bevel: 0.012, shade: 0.03 })
      m.box([0.31, 0.3, 0.2], [x, 0.2, 0.085], DEEP, { bevel: 0.025 }); m.box([0.33, 0.1, 0.21], [x, 2.28, 0.09], CREAM, { bevel: 0.022 }); m.box([0.27, 0.34, 0.17], [x, 2.5, 0.09], BLUE, { bevel: 0.03 })
    }
    m.box([SHOW.w + 0.02, y0 - 0.08, 0.1], [SHOW.x, (y0 + 0.02) / 2, 0.05], DEEP, { bevel: 0.01, shade: 0 })
    for (let k = 0; k < 3; k++) m.box([0.7, 0.36, 0.035], [SHOW.x + (k - 1) * 0.79, 0.35, 0.108], BLUES[k % 2], { bevel: 0.022, shade: 0.04 })
    m.box([SHOW.w + 0.06, 0.1, 0.26], [SHOW.x, y0 - 0.03, 0.11], CREAM, { bevel: 0.024 })
    for (const q of [-1, 1]) { m.box([0.09, SHOW.h, 0.16], [SHOW.x + q * (SHOW.w / 2 - 0.03), SHOW.y, -0.03], BLUE, { bevel: 0.014 }); m.box([SHOW.w, 0.08, 0.16], [SHOW.x, SHOW.y + q * (SHOW.h / 2 - 0.03), -0.03], BLUE, { bevel: 0.014 }) }
    for (const x of [-0.41, 0.41]) m.box([0.05, SHOW.h - 0.05, 0.06], [SHOW.x + x, SHOW.y, -0.06], BLUE, { bevel: 0.012 })
    m.box([SHOW.w - 0.05, 0.05, 0.06], [SHOW.x, y1 - 0.36, -0.06], BLUE, { bevel: 0.012 })
    const { w, h } = DOORWAY, z = -0.07
    for (const q of [-1, 1]) { m.box([0.03, h, 0.2], [DOOR + q * (w / 2 - 0.012), h / 2, -0.07], CREAM, { bevel: 0.006 }); m.box([0.17, h - 0.08, 0.05], [DOOR + q * (w / 2 - 0.12), h / 2 + 0.02, z], BLUES[0], { bevel: 0.012, shade: 0.03 }) }
    for (const [y, tall] of [[0.2, 0.22], [0.98, 0.16], [2.0, 0.17]]) m.box([w - 0.3, tall, 0.05], [DOOR, y, z], BLUES[0], { bevel: 0.012, shade: 0.03 })
    m.box([w - 0.3, 0.66, 0.03], [DOOR, 0.6, z - 0.012], DEEP, { bevel: 0.006 }); m.box([w - 0.42, 0.46, 0.035], [DOOR, 0.6, z + 0.006], BLUES[1], { bevel: 0.024, shade: 0.03 })
    m.box([0.05, 0.19, 0.016], [DOOR - 0.365, 1.02, z + 0.032], KNOB, { bevel: 0.005 }); m.add(lathe([[0.001, 0.07], [0.026, 0.062], [0.034, 0.044], [0.024, 0.026], [0.012, 0.02], [0.012, 0]], 16), KNOB, { at: [DOOR - 0.365, 1.03, z + 0.034], turn: [Math.PI / 2, 0, 0] })
    for (const [d, wide, drop] of [[0.24, 1.15, -0.07], [0.6, 1.36, -0.15]]) m.box([wide, 0.4, 0.42], [DOOR, drop, d], stone(), { bevel: 0.045, wobble: 0.02 })
    // The fascia, leaning out a little over the street, between two moulded rails.
    m.beam(chamfered(2.34, 2.98, 0, 0.09, 0.016), (v, o, e) => V(e ? W / 2 + 0.05 : -W / 2 - 0.05, v, 0.12 + o + (v - 2.34) * 0.1), BLUE, 0)
    m.box([W + 0.26, 0.1, 0.3], [0, 2.32, 0.15], CREAM, { bevel: 0.03 }); m.box([W + 0.34, 0.1, 0.4], [0, 3.02, 0.2], CREAM, { bevel: 0.032 })
  })
  windowRoom(room, { ...PEEP, w: 0.66, h: 0.98 }); windowGlass(glass, PEEP); windowGlass(glass, SHOW)
  caps.push({ at: [0, 3.07, D / 2 + 0.21], size: [W + 0.28, 0.36], depth: 0.14, seed: 4130 }, { at: [SHOW.x, y0 + 0.02, D / 2 + 0.15], size: [SHOW.w, 0.18], depth: 0.075, seed: 4131 })
  // Icicles only at the ends, or they'd hang over the name.
  for (const q of [-1, 1]) icy.push(straightEdge(V(q * 1.55, 2.96, D / 2 + 0.39), V(q * (W / 2 + 0.12), 2.96, D / 2 + 0.39), 9 + q))

  // ---- In the window. It lights itself, so each thing is shaded here by hand, from a lamp up at the front.
  const deep = 1.0, zb = D / 2 - deep, lampAt = V(SHOW.x + 0.1, y1 + 0.1, D / 2 - 0.1)
  const glow = (p) => new THREE.Color('#b8642a').lerp(new THREE.Color('#ffce82'), Math.max(0, 1 - p.distanceTo(lampAt) / 2.1))
  const screen = (at, nu, nv) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => at(a / nu, b / nv)), hex = glow(p[0].clone().add(p[2]).multiplyScalar(0.5)); room.tri(p[0], p[1], p[2], hex); room.tri(p[0], p[2], p[3], hex) } }
  screen((u, v) => V(x0 + u * SHOW.w, y0 - 0.02 + v * (SHOW.h + 0.02), zb), 12, 8)
  for (const x of [x0, x1]) screen((u, v) => V(x, y0 - 0.02 + v * (SHOW.h + 0.02), zb + u * (deep - T + 0.02)), 5, 7)
  for (const y of [y0, y1]) screen((u, v) => V(x0 + u * SHOW.w, y, zb + v * (deep - T + 0.02)), 12, 4)
  const lit = (g, hex, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1] } = {}) => {
    const q = (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), V(...scale))), p = q.attributes.position, base = new THREE.Color(hex)
    for (let i = 0; i < p.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => V().fromBufferAttribute(p, i + k)), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), to = lampAt.clone().sub(a).normalize(); room.tri(a, b, c, base.clone().multiplyScalar(0.34 + 0.8 * Math.max(0, n.dot(to) * 0.75 + 0.25))) }
  }
  const box = (w, h, d, at, hex, turn) => { const k = mesher(1); k.box([w, h, d], [0, 0, 0], '#ffffff', { bevel: Math.min(w, h, d) * 0.2, shade: 0 }); lit(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(k.positions, 3)), hex, { at, turn }) }
  {
    // A dress form on a turned stand, in a jacket that's still tacked together.
    const x = SHOW.x - 0.72, z = D / 2 - 0.5, y = y0
    lit(lathe([[0.19, 0], [0.19, 0.025], [0.07, 0.05], [0.028, 0.09], [0.022, 0.36]], 20), '#7a4a26', { at: [x, y, z] })
    lit(lathe([[0.15, 0.3], [0.215, 0.34], [0.225, 0.46], [0.185, 0.66], [0.2, 0.8], [0.235, 0.96], [0.225, 1.06], [0.13, 1.14], [0.075, 1.17], [0.07, 1.25]], 30), '#2f6ea8', { at: [x, y, z], scale: [1, 1, 0.72] })
    lit(lathe([[0.001, 1.315], [0.03, 1.31], [0.04, 1.28], [0.07, 1.262], [0.072, 1.25]], 20), '#a8692f', { at: [x, y, z], scale: [1, 1, 0.8] })
    for (const q of [-1, 1]) {
      lit(new THREE.SphereGeometry(0.088, 16, 12), '#2f6ea8', { at: [x + q * 0.205, y + 1.01, z], scale: [0.8, 1, 0.85] })
      const lapel = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([[0.05, 1.18, 0.07], [0.16, 1.02, 0.155], [0.012, 0.7, 0.152]].flatMap(([a, b, c]) => [x + a * q, y + b, z + c]), 3).clone())
      if (q > 0) { const p = lapel.attributes.position, t = V().fromBufferAttribute(p, 1), r = V().fromBufferAttribute(p, 2); p.setXYZ(1, ...r.toArray()); p.setXYZ(2, ...t.toArray()) }
      lit(lapel, '#5a98cf')
      for (let k = 0; k < 9; k++) box(0.007, 0.03, 0.006, [x + q * 0.13, y + 0.4 + k * 0.065, z + 0.155 + (k > 2 && k < 6 ? -0.018 : 0)], '#fff6e0')
    }
    for (let k = 0; k < 3; k++) lit(new THREE.SphereGeometry(0.014, 10, 8), '#ffd685', { at: [x + 0.02, y + 0.46 + k * 0.1, z + 0.162 - (k === 2 ? 0.018 : 0)] })
    // The tape round its neck.
    for (const q of [-1, 1]) { box(0.034, 0.44, 0.006, [x + q * 0.085, y + 0.93, z + 0.172], '#ffd24d', [-0.05, 0, q * 0.05]); for (let k = 0; k < 8; k++) box(0.018, 0.005, 0.004, [x + q * 0.085, y + 0.75 + k * 0.05, z + 0.178], '#4a3320') }
    // An old sewing machine on a bench, with work under the needle.
    const sx = SHOW.x + 0.42, sy = y0 + 0.42, sz = D / 2 - 0.55
    box(1.26, 0.06, 0.48, [sx, sy - 0.03, sz], '#9a5f30'); for (const a of [-1, 1]) for (const b of [-1, 1]) box(0.05, 0.38, 0.05, [sx + a * 0.55, sy - 0.24, sz + b * 0.18], '#6d3f1d')
    box(0.56, 0.05, 0.22, [sx, sy + 0.026, sz], '#27313d'); box(0.1, 0.3, 0.12, [sx + 0.2, sy + 0.18, sz], '#2b3643'); box(0.5, 0.1, 0.11, [sx + 0.02, sy + 0.36, sz], '#2b3643'); box(0.09, 0.21, 0.1, [sx - 0.2, sy + 0.29, sz], '#2b3643')
    box(0.3, 0.012, 0.004, [sx + 0.02, sy + 0.37, sz + 0.058], '#ffcf6b'); box(0.18, 0.01, 0.004, [sx + 0.02, sy + 0.34, sz + 0.058], '#ffcf6b')
    lit(new THREE.CylinderGeometry(0.006, 0.004, 0.14, 6), '#f4f1e6', { at: [sx - 0.2, sy + 0.12, sz] }); lit(new THREE.TorusGeometry(0.085, 0.015, 8, 24), '#39485a', { at: [sx + 0.285, sy + 0.34, sz], turn: [0, Math.PI / 2, 0] })
    lit(lathe([[0.03, 0], [0.03, 0.01], [0.022, 0.014], [0.022, 0.07], [0.03, 0.075], [0.03, 0.085]], 14), '#e0574a', { at: [sx + 0.08, sy + 0.41, sz] })
    box(0.34, 0.012, 0.3, [sx - 0.24, sy + 0.06, sz + 0.04], '#4f8fc8', [0, 0.14, 0]); box(0.2, 0.3, 0.012, [sx - 0.3, sy - 0.1, sz + 0.25], '#4f8fc8', [0.04, 0.05, 0.03])
    // Paper patterns pinned on the wall, and reels along a shelf.
    for (const [a, b, t] of [[0.1, 1.02, 0.05], [0.52, 1.06, -0.06], [0.9, 0.98, 0.04]]) { box(0.27, 0.36, 0.006, [SHOW.x - 0.15 + a, y0 + b + 0.12, zb + 0.02], '#fff1cf', [0, 0, t]); for (let k = 0; k < 5; k++) box(k ? 0.18 - (k % 2) * 0.04 : 0.11, 0.014, 0.003, [SHOW.x - 0.15 + a - (k ? 0.01 : 0.04), y0 + b + 0.24 - k * 0.055, zb + 0.026], k === 3 && a > 0.4 && a < 0.6 ? '#d8422f' : '#8f6a45', [0, 0, t]) }
  }

  // ---- The lantern, on a bracket from the middle pilaster.
  const [lx, ly, lz] = LAMP, size = 1.0, hook = ly + 0.46 * size + 0.05
  for (const [a, b] of [[V(lx, hook + 0.02, D / 2 + 0.1), V(lx, hook + 0.02, lz + 0.05)], [V(lx, hook - 0.24, D / 2 + 0.12), V(lx, hook, lz - 0.08)]]) rod(m, a, b, 0.017, 0.017, IRON)
  m.box([0.1, 0.36, 0.04], [lx, hook - 0.1, D / 2 + 0.15], IRON, { bevel: 0.012 })
  m.at(new THREE.Matrix4().setPosition(lx, ly, lz), (q) => lanternBody(q, 0))
  lanternSnow(s, lx, ly, lz, size, 4140)

  // ---- The arm the scissors hang from, high in the gable and over the door.
  const arm = { x: 1.72, y: 3.68, z: D / 2 + 0.74 }
  rod(m, V(arm.x, arm.y, D / 2), V(arm.x, arm.y, arm.z + 0.07), 0.017, 0.015, IRON); rod(m, V(arm.x, arm.y - 0.26, D / 2 + 0.02), V(arm.x, arm.y - 0.01, arm.z - 0.06), 0.011, 0.011, IRON)
  m.box([0.09, 0.42, 0.04], [arm.x, arm.y - 0.1, D / 2 + 0.07], IRON, { bevel: 0.012 }); m.add(new THREE.SphereGeometry(0.028, 12, 10), KNOB, { at: [arm.x, arm.y, arm.z + 0.09] })

  // ---- The checking board, on two posts, under a little roof.
  const [bx, bz, turn] = BOARD, stand = placed(bx, 0, bz, turn), board = { w: 1.62, h: 1.184, y: 1.56 }
  m.at(stand, () => {
    for (const q of [-1, 1]) { m.beam(chamfered(-0.055, 0.055, -0.055, 0.055, 0.016), (u, v, e) => V(q * (board.w / 2 + 0.07) + u, e ? 2.34 : -0.65, v), BLUE, 0.04); for (let k = 0; k < 4; k++) { const a = k * 1.7 + q, r = 0.1 + rand() * 0.06; m.box([r * 1.5, r, r * 1.3], [q * (board.w / 2 + 0.07) + Math.cos(a) * 0.14, 0.01, Math.sin(a) * 0.14], stone(), { bevel: 0.035, wobble: 0.03, turn: [0, a, 0] }) } }
    m.box([board.w + 0.05, board.h + 0.05, 0.05], [0, board.y, -0.012], BOARDS, { bevel: 0.01 })
    for (const q of [-1, 1]) m.box([board.w + 0.12, 0.07, 0.09], [0, board.y + q * (board.h / 2 + 0.03), 0.005], BLUE, { bevel: 0.018 })
    for (const q of [-1, 1]) for (let k = 0; k < 4; k++) m.at(new THREE.Matrix4().makeRotationX(q * 0.62).setPosition(0, 2.45, 0), () => m.box([board.w + 0.42, 0.03, 0.115], [(rand() - 0.5) * 0.02, -0.012 + (3 - k) * 0.006, q * (0.05 + k * 0.095)], SLATES[(k + (q > 0 ? 1 : 0)) % 4], { bevel: 0.01, shade: 0.08 }))
    m.box([board.w + 0.46, 0.05, 0.1], [0, 2.47, 0], TIMBER, { bevel: 0.016 })
    // The rail its glass slides on.
    const rx = board.w / 2 - 0.02
    rod(m, V(rx, board.y - board.h / 2 + 0.08, 0.1), V(rx, board.y + board.h / 2 - 0.1, 0.1), 0.014, 0.014, KNOB, { sides: 12 })
    for (const y of [board.y - board.h / 2 + 0.07, board.y + board.h / 2 - 0.09]) m.box([0.05, 0.035, 0.12], [rx, y, 0.055], KNOB, { bevel: 0.01 })
  })
  for (const q of [-1, 1]) { const tilt = new THREE.Matrix4().makeRotationX(q * 0.62).setPosition(0, 2.45, 0); caps.push({ frame: stand.clone().multiply(tilt), at: [0, 0.018, q * 0.19], size: [board.w + 0.38, 0.38], depth: 0.13, seed: 4150 + q }) }
  icy.push(straightEdge(V(-board.w / 2 - 0.15, 2.2, -0.35).applyMatrix4(stand), V(board.w / 2 + 0.15, 2.2, -0.35).applyMatrix4(stand), 31))

  // ---- A reel of thread as tall as a person, its needle standing in it, and the thread running off to the shop.
  const [px, pz] = SPOOL
  m.at(placed(px, 0, pz, 0.3, 0.02), () => {
    const flange = (y, r) => lathe([[0.1, y - 0.075], [r - 0.03, y - 0.075], [r, y - 0.045], [r, y + 0.045], [r - 0.03, y + 0.075], [0.1, y + 0.075]], 36)
    m.add(flange(0.03, 0.62), BOARDS, { shade: 0.03 }); m.add(flange(1.2, 0.62), BOARDS, { shade: 0.03 }); m.add(lathe([[0.001, 1.285], [0.11, 1.28], [0.13, 1.27], [0.13, 1.2]], 20), TIMBER)
    const turns = 19, wound = [[0.3, 0.1]]
    for (let k = 0; k < turns; k++) { const y = 0.13 + (k / turns) * 0.98, fat = 0.475 + Math.sin(((k + 0.5) / turns) * Math.PI) * 0.045; for (let i = 0; i <= 3; i++) wound.push([fat + Math.sin((i / 3) * Math.PI) * 0.022, y + (i / 3) * (0.98 / turns)]) }
    m.add(lathe([...wound, [0.3, 1.12]], 40), THREAD, { shade: 0 })
  })
  const point = V(px - 0.12, 0.5, pz + 0.1), eye = V(px - 0.62, 3.0, pz + 0.3), up = eye.clone().sub(point).normalize()
  m.at(new THREE.Matrix4().compose(point, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up), V(1, 1, 1)), () => {
    const long = eye.distanceTo(point)
    m.add(lathe([[0.001, -0.02], [0.022, 0.5], [0.034, 1.1], [0.036, long - 0.28]], 16), STEEL, { shade: 0 })
    m.add(new THREE.TorusGeometry(0.046, 0.019, 10, 26), STEEL, { at: [0, long - 0.13, 0], scale: [1, 3.1, 1], shade: 0 })
  })
  const through = eye.clone().addScaledVector(up, -0.17), strand = { r: 0.017, hex: THREADS[1] }, tie = V(W / 2 + 0.12, 3.12, D / 2 + 0.3)
  rope(m, V(px + 0.3, 1.1, pz + 0.38), through, -0.16, { ...strand, parts: 12 }); rope(m, through, tie, 0.16, { ...strand, parts: 12 })
  m.add(new THREE.SphereGeometry(0.04, 12, 10), KNOB, { at: tie.toArray() })
  // It carries on along the fascia's lower rail in stitches.
  for (let k = 0; k < 15; k++) m.box([0.2, 0.026, 0.022], [-W / 2 + 0.17 + k * 0.333, 2.32, D / 2 + 0.303], KNOB, { bevel: 0.009, shade: 0.03 })
  peakSnow(s, { at: (u, v) => V(px + Math.cos(u * TAU) * v * 0.6, 1.275, pz + Math.sin(u * TAU) * v * 0.6), depth: 0.14, seed: 4160, around: 30, out: 8 })

  // ---- A basket of cloth on rolls by the window.
  const kx = -2.0, kz = D / 2 + 0.55
  m.add(lathe([[0.2, -0.08], [0.25, 0.0], [0.27, 0.1], [0.262, 0.13], [0.284, 0.16], [0.276, 0.25], [0.3, 0.28], [0.29, 0.37], [0.315, 0.4], [0.315, 0.44], [0.285, 0.45], [0.26, 0.3], [0.001, 0.28]], 26), WICKER, { at: [kx, 0, kz], shade: 0 })
  for (let k = 0; k < 5; k++) { const a = k * 1.256 + 0.3, lean = V(Math.cos(a) * 0.26, 0.86 + (k % 3) * 0.1, Math.sin(a) * 0.2), from = V(kx + Math.cos(a) * 0.1, 0.16, kz + Math.sin(a) * 0.1), to = from.clone().add(lean); rod(m, from, to, 0.072, 0.072, CLOTHS[k], { sides: 16, shade: 0.02 }); rod(m, from.clone().lerp(to, 0.9), to.clone().addScaledVector(lean.clone().normalize(), 0.035), 0.026, 0.026, WICKER, { sides: 10 }); caps.push({ at: to.clone().add(V(0, 0.01, 0)).toArray(), size: [0.13, 0.13], depth: 0.06, seed: 4170 + k }) }

  const rows = LINES.map((_, i) => board.y + board.h / 2 - ((ROW.top + i * (ROW.tall + ROW.gap) + ROW.tall / 2) / PLACES.board[3]) * board.h)
  const words = mergeGeometries([painted('name', 4.0, (4.0 * 300) / 2048, new THREE.Matrix4().makeRotationX(0.1).setPosition(0, 2.66, D / 2 + 0.246)), painted('board', board.w, board.h, stand.clone().multiply(new THREE.Matrix4().setPosition(0, board.y, 0.016)))])
  const { texture, struck } = sheet(home.project)
  return {
    timber: m.geometry(), room: room.geometry(), glass: glass.geometry(), snow: [s.geometry(), buildCap(caps)], ice: hangIcicles(icy, { seed: 4180, gap: 0.17, longest: 0.4 }),
    sign: { texture, at: [0, 0, 0], geometry: words },
    smoke: { position: [stack.x - 0.16, stack.top + 0.46, stack.z + 0.05], size: 0.8 },
    lamp: { position: LAMP, size },
    scissors: { geometry: scissors(), at: [arm.x, arm.y - 0.01, arm.z], size: 0.78 },
    checking: { at: [bx, 0, bz], turn, rows, left: -board.w / 2, right: board.w / 2, glass: magnifier(), tick: painted('tick', 0.15, 0.15), cross: painted('cross', 0.15, 0.15), red: RED, struck: struck * board.w },
    colliders: [
      { box: [W / 2 + 0.06, 2.4, D / 2 + 0.06], at: [0, 2.4, 0] }, { box: [board.w / 2 + 0.14, 1.2, 0.1], at: [bx, 1.2, bz], turn }, { box: [0.55, 0.64, 0.55], at: [px, 0.64, pz] }, { box: [0.26, 0.5, 0.26], at: [kx, 0.5, kz] },
    ],
  }
}
