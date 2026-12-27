import * as THREE from 'three'
import { HANG, POST } from '../../world/lamps'
import { mulberry32 } from '../../world/heightfield'
import { WOOD } from '../../world/textures'
import { lanternBody } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { bumps, cap, Snow } from '../cabin/snow'
import { IRON, KNOB, mesher, placed, rod, STONES, TAU, V } from '../shapes'
import { boulder } from '../Yard'

export const WEATHERED = '#75624f'
const SURFACES = [[WEATHERED, [WOOD, 0]]]
const scaled = (x, y, z, s) => new THREE.Matrix4().makeScale(s, s, s).setPosition(x, y, z)

// Snow over anything with a peak in the middle. `at(u, v)` gives a point on it, with u running once
// round and v from the peak out to the eave.
export function peakSnow(s, { at, depth, seed, around = 22, out = 6 }) {
  const n = bumps(seed)
  s.floor = 0.02
  s.grid(around, out, (u, v) => {
    const a = (u % 1) * TAU, edge = 1 - (0.02 + n(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + 4) * 0.16), w = Math.sqrt(v), p = at(u, w * edge)
    const lump = 0.6 + n(p.x * 5 + 9, p.z * 5 + 3) * 0.75
    return [p.clone().add(V(0, depth * lump * Math.sqrt(Math.max(0, 1 - w ** 5)), 0)), p.clone().add(V(0, -0.02, 0)), [p.x, p.z]]
  })
}
// The snow on a lantern's own little roof.
export const lanternSnow = (s, x, y, z, size, seed) => peakSnow(s, {
  at: (u, v) => { const r = v * 0.19; return V(x + Math.cos(u * TAU) * r * size, y + (0.355 - 0.15 * Math.min(1, r / 0.16) ** 0.8) * size, z + Math.sin(u * TAU) * r * size) },
  depth: 0.075 * size, seed, around: 14, out: 4,
})

