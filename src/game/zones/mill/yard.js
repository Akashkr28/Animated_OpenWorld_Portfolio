import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { MILL } from '../../world/layout'
import { Cloth } from '../camp/camp'
import { chamfered } from '../cabin/Mesher'
import { bumps, cap, drape, Snow } from '../cabin/snow'
import { IRON, mesher, placed, rod, rope, TAU, V } from '../shapes'
import { BOARDS, ground, OAK, OAK_DARK, SURFACES } from './millShape'

// What stands round the mill: flour sacks, a handcart and a low fence. Same frame as the tower.
const FLOUR = ['#dccfb0', '#d3c39f', '#e2d7bd'], STRIPE = '#4f6f86', WHITE = '#efe9dc'
const { cart, sacks } = MILL

// A full sack, `tall` high, tied at the neck. It bulges where it rests and sinks into itself.
function sack(cloth, m, s, matrix, { seed, wide = 0.27, tall = 0.68, snowy = true }) {
  const n = bumps(seed), rand = mulberry32(seed), profile = [[0, 0], [0.75, 0.005], [0.97, 0.05], [1.04, 0.2], [1.0, 0.42], [0.93, 0.6], [0.78, 0.74], [0.5, 0.835], [0.2, 0.875], [0.17, 0.9], [0.27, 0.95], [0.33, 1.0], [0.24, 0.985], [0.1, 0.93]]
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y))), squash = 0.8 + rand() * 0.1, lean = (rand() - 0.5) * 0.12
  const place = (u, v) => {
    const p = curve.getPoint(v), a = (u % 1) * TAU, c = Math.cos(a), z = Math.sin(a), pleat = Math.max(0, p.y - 0.62) * Math.sin(a * 11 + seed) * 0.09
    const r = p.x * wide * (1 + (n(c * 1.6 + 5, z * 1.6 + p.y * 4) - 0.5) * 0.24) + pleat * wide * 1.6
    return V(c * r + lean * p.y * tall, p.y * tall + (n(c * 2 + 9, z * 2 + 3) - 0.5) * 0.03 * (p.y > 0.1 ? 1 : 0), z * r * squash).applyMatrix4(matrix)
  }
  cloth.sheet(22, 20, place, { color: FLOUR[seed % 3], thick: 0.01, size: [wide * TAU, tall * 1.5], seams: 0, away: V(0, tall * 0.4, 0).applyMatrix4(matrix) })
  // A printed band round its middle.
  if (seed % 2) cloth.sheet(22, 1, (u, v) => { const q = place(u, 0.33 + v * 0.035), o = V(0, tall * 0.4, 0).applyMatrix4(matrix); return q.add(q.clone().sub(o).setY(0).normalize().multiplyScalar(0.007)) }, { color: STRIPE, thick: 0.004, size: [wide * TAU, 0.5], seams: 0, away: V(0, tall * 0.4, 0).applyMatrix4(matrix) })
  m.at(matrix, () => {
    for (let k = 0; k < 9; k++) { const at = (i) => V(Math.cos((i / 9) * TAU) * 0.2 * wide + lean * 0.88 * tall, 0.885 * tall, Math.sin((i / 9) * TAU) * 0.2 * wide * squash); rod(m, at(k), at(k + 1.05), 0.012, 0.012, '#c9b184', { sides: 5 }) }
    rope(m, V(0.05 + lean * tall * 0.88, 0.885 * tall, 0.02), V(0.13 + lean * tall * 0.88, 0.76 * tall, 0.05), -0.02, { r: 0.007, parts: 3 })
  })
  if (!snowy) return
  s.frame = matrix
  shoulders(s, { r: wide * 0.92, y: tall, lean: lean * tall, squash, seed })
  s.frame = new THREE.Matrix4()
}
// Snow settles round the neck, which still pokes out.
function shoulders(s, { r, y, lean, squash, seed }) {
  const n = bumps(seed + 60)
  s.floor = 0.02
  s.grid(18, 5, (u, v) => {
    const a = (u % 1) * TAU, edge = 0.7 + n(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + 4) * 0.42, w = Math.sqrt(v), p = V(Math.cos(a) * w * r * edge + lean * 0.85, y * (0.84 - 0.17 * w ** 2.4 * edge), Math.sin(a) * w * r * edge * squash)
    return [p.clone().add(V(0, 0.075 * (0.6 + n(p.x * 9 + 9, p.z * 9 + 3) * 0.7) * Math.sqrt(Math.max(0, 1 - w ** 5)), 0)), p.clone().add(V(0, -0.02, 0)), [p.x, p.z]]
  })
}

