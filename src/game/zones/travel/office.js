import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTouchDevice } from '../../../lib/device'
import { mulberry32 } from '../../world/heightfield'
import { PLANS } from '../../world/layout'
import { METAL, SHAKE, WOOD } from '../../world/textures'
import { around, lanternBody, roof, roofShape, windowGlass, windowRoom, windowWood } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { buildCap, drape, hangIcicles, roofSnow, Snow, straightEdge } from '../cabin/snow'
import { lanternSnow, peakSnow, WEATHERED } from '../lamps/lampShape'
import { IRON, KNOB, lathe, mesher, placed, rod, rope, STONES, TAU, V } from '../shapes'
import { boulder } from '../Yard'
import { DESTINATIONS, painted, signSheet } from './signs'
import { buildVehicle, CAR, VAN } from './vehicle'

// The travel stop: a small office with a covered counter, a car and a tempo traveller waiting outside, and a signpost by
// the road. +z is the front. Teal and orange are the travel company's own colours. Its teal is #0e3b3c, mixed a shade lighter
// here because the wood's grain and the shade under the eaves both darken it.
const { w: W, d: D, door: DOOR, lamp: LAMP, car, van, post } = PLANS.travel
const H = 2.82, T = 0.22, TEAL = '#124c4c', TEALS = ['#195958', '#154f4e', '#1e6361'], CREAM = '#eadfc8', ORANGE = '#ee8a2c', DEEP = '#c4671c', CLOTH = '#e8872e', PALE = '#f3e7cf', BOARD = '#9b7049', BOARD_DARK = '#7f5a3b'
const SLATES = ['#7d5a41', '#8b664a', '#6d4d38', '#94704f'], PAPER = '#f4ecd8', STRAP = '#6b452c'
const CASES = ['#1f6d6b', '#c8662a', '#8c3b32', '#d9b36a', '#3f5570']
const SURFACES = [
  // Stained more than painted, so the grain shows but nothing has peeled: this is a business that's open.
  ...[TEAL, ...TEALS].map((c) => [c, [WOOD, 0.22]]), ...[CREAM, ORANGE, DEEP].map((c) => [c, [WOOD, 0.45]]), ...[BOARD, BOARD_DARK, WEATHERED].map((c) => [c, [WOOD, 0]]),
  ...[CLOTH, PALE, ...CASES].map((c) => [c, [METAL, 0.92]]), ...SLATES.map((c) => [c, [SHAKE, 0]]), [STRAP, [SHAKE, 0]],
]
const onWall = (x, z, turn) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
const FRONT = { frame: onWall(0, D / 2, 0) }, BACK = { frame: onWall(0, -D / 2, Math.PI) }, LEFT = { frame: onWall(-W / 2, 0, -Math.PI / 2) }, RIGHT = { frame: onWall(W / 2, 0, Math.PI / 2) }
const win = (wall, x, y, w, h, view = null) => ({ wall, x, y, w, h, open: null, view })
const WINDOWS = [win(LEFT, 0.1, 1.62, 1.3, 1.12, 'plant'), win(RIGHT, -0.1, 1.62, 1.2, 1.12, 'lamp'), win(BACK, -1.4, 1.62, 1.1, 1.05, 'shelf'), win(BACK, 1.4, 1.62, 1.1, 1.05, 'chair')]
const DOORWAY = { x: DOOR, y: 1.06, w: 0.98, h: 2.12 }, HATCH = { x: 1.5, y: 1.6, w: 2.3, h: 1.14 }, PEEP = win(FRONT, DOOR, 1.52, 0.52, 0.66)
const ROOF = roofShape({ x0: -W / 2 - 0.42, x1: W / 2 + 0.42, half: D / 2 + 0.55, ridge: 4.1, eave: 2.66, sag: 0.035 })

// One hard-sided suitcase, standing with its handle up: ribbed shell, corner guards, two straps and little wheels.
function suitcase(m, matrix, [w, h, d], hex) {
  m.at(matrix, () => {
    m.beam(chamfered(-w / 2, w / 2, 0.03, h, 0.05), (u, v, e) => V(u, v, (e - 0.5) * d), hex, 0.03)
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) m.box([0.022, h - 0.14, 0.02], [((k - 2) * w) / 6.2, h / 2 + 0.015, s * (d / 2 + 0.004)], hex, { bevel: 0.008, shade: 0.02 })
    m.beam(chamfered(-w / 2 - 0.004, w / 2 + 0.004, 0.026, h + 0.004, 0.052), (u, v, e) => V(u, v, (e - 0.5) * 0.02), IRON, 0)
    for (const x of [-1, 1]) {
      m.beam(chamfered(-0.022, 0.022, 0.018, h + 0.012, 0.006), (u, v, e) => V(x * w * 0.36 + u, v, (e - 0.5) * (d + 0.035)), STRAP, 0.06)
      m.box([0.05, 0.036, 0.012], [x * w * 0.36, h * 0.62, d / 2 + 0.022], KNOB, { bevel: 0.004 })
      for (const z of [-1, 1]) m.add(new THREE.TorusGeometry(0.018, 0.012, 6, 12), '#26262a', { at: [x * (w / 2 - 0.06), 0.024, z * (d / 2 - 0.05)], turn: [0, Math.PI / 2, 0] })
    }
    m.add(new THREE.TorusGeometry(0.055, 0.011, 6, 14, Math.PI), IRON, { at: [0, h + 0.003, 0], scale: [1.2, 0.85, 1] })
  })
}
// A soft holdall lying along x, gathered at both ends, with two rope handles.
function holdall(m, matrix, long, r, hex) {
  m.at(matrix, () => {
    m.add(lathe([[0.001, -long / 2], [r * 0.7, -long / 2 + 0.01], [r * 0.93, -long / 2 + 0.05], [r, -long / 4], [r * 0.97, 0], [r, long / 4], [r * 0.93, long / 2 - 0.05], [r * 0.7, long / 2 - 0.01], [0.001, long / 2]], 18), hex, { at: [0, r * 0.94, 0], turn: [0, 0, Math.PI / 2], shade: 0.02 })
    for (const x of [-1, 1]) { m.add(new THREE.TorusGeometry(r + 0.004, 0.012, 5, 22), STRAP, { at: [x * long * 0.24, r * 0.94, 0], turn: [0, Math.PI / 2, 0] }); rope(m, V(x * long * 0.24, r * 1.8, -0.05), V(x * long * 0.24, r * 1.8, 0.07), -0.05) }
  })
}