// A post with an iron arm along +x. The floor it stands on is at 0, and it carries on underneath.
export function buildLampPost() {
  const m = mesher(83, SURFACES), s = new Snow(), { tall, arm, hook, size } = POST
  const half = 0.078
  m.beam(chamfered(-half, half, -half, half, 0.02), (u, v, e) => V((u + (e ? 0.012 : 0)) * (e ? 0.86 : 1), e ? tall : -0.65, v * (e ? 0.86 : 1)), WEATHERED, 0.05)
  // Its top is cut to a low point, to shed water.
  m.beam(chamfered(-half * 0.86, half * 0.86, -half * 0.86, half * 0.86, 0.02), (u, v, e) => V(u * (e ? 0.25 : 1) + 0.01, tall + (e ? 0.055 : 0), v * (e ? 0.25 : 1)), WEATHERED, 0.05)
  // Two iron bands hold the arm, each with a bolt head.
  for (const y of [hook + 0.02, hook - 0.44]) {
    for (const [w, d, x, z] of [[0.17, 0.014, 0, 0.076], [0.17, 0.014, 0, -0.076], [0.014, 0.166, 0.08, 0], [0.014, 0.166, -0.068, 0]]) m.box([w, 0.05, d], [x + 0.008, y, z], IRON, { bevel: 0.005 })
    m.add(new THREE.IcosahedronGeometry(0.016, 0), IRON, { at: [0.095, y, 0.035] })
  }
  m.box([arm + 0.05, 0.032, 0.022], [arm / 2 + 0.08, hook + 0.02, 0], IRON, { bevel: 0.007 })
  // A curved brace under the arm, and a curl where it ends.
  const curve = (t) => V(0.09 + (arm - 0.11) * (1 - Math.cos(t * Math.PI / 2)), hook - 0.44 + 0.44 * Math.sin(t * Math.PI / 2), 0)
  for (let k = 0; k < 7; k++) rod(m, curve(k / 7), curve((k + 1.06) / 7), 0.0115, 0.0115, IRON, { sides: 6 })
  const curl = (t) => { const r = 0.05 * (1 - t * 0.72), a = -Math.PI / 2 + t * TAU * 1.15; return V(arm + 0.115 + Math.cos(a) * r, hook + 0.055 + Math.sin(a) * r, 0) }
  for (let k = 0; k < 10; k++) rod(m, curl(k / 10), curl((k + 1.08) / 10), 0.0105, 0.0095, IRON, { sides: 5 })
  m.add(new THREE.TorusGeometry(0.03, 0.008, 5, 10), IRON, { at: [arm, hook - 0.02, 0], turn: [0, Math.PI / 2, 0] })
  const y = hook - HANG * size - 0.05
  m.at(scaled(arm, y, 0, size), (q) => lanternBody(q, 0))
  cap(s, { at: [0.01, tall + 0.03, 0], size: [0.21, 0.21], depth: 0.11, seed: 801 })
  cap(s, { at: [arm / 2 + 0.07, hook + 0.03, 0], size: [arm - 0.12, 0.05], depth: 0.04, seed: 802 })
  lanternSnow(s, arm, y, 0, size, 803)
  return { solid: m.geometry(), snow: s.geometry() }
}
// What's left of it from far away.
export function buildFarPost() {
  const m = mesher(84, SURFACES), { tall, arm, hook, size } = POST, y = hook - HANG * size - 0.05
  rod(m, V(0, -0.4, 0), V(0, tall + 0.03, 0), 0.085, 0.07, WEATHERED, { sides: 4 })
  rod(m, V(0, hook, 0), V(arm + 0.08, hook, 0), 0.016, 0.016, IRON, { sides: 3 })
  m.add(new THREE.CylinderGeometry(0.02 * size, 0.18 * size, 0.18 * size, 6), IRON, { at: [arm, y + 0.27 * size, 0] })
  m.add(new THREE.CylinderGeometry(0.15 * size, 0.1 * size, 0.05 * size, 6), IRON, { at: [arm, y - 0.18 * size, 0] })
  return m.geometry()
}
// Packing stones wedged round a post in the ground, with snow blown up against them.
export function buildLampFoot() {
  const m = mesher(85), s = new Snow(), rand = mulberry32(85), shapes = [boulder(7, 1), boulder(21, 1), boulder(35, 1)]
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * TAU + rand() * 0.4, r = 0.17 + rand() * 0.07, size = 0.09 + rand() * 0.07
    m.add(shapes[k % 3], STONES[Math.floor(rand() * 4)], { at: [Math.cos(a) * r, 0.005 + rand() * 0.03, Math.sin(a) * r], turn: [rand(), rand() * 6, rand()], scale: [size * 1.2, size, size], shade: 0.16 })
  }
  peakSnow(s, { at: (u, v) => V(Math.cos(u * TAU) * v * 0.55, 0.1 - 0.12 * v, Math.sin(u * TAU) * v * 0.47), depth: 0.075, seed: 811, around: 18, out: 6 })
  return { solid: m.geometry(), snow: s.geometry() }
}
// Lamps on a bridge stand on the ground or seabed far below, bolted to the deck as they pass it.
export function buildPiles(posts) {
  const m = mesher(86, SURFACES)
  for (const { x, z, floor, foot, dir } of posts) m.at(placed(x, 0, z, Math.atan2(-dir[1], dir[0])), () => {
    m.beam(chamfered(-0.08, 0.08, -0.08, 0.08, 0.02), (u, v, e) => V(u, e ? floor - 0.6 : foot - 0.4, v), WEATHERED, 0.05)
    for (const y of [floor - 0.09, floor - 0.27]) {
      m.box([0.3, 0.055, 0.02], [0.07, y, 0.09], IRON, { bevel: 0.005 })
      m.box([0.3, 0.055, 0.02], [0.07, y, -0.09], IRON, { bevel: 0.005 })
      m.box([0.022, 0.055, 0.2], [-0.09, y, 0], IRON, { bevel: 0.005 })
      for (const s of [-1, 1]) m.add(new THREE.IcosahedronGeometry(0.018, 0), KNOB, { at: [0.15, y, s * 0.104] })
    }
  })
  return m.geometry()
}