const WHEEL = 0.5, AXLE = 0.5
// A two-wheeled handcart, tipped forward on to its shafts. x runs toward the handles.
const CART = placed(cart.x, 0, cart.z, cart.turn), BED = placed(0, AXLE + 0.12, 0, 0, -0.17)
function handcart(m, s, rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)], level = ground(cart.x, cart.z)
  const frame = CART.clone().multiply(new THREE.Matrix4().makeTranslation(0, level, 0))
  m.at(frame, () => {
    rod(m, V(0, AXLE, -0.74), V(0, AXLE, 0.74), 0.034, 0.034, IRON, { sides: 8 })
    for (const side of [-1, 1]) m.at(placed(0, AXLE - 0.015, side * 0.64, 0, side * 0.35), () => {
      const at = (a, r, z) => V(Math.cos(a) * r, Math.sin(a) * r, z), felloes = 20
      for (let k = 0; k < felloes; k++) {
        const a0 = (k / felloes) * TAU, a1 = ((k + 1.0) / felloes) * TAU
        m.beam(chamfered(WHEEL - 0.085, WHEEL - 0.01, -0.035, 0.035, 0.012), (r, z, e) => at(e ? a1 : a0, r, z), Math.floor(k / 4) % 2 ? OAK : OAK_DARK, 0.04)
        m.beam(chamfered(WHEEL - 0.012, WHEEL + 0.006, -0.032, 0.032, 0.004), (r, z, e) => at(e ? a1 : a0, r, z), IRON, 0.03)
      }
      for (let k = 0; k < 10; k++) rod(m, at((k / 10) * TAU, 0.06, 0), at((k / 10) * TAU, WHEEL - 0.07, 0), 0.026, 0.019, pick(BOARDS), { sides: 7 })
      m.add(new THREE.LatheGeometry([[0, -0.13], [0.055, -0.13], [0.07, -0.09], [0.095, -0.05], [0.095, 0.05], [0.07, 0.09], [0.055, 0.13], [0, 0.13]].map(([r, y]) => new THREE.Vector2(r, y)), 16), OAK_DARK, { turn: [Math.PI / 2, 0, 0] })
      for (const z of [-0.085, 0.085]) rod(m, V(0, 0, z - 0.012), V(0, 0, z + 0.012), 0.077, 0.077, IRON, { sides: 14 })
    })
    m.at(BED, () => {
      // Bed boards on two long shafts, which carry on into the handles.
      for (const z of [-0.36, 0.36]) {
        m.beam(chamfered(-0.04, 0.04, -0.05, 0.05, 0.016), (u, v, e) => V(e ? 0.92 : -0.86, -0.05 + v, z + u), OAK, 0.08)
        rod(m, V(0.88, -0.05, z), V(1.78, -0.02, z * 0.92), 0.04, 0.026, OAK, { sides: 9 })
      }
      for (const x of [-0.62, 0.05, 0.72]) m.box([0.08, 0.07, 0.86], [x, -0.02, 0], OAK_DARK, { bevel: 0.014 })
      for (let k = 0; k < 6; k++) m.box([1.62 + rand() * 0.05, 0.04, 0.143], [0, 0.035, -0.375 + k * 0.15], pick(BOARDS), { bevel: 0.01, wobble: 0.005, shade: 0.13 })
      for (const z of [-1, 1]) {
        for (const x of [-0.68, 0, 0.68]) m.box([0.055, 0.42, 0.045], [x, 0.21, z * 0.475], OAK_DARK, { bevel: 0.012, turn: [z * 0.12, 0, 0] })
        for (const y of [0.15, 0.32]) m.box([1.6, 0.13, 0.03], [0, y, z * (0.43 + y * 0.12)], pick(BOARDS), { bevel: 0.01, wobble: 0.005, turn: [z * 0.12, 0, 0], shade: 0.12 })
      }
      for (const y of [0.15, 0.32]) m.box([0.03, 0.13, 0.9], [-0.8, y, 0], pick(BOARDS), { bevel: 0.01, wobble: 0.005, shade: 0.12 })
    })
  })
  return frame
}