// Like the vehicles, it stops at every `yield`. TravelStop.jsx spreads those over many frames, so nobody feels it being built.
export function* buildTravelStop(home) {
  const m = mesher(3101, SURFACES), room = mesher(3102), glass = mesher(3103), rand = mulberry32(3104), s = new Snow(), caps = [], icy = [], signs = []
  const stone = () => STONES[Math.floor(rand() * 4)]

  // ---- Walls: a dark core, lapped boards painted teal, a rubble base, and pale posts at the corners.
  for (const [wall, half, holes] of [[FRONT, W / 2, [DOORWAY, HATCH]], [BACK, W / 2, WINDOWS.slice(2)], [LEFT, D / 2, [WINDOWS[0]]], [RIGHT, D / 2, [WINDOWS[1]]]]) { yield; m.at(wall.frame, () => {
    around(holes, -half + 0.01, half - 0.01, 0.1, H, (xa, xb, ya, yb) => m.box([xb - xa, yb - ya, T], [(xa + xb) / 2, (ya + yb) / 2, -T / 2], TEAL, { bevel: 0.001, shade: 0 }))
    for (let y = 0.42; y < H - 0.03;) {
      const tall = Math.min(0.19 + rand() * 0.05, H - y), joint = (rand() - 0.5) * half * 1.2
      for (const [a, b] of [[-half + 0.06, joint], [joint, half - 0.06]]) {
        const hex = TEALS[Math.floor(rand() * 3)], proud = 0.034 + rand() * 0.01
        around(holes, a, b, y, y + tall, (xa, xb, ya, yb) => { if (xb - xa > 0.03) m.beam([[ya + 0.003, 0], [ya + 0.003, proud + 0.01], [ya + 0.018, proud + 0.02], [yb - 0.016, proud], [yb - 0.003, proud - 0.012], [yb - 0.003, 0]], (v, o, e) => V(e ? xb - 0.004 : xa + 0.004, v, o), hex, 0.07) })
      }
      y += tall
    }
    for (const [y, tall] of [[-0.14, 0.4], [0.22, 0.24]]) for (let x = -half - 0.08; x < half + 0.05;) {
      const wide = Math.min(0.32 + rand() * 0.4, half + 0.1 - x), over = wall === FRONT && x + wide > DOOR - 0.6 && x < DOOR + 0.6
      if (wide > 0.12 && !over) m.box([wide - 0.018, tall + rand() * 0.04, 0.24 + rand() * 0.05], [x + wide / 2, y + tall / 2, 0], stone(), { bevel: 0.045, wobble: 0.028, shade: 0.1 })
      x += wide
    }
  }) }
  yield
  for (const x of [-1, 1]) for (const z of [-1, 1]) { m.box([0.2, H - 0.36, 0.2], [x * (W / 2 - 0.03), (H + 0.44) / 2, z * (D / 2 - 0.03)], CREAM, { bevel: 0.03, wobble: 0.008 }); m.box([0.4, 0.62, 0.4], [x * (W / 2 - 0.02), 0.12, z * (D / 2 - 0.02)], stone(), { bevel: 0.06, wobble: 0.035 }) }
  for (const q of [-1, 1]) m.at(q < 0 ? LEFT.frame : RIGHT.frame, () => {
    // The gable ends, boarded upright, with a pale tie beam.
    const under = (z) => ROOF.ridge - 0.05 - (Math.abs(z) * (ROOF.ridge - ROOF.eave)) / ROOF.half
    m.beam([[-D / 2, H], [D / 2, H], [D / 2, under(D / 2)], [0, ROOF.ridge - 0.07], [-D / 2, under(D / 2)]], (x, y, e) => V(x, y, -0.02 - e * 0.1), TEAL, 0)
    for (let k = -9; k <= 9; k++) { const z = k * 0.204, tall = under(Math.abs(z) + 0.1) - H; if (tall > 0.05) m.box([0.194, tall, 0.045], [z, H + tall / 2, 0.012 + rand() * 0.006], TEALS[Math.floor(rand() * 3)], { bevel: 0.01, shade: 0.07 }) }
    m.box([D + 0.16, 0.17, 0.11], [0, H - 0.01, 0.06], CREAM, { bevel: 0.026 })
  })
  yield
  roof(m, ROOF, { row: 0.31, thick: 0.07, rafters: 0.62, tones: SLATES })
  yield
  roofSnow(s, ROOF, { depth: 0.3, seat: 0.15, seed: 3110, bare: 0.12, columns: 74 })
  for (const q of [-1, 1]) icy.push(straightEdge(V(ROOF.x0, ROOF.eave - 0.12, q * (ROOF.half + 0.04)), V(ROOF.x1, ROOF.eave - 0.12, q * (ROOF.half + 0.04)), q * 4))

  for (const q of WINDOWS) {
    windowWood(m, q); windowRoom(room, q); windowGlass(glass, q)
    m.at(q.wall.frame, () => m.box([q.w + 0.3, 0.05, 0.02], [q.x, q.y - q.h / 2 - 0.05, 0.236], ORANGE, { bevel: 0.008 }))
    const at = V(q.x, q.y - q.h / 2 - 0.005, 0.11).applyMatrix4(q.wall.frame), turned = Math.abs(q.wall.frame.elements[0]) < 0.5
    caps.push({ at: at.toArray(), size: turned ? [0.21, q.w + 0.2] : [q.w + 0.2, 0.21], depth: 0.085, seed: 3120 + caps.length })
  }

  yield
  // ---- The door: orange, panelled, with a light in it.
  m.at(FRONT.frame, () => {
    const { w, h } = DOORWAY, z = -0.08
    for (const q of [-1, 1]) { m.box([0.11, h + 0.04, 0.13], [DOOR + q * (w / 2 + 0.045), h / 2 + 0.02, 0.04], CREAM, { bevel: 0.022 }); m.box([0.03, h, 0.2], [DOOR + q * (w / 2 - 0.012), h / 2, -0.07], CREAM, { bevel: 0.006 }); m.box([0.18, h - 0.08, 0.05], [DOOR + q * (w / 2 - 0.125), h / 2 + 0.02, z], ORANGE, { bevel: 0.012, shade: 0.03 }) }
    m.box([w + 0.34, 0.14, 0.15], [DOOR, h + 0.08, 0.05], CREAM, { bevel: 0.028 })
    for (const [y, tall] of [[0.2, 0.22], [1.08, 0.17], [2.0, 0.17]]) m.box([w - 0.3, tall, 0.05], [DOOR, y, z], ORANGE, { bevel: 0.012, shade: 0.03 })
    m.box([w - 0.3, 0.74, 0.03], [DOOR, 0.65, z - 0.012], DEEP, { bevel: 0.006 })
    for (const q of [-1, 1]) m.box([0.24, 0.54, 0.035], [DOOR + q * 0.155, 0.65, z + 0.006], ORANGE, { bevel: 0.022, shade: 0.03 })
    m.box([0.03, 0.72, 0.04], [DOOR, 1.53, z], ORANGE, { bevel: 0.008 })
    m.box([0.05, 0.19, 0.016], [DOOR + 0.365, 1.05, z + 0.032], KNOB, { bevel: 0.005 }); m.add(lathe([[0.001, 0.07], [0.026, 0.062], [0.034, 0.044], [0.024, 0.026], [0.012, 0.02], [0.012, 0]], 16), KNOB, { at: [DOOR + 0.365, 1.06, z + 0.034], turn: [Math.PI / 2, 0, 0] })
    for (const [x, d, wide] of [[-0.02, 0.24, 1.2], [0.03, 0.62, 1.42]]) m.box([wide, 0.4, 0.42], [DOOR + x, d < 0.4 ? -0.07 : -0.15, d], stone(), { bevel: 0.045, wobble: 0.02 })
  })
  windowRoom(room, { ...PEEP, y: 1.53, w: 0.6, h: 0.8 }); windowGlass(glass, PEEP)

  yield
  // ---- The booking counter: a deep lit opening with a wide shelf, under a striped awning.
  const { x: hx, y: hy, w: hw, h: hh } = HATCH, x0 = hx - hw / 2, x1 = hx + hw / 2, y0 = hy - hh / 2, y1 = hy + hh / 2, deep = 1.15
  m.at(FRONT.frame, () => {
    for (const q of [-1, 1]) { m.box([0.12, hh + 0.2, 0.15], [hx + q * (hw / 2 + 0.04), hy, 0.03], CREAM, { bevel: 0.024 }); m.box([0.03, hh, 0.24], [hx + q * (hw / 2 - 0.012), hy, -0.1], BOARD_DARK, { bevel: 0.006 }) }
    m.box([hw + 0.34, 0.14, 0.16], [hx, y1 + 0.05, 0.03], CREAM, { bevel: 0.026 })
    for (let k = 0; k < 3; k++) m.box([hw + 0.3 - rand() * 0.02, 0.06, 0.2], [hx, y0 - 0.02, -0.06 + k * 0.206], k === 1 ? BOARD_DARK : BOARD, { bevel: 0.014, shade: 0.08 })
    m.box([hw + 0.32, 0.08, 0.035], [hx, y0 - 0.02, 0.47], ORANGE, { bevel: 0.012 })
    for (const q of [-0.92, 0, 0.92]) { m.box([0.07, 0.42, 0.06], [hx + q, y0 - 0.26, 0.06], CREAM, { bevel: 0.014 }); m.beam(chamfered(-0.03, 0.03, -0.03, 0.03, 0.01), (u, v, e) => V(hx + q + u, e ? y0 - 0.06 : y0 - 0.42, (e ? 0.36 : 0.07) + v), CREAM) }
    // On the shelf: a brass bell, two piles of leaflets and a pot of pens.
    const top = y0 + 0.012
    m.add(lathe([[0.001, 0.062], [0.028, 0.056], [0.048, 0.034], [0.054, 0.012], [0.062, 0.008], [0.062, 0]], 22), KNOB, { at: [hx - 0.62, top, 0.24] }); m.add(new THREE.CylinderGeometry(0.008, 0.012, 0.022, 10), KNOB, { at: [hx - 0.62, top + 0.07, 0.24] })
    for (const [x, hex, n] of [[0.55, CLOTH, 7], [0.78, '#1f6d6b', 5]]) for (let k = 0; k < n; k++) m.box([0.15, 0.008, 0.21], [hx + x + rand() * 0.008, top + 0.004 + k * 0.009, 0.2 + rand() * 0.008], k === n - 1 ? hex : PAPER, { bevel: 0.002, turn: [0, (rand() - 0.5) * 0.14, 0], shade: 0.03 })
    m.add(lathe([[0.036, 0.1], [0.042, 0.1], [0.04, 0.002], [0.001, 0]], 16), CASES[0], { at: [hx - 0.2, top, 0.3] })
    for (let k = 0; k < 4; k++) rod(m, V(hx - 0.2, top + 0.02, 0.3), V(hx - 0.2 + Math.cos(k * 1.7) * 0.04, top + 0.17, 0.3 + Math.sin(k * 1.7) * 0.03), 0.005, 0.005, [ORANGE, IRON, KNOB, CASES[2]][k], { sides: 5 })
  })
  // Its inside lights itself: brighter near the lamp, with everything in it darker than the wall behind.
  const glow = (x, y, z) => new THREE.Color('#c9702c').lerp(new THREE.Color('#ffc873'), Math.max(0, 1 - Math.hypot(x - hx - 0.35, y - y1 + 0.2, (z - D / 2 + deep) * 0.8) / 1.9))
  const sheet = (at, nu, nv) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const p = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => at(a / nu, b / nv)), c = p[0].clone().add(p[2]).multiplyScalar(0.5), hex = glow(c.x, c.y, c.z); room.tri(p[0], p[1], p[2], hex); room.tri(p[0], p[2], p[3], hex) } }
  const zb = D / 2 - deep, zf = D / 2 - T + 0.02
  sheet((u, v) => V(x0 + u * hw, y0 - 0.3 + v * (hh + 0.3), zb), 12, 7)
  for (const x of [x0, x1]) sheet((u, v) => V(x, y0 - 0.3 + v * (hh + 0.3), zb + u * (zf - zb)), 5, 6)
  sheet((u, v) => V(x0 + u * hw, y1, zb + v * (zf - zb)), 12, 4)
  const dim = (size, at, hex, o = {}) => room.box(size, [at[0], at[1], zb + at[2]], hex, { bevel: 0.008, ...o })
  dim([1.1, 0.03, 0.2], [x0 + 0.68, y0 + 0.62, 0.1], '#6b3413')
  for (let k = 0; k < 11; k++) dim([0.06, 0.2 + rand() * 0.07, 0.15], [x0 + 0.22 + k * 0.088, y0 + 0.75, 0.1], ['#7c3a16', '#0f4a48', '#94501f', '#5a2c12'][Math.floor(rand() * 4)], { shade: 0.12 })
  dim([0.74, 0.44, 0.03], [x1 - 0.5, y0 + 0.62, 0.02], '#7a3f18'); for (let k = 0; k < 8; k++) { dim([0.012, 0.04, 0.012], [x1 - 0.77 + (k % 4) * 0.18, y0 + 0.75 - Math.floor(k / 4) * 0.2, 0.05], '#ffd890'); dim([0.035, 0.075, 0.012], [x1 - 0.77 + (k % 4) * 0.18, y0 + 0.7 - Math.floor(k / 4) * 0.2, 0.055], k % 3 ? '#3a1c0c' : '#0f4a48') }
  // A screen, seen from behind, and a chair pushed back from it.
  dim([0.5, 0.31, 0.03], [hx + 0.12, y0 + 0.24, 0.72], '#3b2114', { turn: [-0.14, 0, 0] }); dim([0.05, 0.18, 0.04], [hx + 0.12, y0 + 0.06, 0.7], '#3b2114')
  dim([0.44, 0.5, 0.07], [hx - 0.42, y0 + 0.16, 0.42], '#5c2b12', { bevel: 0.05 })

  yield
  // The awning: stripes of painted sheet, with a scalloped edge.
  const ax0 = x0 - 0.22, wide = hw + 0.44, stripes = 11, each = wide / stripes, from = V(0, 2.5, D / 2 + 0.05), to = V(0, 2.06, D / 2 + 1.18), run = to.clone().sub(from), flat = run.clone().normalize(), lift = V(0, flat.z, -flat.y)
  for (let k = 0; k < stripes; k++) {
    const a = ax0 + k * each, hex = k % 2 ? PALE : CLOTH, bow = (t) => Math.sin(t * Math.PI) * -0.025
    for (let i = 0; i < 5; i++) { const t0 = i / 5, t1 = (i + 1) / 5; m.beam([[t0, 0], [t1, 0], [t1, 0.028], [t0, 0.028]], (t, n, e) => from.clone().addScaledVector(run, t).addScaledVector(lift, n + bow(t)).setX(a + (e ? each - 0.002 : 0.002)), hex, 0.015) }
    const round = [[0.002, 0.012], ...Array.from({ length: 9 }, (_, i) => { const q = Math.PI * (1 - i / 8); return [each / 2 + Math.cos(q) * (each / 2 - 0.002), -0.13 - Math.sin(q) * 0.085] }), [each - 0.002, 0.012]]
    m.beam(round, (u, v, e) => V(a + u, to.y + v, to.z + (e ? 0.024 : 0)), hex, 0.015)
  }
  for (const x of [ax0 + 0.06, hx, ax0 + wide - 0.06]) { rod(m, V(x, 2.0, D / 2 + 0.02), V(x, to.y + 0.0, to.z - 0.06), 0.014, 0.014, IRON); rod(m, V(x, 2.44, D / 2 + 0.03), V(x, to.y - 0.01, to.z - 0.02), 0.012, 0.012, IRON); m.box([0.06, 0.12, 0.03], [x, 2.0, D / 2 + 0.05], IRON, { bevel: 0.008 }) }
  rod(m, V(ax0, to.y - 0.01, to.z - 0.02), V(ax0 + wide, to.y - 0.01, to.z - 0.02), 0.014, 0.014, IRON)
  drape(s, { columns: 26, rows: 12, depth: 0.15, seed: 3131, place: (u, w) => ({ point: from.clone().addScaledVector(run, 0.5 + w * 0.47).addScaledVector(lift, 0.022).setX(ax0 + 0.03 + u * (wide - 0.06)), up: lift.clone(), uv: [u * wide, w * 0.6] }) })
  icy.push(straightEdge(V(ax0, to.y - 0.15, to.z + 0.012), V(ax0 + wide, to.y - 0.15, to.z + 0.012), 9))

  yield
  // ---- The name, on a wide board above the eaves, framed in orange and stayed back to the roof.
  const board = { y: 3.72, w: 5.5, h: 0.96, z: 2.46 }
  for (let k = 0; k < 4; k++) m.box([board.w - rand() * 0.02, board.h / 4 - 0.005, 0.07], [(rand() - 0.5) * 0.01, board.y - board.h / 2 + (k + 0.5) * (board.h / 4), board.z + rand() * 0.004], TEAL, { bevel: 0.01, shade: 0.05 })
  for (const q of [-1, 1]) { m.box([board.w + 0.14, 0.09, 0.13], [0, board.y + q * (board.h / 2 + 0.02), board.z + 0.015], ORANGE, { bevel: 0.022 }); m.box([0.09, board.h + 0.1, 0.12], [q * (board.w / 2 + 0.025), board.y, board.z + 0.015], ORANGE, { bevel: 0.022 }) }
  for (const x of [-2.1, -0.7, 0.7, 2.1]) { m.box([0.09, board.h + 0.62, 0.07], [x, board.y - 0.36, board.z - 0.07], BOARD_DARK, { bevel: 0.016 }); rod(m, V(x, board.y + 0.2, board.z - 0.09), V(x, 3.42, 1.32), 0.018, 0.018, IRON) }
  caps.push({ at: [0, board.y + board.h / 2 + 0.06, board.z + 0.015], size: [board.w + 0.1, 0.16], depth: 0.13, seed: 3140 })
  icy.push(straightEdge(V(-board.w / 2, board.y - board.h / 2 - 0.03, board.z + 0.03), V(board.w / 2, board.y - board.h / 2 - 0.03, board.z + 0.03), 21))
  signs.push(painted('title', 5.36, (5.36 * 340) / 2048, placed(0, board.y, board.z + 0.045)))

  yield
  // ---- The route map, framed under a little roof of its own, with a bench below it.
  const map = { x: -0.62, y: 1.62, w: 0.92, h: 1.267, z: D / 2 + 0.085 }
  m.box([map.w + 0.02, map.h + 0.02, 0.05], [map.x, map.y, map.z - 0.022], BOARD_DARK, { bevel: 0.008 })
  for (const q of [-1, 1]) { m.box([0.07, map.h + 0.14, 0.075], [map.x + q * (map.w / 2 + 0.03), map.y, map.z], ORANGE, { bevel: 0.016 }); m.box([map.w + 0.13, 0.07, 0.07], [map.x, map.y + q * (map.h / 2 + 0.03), map.z], ORANGE, { bevel: 0.016 }) }
  signs.push(painted('map', map.w, map.h, placed(map.x, map.y, map.z + 0.006)))
  const seat = { x: -0.62, z: D / 2 + 0.52, w: 1.36, y: 0.46 }
  for (let k = 0; k < 3; k++) m.box([seat.w - rand() * 0.02, 0.05, 0.135], [seat.x + (rand() - 0.5) * 0.015, seat.y + rand() * 0.004, seat.z - 0.145 + k * 0.145], BOARD, { bevel: 0.014, shade: 0.1 })
  for (const q of [-1, 1]) { for (const z of [-1, 1]) m.beam(chamfered(-0.032, 0.032, -0.032, 0.032, 0.01), (u, v, e) => V(seat.x + q * (seat.w / 2 - 0.16 + (e ? 0.05 : 0)) + u, e ? -0.25 : seat.y - 0.02, seat.z + z * (0.12 + (e ? 0.05 : 0)) + v), TEALS[0]); m.box([0.06, 0.07, 0.36], [seat.x + q * (seat.w / 2 - 0.16), seat.y - 0.055, seat.z], TEALS[0], { bevel: 0.014 }) }
  m.box([seat.w - 0.3, 0.06, 0.05], [seat.x, 0.2, seat.z], TEALS[0], { bevel: 0.012 })
  caps.push({ at: [seat.x - 0.03, seat.y + 0.022, seat.z + 0.03], size: [seat.w * 0.94, 0.4], depth: 0.12, seed: 3141 })

  yield
  // ---- The lantern by the door.
  const [lx, ly, lz] = LAMP, size = 1.05, hook = ly + 0.46 * size + 0.05
  rod(m, V(lx, hook + 0.02, D / 2 - 0.02), V(lx, hook + 0.02, lz + 0.05), 0.02, 0.02, IRON); rod(m, V(lx, hook - 0.24, D / 2), V(lx, hook, lz - 0.1), 0.015, 0.015, IRON)
  m.box([0.1, 0.36, 0.04], [lx, hook - 0.1, D / 2 + 0.055], IRON, { bevel: 0.012 })
  m.at(new THREE.Matrix4().makeScale(size, size, size).setPosition(lx, ly, lz), (q) => lanternBody(q, 0))
  lanternSnow(s, lx, ly, lz, size, 3142)

  yield
  // ---- Luggage: by the counter, in the open boot, and roped to the van's roof.
  const top = (matrix, h, size, seed) => { const p = V(0, h, 0).applyMatrix4(matrix); caps.push({ at: p.toArray(), turn: Math.atan2(-matrix.elements[2], matrix.elements[0]), size, depth: 0.07, seed }) }
  for (const [x, z, turn, dims, hex, seed] of [[2.95, 2.66, 0.3, [0.5, 0.68, 0.25], CASES[0], 3150], [3.0, 3.08, -0.25, [0.42, 0.54, 0.22], CASES[1], 3151], [0.05, 2.42, 0.1, [0.4, 0.5, 0.2], CASES[3], 3152]]) { const at = placed(x, 0, z, turn); suitcase(m, at, dims, hex); top(at, dims[1] + 0.01, [dims[0] * 0.9, dims[2]], seed) }

  const parked = function* (plan, [x, z], turn) { const built = yield* buildVehicle(plan), frame = placed(x, -0.012, z, turn); return { ...built, frame } }
  const taxi = yield* parked(CAR, car, Math.PI / 2), bus = yield* parked(VAN, van, 0.03)
  m.at(taxi.frame, () => {
    const y = taxi.floor + 0.005, z = CAR.rear
    suitcase(m, placed(-0.34, y, z + 0.33, 0.05), [0.52, 0.56, 0.24], CASES[4]); suitcase(m, placed(0.3, y, z + 0.4, -0.12), [0.46, 0.46, 0.22], CASES[1]); suitcase(m, placed(0.24, y, z + 0.17, 1.62, 0, 0), [0.17, 0.3, 0.38], CASES[3])
  })
  yield
  // The van's rack: rails on feet, slats across, a ladder up the back, and everyone's bags.
  m.at(bus.frame, () => {
    const y = VAN.top[1][1] + 0.13, z0 = -2.2, z1 = 0.75, x = 0.66
    for (const q of [-1, 1]) { for (const up of [0, 0.13]) rod(m, V(q * x, y + up, z0), V(q * x, y + up, z1), 0.016, 0.016, IRON, { sides: 7 }); for (let k = 0; k <= 5; k++) { const z = lerp(z0, z1, k / 5); rod(m, V(q * x, y - 0.17, z), V(q * x, y + 0.13, z), 0.013, 0.013, IRON, { sides: 6 }) } }
    for (const z of [z0, z1]) for (const up of [0, 0.13]) rod(m, V(-x, y + up, z), V(x, y + up, z), 0.016, 0.016, IRON, { sides: 7 })
    for (let k = 0; k < 9; k++) m.box([x * 2, 0.022, 0.13], [0, y + 0.018, z0 + 0.17 + k * 0.327], k % 3 ? BOARD : BOARD_DARK, { bevel: 0.007, shade: 0.1 })
    const bags = [[-0.3, -1.75, 0.04, [0.52, 0.5, 0.3], CASES[2]], [0.28, -1.72, -0.08, [0.48, 0.42, 0.34], CASES[0]], [-0.22, -0.95, 1.5, [0.6, 0.36, 0.44], CASES[3]]]
    for (const [bx, bz, turn, dims, hex] of bags) { const at = placed(bx, y + 0.03, bz, turn); suitcase(m, at, dims, hex); top(bus.frame.clone().multiply(at), dims[1] + 0.01, [dims[0] * 0.92, dims[2] * 0.95], 3160 + caps.length) }
    holdall(m, placed(0.34, y + 0.03, -0.92, 1.4), 0.72, 0.17, CLOTH); holdall(m, placed(0.02, y + 0.03, -0.2, 0.1), 0.84, 0.19, CASES[4])
    for (const z of [-1.72, -0.2]) { rope(m, V(-x, y + 0.1, z), V(0.02, y + (z < -1 ? 0.62 : 0.44), z + 0.02), -0.05); rope(m, V(0.02, y + (z < -1 ? 0.62 : 0.44), z + 0.02), V(x, y + 0.1, z), -0.05) }
    const back = VAN.rear - 0.13
    for (const q of [-1, 1]) { rod(m, V(0.5 + q * 0.16, 0.62, back), V(0.5 + q * 0.16, y + 0.1, back + 0.06), 0.014, 0.014, IRON, { sides: 7 }); rod(m, V(0.5 + q * 0.16, y + 0.1, back + 0.06), V(0.5 + q * 0.16, y + 0.1, z0), 0.014, 0.014, IRON, { sides: 7 }); for (const h of [0.8, 1.9]) rod(m, V(0.5 + q * 0.16, h, back), V(0.5 + q * 0.16, h, back + 0.12), 0.012, 0.012, IRON, { sides: 6 }) }
    for (let k = 0; k < 7; k++) rod(m, V(0.34, 0.74 + k * 0.27, back + k * 0.007), V(0.66, 0.74 + k * 0.27, back + k * 0.007), 0.013, 0.013, IRON, { sides: 6 })
  })

  yield
  // ---- Snow on both of them: bonnets, roofs, the foot of each windscreen, and the raised hatch.
  const over = (v, plan, from, to, seed, depth, shape) => {
    const outer = s.frame
    s.frame = v.frame
    drape(s, { columns: Math.round((to - from) * 14), rows: 18, depth, seed, shape, place: (u, w) => { const z = lerp(from, to, u), x = w * Math.min(v.roof(z), v.half(z) - 0.03) * 0.95; return { point: V(x, v.over(z, x) - 0.004, z), up: V(0, 1, 0), uv: [z, x] } } })
    s.frame = outer
  }
  over(taxi, CAR, CAR.rear + 0.06, CAR.screen[0] - 0.02, 3170, 0.17); over(taxi, CAR, CAR.screen[1] - 0.16, CAR.front - 0.1, 3171, 0.14)
  over(bus, VAN, VAN.rear + 0.05, VAN.screen[0] - 0.12, 3172, 0.17); over(bus, VAN, VAN.screen[1] - 0.12, VAN.front - 0.08, 3173, 0.13)
  s.frame = taxi.frame
  drape(s, { columns: 16, rows: 14, depth: 0.11, seed: 3174, place: (u, w) => { const p = taxi.gate.at(u * 0.96, w * 0.92); return { point: p.add(V(0, 0.004, 0)), up: V(0, 1, 0), uv: [p.x, p.z] } } })
  s.frame = new THREE.Matrix4()

  yield
  // ---- The signpost: four arms, each lettered on both sides, on a post packed round with stones.
  const [px, pz] = post
  m.beam(chamfered(-0.085, 0.085, -0.085, 0.085, 0.022), (u, v, e) => V(px + u * (e ? 0.86 : 1) + (e ? 0.02 : 0), e ? 3.02 : -0.7, pz + v * (e ? 0.86 : 1)), WEATHERED, 0.05)
  m.beam(chamfered(-0.1, 0.1, -0.1, 0.1, 0.02), (u, v, e) => V(px + 0.02 + u * (e ? 0.3 : 1), 3.02 + (e ? 0.1 : 0), pz + v * (e ? 0.3 : 1)), ORANGE, 0.03)
  // Turned so that every name can be read from the road.
  const facing = 0.42, arms = [[2.78, 1, 0.2], [2.42, -1, 0.16], [2.06, 1, -0.2], [1.7, -1, -0.14]]
  DESTINATIONS.forEach((name, i) => {
    const [y, way, yaw] = arms[i], long = name.length > 6 ? 1.42 : 1.2, tall = 0.27, at = placed(px + 0.012, y, pz, facing + yaw, (rand() - 0.5) * 0.04)
    m.at(at, () => {
      const shape = [[-0.24, -tall / 2 + 0.012], [-0.228, -tall / 2], [long - 0.16, -tall / 2], [long, -0.012], [long, 0.012], [long - 0.16, tall / 2], [-0.228, tall / 2], [-0.24, tall / 2 - 0.012]]
      m.beam(shape, (u, v, e) => V(u * way, v, 0.09 + (e ? 0.05 : 0)), TEAL, 0.04)
      for (const v of [-1, 1]) m.box([long - 0.02, 0.018, 0.058], [way * (long / 2 - 0.19), v * (tall / 2 - 0.022), 0.115], ORANGE, { bevel: 0.005 })
      for (const v of [-0.07, 0.07]) m.add(new THREE.SphereGeometry(0.016, 8, 6), IRON, { at: [0.045 * way * (v > 0 ? 1 : -1), v, 0.142] })
      caps.push({ frame: at.clone().multiply(new THREE.Matrix4().setPosition(way * (long / 2 - 0.2), tall / 2, 0.115)), at: [0, 0, 0], size: [long - 0.1, 0.075], depth: 0.075, seed: 3180 + i })
    })
    const w = long - 0.22, h = (w * 212) / 1060, face = V(way * (long / 2 - 0.15), 0, 0.143)
    signs.push(painted(name, w, h, at.clone().multiply(new THREE.Matrix4().setPosition(face))), painted(name, w, h, at.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI).setPosition(face.x, 0, 0.087))))
  })
  const shapes = [boulder(7, 1), boulder(21, 1), boulder(35, 1)]
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + rand() * 0.4, r = 0.2 + rand() * 0.08, big = 0.1 + rand() * 0.08; m.add(shapes[k % 3], stone(), { at: [px + Math.cos(a) * r, rand() * 0.03, pz + Math.sin(a) * r], turn: [rand(), rand() * 6, rand()], scale: [big * 1.2, big, big], shade: 0.16 }) }
  peakSnow(s, { at: (u, v) => V(px + Math.cos(u * TAU) * v * 0.6, 0.1 - 0.12 * v, pz + Math.sin(u * TAU) * v * 0.52), depth: 0.08, seed: 3190, around: 18, out: 6 })
  caps.push({ at: [px + 0.02, 3.1, pz], size: [0.17, 0.17], depth: 0.1, seed: 3191 })

  yield
  // ---- Where autumn's leaves come to rest: on both roofs and bonnets, the awning, the bench and the ground about.
  const leaves = [], on = (v, z, x) => leaves.push(V(x, v.over(z, x) + 0.012, z).applyMatrix4(v.frame))
  for (let k = 0; k < 16; k++) on(taxi, k < 7 ? 1.1 + rand() * 0.12 : k < 11 ? 1.2 + rand() * 0.65 : -1.7 + rand() * 1.9, (rand() - 0.5) * 1.1)
  for (let k = 0; k < 9; k++) on(bus, k < 6 ? 2.04 + rand() * 0.1 : 2.1 + rand() * 0.35, (rand() - 0.5) * 1.2)
  for (let k = 0; k < 11; k++) leaves.push(from.clone().addScaledVector(run, 0.1 + rand() * 0.8).addScaledVector(lift, 0.045).setX(ax0 + rand() * wide))
  for (let k = 0; k < 5; k++) leaves.push(V(seat.x + (rand() - 0.5) * 1.2, seat.y + 0.04, seat.z + (rand() - 0.5) * 0.36))

  const lens = [taxi, bus], join = (key) => mergeGeometries(lens.map((v) => v[key].applyMatrix4(v.frame)))
  yield
  const timber = m.geometry()
  yield
  const paint = join('body'), lying = s.geometry()
  yield
  const texture = signSheet(home.project.title, isTouchDevice())
  yield
  return {
    timber, room: room.geometry(), glass: glass.geometry(), snow: [lying, buildCap(caps)], ice: hangIcicles(icy, { seed: 3195, gap: 0.17, longest: 0.4 }),
    sign: { texture, at: [0, 0, 0], geometry: mergeGeometries(signs) },
    lamp: { position: LAMP, size }, leaves,
    paint, lens: join('lens'), tails: join('tails'),
    // Where each headlight is, and which way it shines.
    beams: lens.flatMap((v) => { const plan = v === taxi ? CAR : VAN, { x, y } = plan.lamp; return [-1, 1].map((q) => ({ at: V(q * x, y, v.noseAt(x, y) + 0.04).applyMatrix4(v.frame), way: V(q * 0.05, -0.1, 1).normalize().transformDirection(v.frame) })) }),
    colliders: [
      { box: [W / 2 + 0.05, 1.9, D / 2 + 0.05], at: [0, 1.9, 0] }, { box: [seat.w / 2, 0.25, 0.22], at: [seat.x, 0.25, seat.z] }, { box: [hw / 2, 0.6, 0.24], at: [hx, 0.55, D / 2 + 0.24] }, { box: [0.3, 0.35, 0.38], at: [2.98, 0.35, 2.87] },
      { box: [0.88, 0.82, 2.08], at: [car[0], 0.82, car[1]], turn: Math.PI / 2 }, { box: [0.98, 1.3, 2.72], at: [van[0], 1.3, van[1]], turn: 0.03 }, { box: [0.17, 1.6, 0.17], at: [px, 1.6, pz] },
    ],
  }
}
const { lerp } = THREE.MathUtils