const POST = '#8d7760', RAIL = '#a28a6f'
const RUNS = [[-0.62, -0.2], [0.72, 1.12, 1.52, 1.92, 2.32, 2.72, 3.1]]
function fence(m, s, rand) {
  const spans = []
  for (const run of RUNS) {
    const posts = run.map((a, i) => {
      const r = MILL.fence + (rand() - 0.5) * 0.25, x = Math.sin(a) * r, z = Math.cos(a) * r, y = ground(x, z), tall = 0.8 + rand() * 0.1, tilt = [(rand() - 0.5) * 0.12, rand() * 3, (rand() - 0.5) * 0.12]
      m.at(placed(x, y, z, tilt[1], tilt[0], tilt[2]), () => {
        m.beam(chamfered(-0.065, 0.065, -0.06, 0.06, 0.022), (u, v, e) => V(u * (e ? 0.9 : 1), e ? tall : -0.45, v * (e ? 0.9 : 1)), POST, 0.1)
        m.beam(chamfered(-0.058, 0.058, -0.054, 0.054, 0.02), (u, v, e) => V(u * (e ? 0.3 : 1), tall + (e ? 0.05 : 0), v * (e ? 0.3 : 1)), POST, 0.06)
      })
      s.frame = placed(x, y, z, tilt[1], tilt[0], tilt[2])
      cap(s, { at: [0, tall + 0.02, 0], size: [0.19, 0.18], depth: 0.1, seed: 500 + i + run.length * 10 })
      s.frame = new THREE.Matrix4()
      return { x, y, z }
    })
    posts.slice(1).forEach((b, i) => {
      const a = posts[i], long = Math.hypot(b.x - a.x, b.z - a.z), turn = -Math.atan2(b.z - a.z, b.x - a.x)
      ;[0.32, 0.64].forEach((h, r) => {
        const slip = i === 3 && r ? -0.3 : (rand() - 0.5) * 0.05, frame = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, turn, Math.atan2(b.y - a.y + slip, long), 'YXZ')).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + h + slip / 2, (a.z + b.z) / 2)
        m.at(frame, () => m.box([long + 0.26, 0.1 + rand() * 0.025, 0.055], [0, 0, (r ? 1 : -1) * 0.04], RAIL, { bevel: 0.018, wobble: 0.016, turn: [(rand() - 0.5) * 0.25, 0, 0] }))
        s.frame = frame
        cap(s, { at: [0, 0.055, (r ? 1 : -1) * 0.04], size: [long * (0.72 + rand() * 0.22), 0.11], depth: 0.085, seed: 520 + i * 2 + r + run.length * 10 })
        s.frame = new THREE.Matrix4()
      })
      spans.push({ at: [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.45, (a.z + b.z) / 2], turn, half: long / 2 + 0.1 })
    })
  }
  return spans
}

export function buildYard() {
  const m = mesher(501, [...SURFACES, [POST, [0, 0]], [RAIL, [0, 0]]]), cloth = new Cloth(), s = new Snow(), rand = mulberry32(501)
  const frame = handcart(m, s, rand), bed = frame.clone().multiply(BED)
  sack(cloth, m, s, bed.clone().multiply(placed(-0.5, 0.055, -0.1, 0.4)), { seed: 51 })
  sack(cloth, m, s, bed.clone().multiply(placed(0.02, 0.055, 0.12, 2)), { seed: 52, wide: 0.25, tall: 0.62 })
  sack(cloth, m, s, bed.clone().multiply(placed(0.62, 0.27, -0.12, 0.6, Math.PI / 2 - 0.12)), { seed: 53, wide: 0.24, tall: 0.66, snowy: false })
  // A low pallet by the steps keeps the rest off the damp ground.
  const y = ground(sacks.x, sacks.z), turn = Math.atan2(sacks.x, sacks.z)
  const pallet = placed(sacks.x, y, sacks.z, turn)
  m.at(pallet, () => {
    for (const x of [-0.42, 0.42]) m.box([0.11, 0.34, 0.72], [x, -0.05, 0], OAK_DARK, { bevel: 0.02 })
    for (let k = 0; k < 5; k++) m.box([1.12 + rand() * 0.05, 0.04, 0.135], [(rand() - 0.5) * 0.03, 0.14, -0.3 + k * 0.15], BOARDS[k % 3], { bevel: 0.01, wobble: 0.006, shade: 0.12 })
  })
  const by = (x, z, t, h = 0.16, roll = 0) => pallet.clone().multiply(placed(x, h, z, t, 0, roll))
  sack(cloth, m, s, by(-0.3, -0.05, 0.2), { seed: 54, wide: 0.28, tall: 0.7 })
  sack(cloth, m, s, by(0.29, -0.09, 1.4), { seed: 55, wide: 0.27, tall: 0.64 })
  sack(cloth, m, s, by(0.03, 0.34, 2.3, 0.0), { seed: 57, wide: 0.25, tall: 0.6 })
  // Snow in the bed of the cart and on its sides.
  s.frame = bed
  cap(s, { at: [0.3, 0.055, 0.22], size: [0.85, 0.36], depth: 0.09, seed: 540 })
  cap(s, { at: [-0.1, 0.055, -0.3], size: [1.2, 0.2], depth: 0.07, seed: 541 })
  for (const z of [-1, 1]) cap(s, { at: [0.05 * z, 0.385, z * 0.47], size: [1.35, 0.07], depth: 0.06, seed: 542 + z })
  s.frame = new THREE.Matrix4()
  drape(s, { columns: 14, rows: 6, depth: 0.08, seed: 545, place: (u, w) => ({ point: V(-0.45 + u * 0.8, 0.16, 0.05 + w * 0.3).applyMatrix4(pallet), up: V(0, 1, 0), uv: [u, w * 0.3] }), shape: () => 0.6 })
  // A dusting of flour where one has leaked.
  for (let k = 0; k < 7; k++) m.at(pallet, () => m.add(new THREE.SphereGeometry(1, 8, 5), WHITE, { at: [0.36 + rand() * 0.28, 0.165, 0.22 + rand() * 0.12], scale: [0.03 + rand() * 0.035, 0.007, 0.03 + rand() * 0.03] }))
  const spans = fence(m, s, rand)
  return { parts: { solid: m.geometry(), canvas: cloth.geometry(), snow: s.geometry() }, spans }
}
