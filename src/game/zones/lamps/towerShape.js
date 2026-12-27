import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { ISLE_LAMP } from '../../world/lamps'
import { SHAKE, WOOD } from '../../world/textures'
import { lanternBody } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { cap, hangIcicles, Snow, straightEdge } from '../cabin/snow'
import { IRON, KNOB, mesher, rod, STONES, TAU, V } from '../shapes'
import { boulder } from '../Yard'
import { peakSnow, WEATHERED } from './lampShape'

// The lantern tower on the islet: stone below, timber above, and a glazed room under a shingled roof.
const DARK = '#5d4a3b', PLANKS = ['#8d735a', '#7c654f', '#a08468'], SHAKES = ['#7d5a46', '#8a6450', '#6e4f3f', '#96705a']
const SURFACES = [[WEATHERED, [WOOD, 0]], [DARK, [WOOD, 0]], ...PLANKS.map((c) => [c, [WOOD, 0]]), ...SHAKES.map((c) => [c, [SHAKE, 0]])]
export const LAMP_AT = 3.86, ROOM = { half: 0.62, floor: 3.2, top: 4.5 }
const BASE = { low: 1.18, high: 1.0, top: 1.12 }, EAVE = { half: 1.02, y: 4.46 }, PEAK = 5.62
const quarter = (k) => new THREE.Matrix4().makeRotationY((k * Math.PI) / 2)

export function buildLanternTower() {
  const m = mesher(91, SURFACES), s = new Snow(), rand = mulberry32(91)
  const pick = (list) => list[Math.floor(rand() * list.length)]

  // Rough courses of stone round a dark core, leaning in a little as they rise.
  m.box([BASE.high * 1.86, 1.6, BASE.high * 1.86], [0, 0.26, 0], '#6f6888', { bevel: 0.02 })
  const courses = 5, low = -0.42
  for (let c = 0; c < courses; c++) {
    const y0 = low + ((BASE.top - low) * c) / courses, y1 = low + ((BASE.top - low) * (c + 1)) / courses, half = BASE.low + (BASE.high - BASE.low) * ((c + 0.5) / courses)
    for (let k = 0; k < 4; k++) m.at(quarter(k), () => {
      // Corners overlap this way and that, course by course.
      let x = -half + (c % 2 ? 0 : 0.26)
      const end = half - (c % 2 ? 0.26 : 0)
      while (x < end - 0.05) {
        let wide = 0.3 + rand() * 0.32
        if (end - x - wide < 0.22) wide = end - x
        m.box([wide - 0.022, y1 - y0 - 0.018, 0.27], [x + wide / 2, (y0 + y1) / 2, half - 0.12 + rand() * 0.025], pick(STONES), { bevel: 0.032, wobble: 0.02, shade: 0.14 })
        x += wide
      }
    })
  }
  for (let k = 0; k < 4; k++) m.at(quarter(k), () => {
    for (const x of [-0.55, 0.02, 0.56]) m.box([0.55, 0.12, 0.42], [x + (rand() - 0.5) * 0.03, BASE.top + 0.05, BASE.high - 0.14], pick(STONES), { bevel: 0.03, wobble: 0.018, shade: 0.1 })
  })
  // A few stones have settled round its foot.
  const lumps = [boulder(7, 2), boulder(21, 2)]
  for (let k = 0; k < 9; k++) {
    const a = 0.5 + (k / 9) * TAU + rand() * 0.3, r = 1.42 + rand() * 0.26, size = 0.13 + rand() * 0.14
    m.add(lumps[k % 2], pick(STONES), { at: [Math.cos(a) * r, size * 0.1, Math.sin(a) * r], turn: [rand(), rand() * 6, rand()], scale: [size * 1.2, size, size], shade: 0.16 })
  }

  // Four leaning posts, tied by rails and crossed braces, all pegged.
  const lean = (y) => 0.8 - ((y - BASE.top) / (ROOM.floor - BASE.top)) * 0.16
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.beam(chamfered(-0.085, 0.085, -0.085, 0.085, 0.02), (u, v, e) => { const y = e ? ROOM.floor : BASE.top + 0.02, r = lean(y); return V(sx * r + u, y, sz * r + v) }, WEATHERED, 0.1)
  for (let k = 0; k < 4; k++) m.at(quarter(k), () => {
    for (const y of [BASE.top + 0.18, 2.16, ROOM.floor - 0.12]) m.beam(chamfered(-0.06, 0.06, -0.04, 0.04, 0.012), (v, w, e) => V((e ? 1 : -1) * (lean(y) + 0.1), y + v, lean(y) + 0.03 + w), DARK, 0.1)
    const cross = (x0, y0, x1, y1, out) => {
      const a = V(x0, y0, lean(y0) + out), b = V(x1, y1, lean(y1) + out), q = b.clone().sub(a).normalize().cross(V(0, 0, 1)).normalize()
      m.beam(chamfered(-0.05, 0.05, -0.02, 0.02, 0.008), (u, v, e) => (e ? b : a).clone().addScaledVector(q, u).add(V(0, 0, v)), WEATHERED, 0.14)
      for (const p of [a, b]) rod(m, p.clone().add(V(0, 0, -0.03)), p.clone().add(V(0, 0, 0.034)), 0.014, 0.014, IRON, { sides: 6 })
    }
    const w0 = lean(1.4) - 0.02, w1 = lean(2.1) - 0.02
    cross(-w0, 1.36, w1, 2.1, 0.075)
    cross(w0, 1.36, -w1, 2.1, 0.03)
    cross(-w1, 2.24, -0.02, 3.02, 0.05)
    cross(w1, 2.24, 0.02, 3.02, 0.05)
  })
  // A plank floor on joists, its ends uneven.
  for (const x of [-0.6, 0, 0.6]) m.box([0.09, 0.13, 1.92], [x, ROOM.floor - 0.03, 0], DARK, { bevel: 0.014 })
  for (let k = 0; k < 9; k++) m.box([2.0 + rand() * 0.08, 0.05, 0.2], [(rand() - 0.5) * 0.03, ROOM.floor + 0.06, -0.88 + k * 0.22], pick(PLANKS), { bevel: 0.01, wobble: 0.006, shade: 0.12 })

  // The lantern room: corner posts, a sill and head, and bars dividing every window.
  const { half, floor, top } = ROOM, f0 = floor + 0.085
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box([0.11, top - f0, 0.11], [sx * half, (top + f0) / 2, sz * half], WEATHERED, { bevel: 0.016 })
  for (let k = 0; k < 4; k++) m.at(quarter(k), () => {
    m.box([half * 2 - 0.1, 0.13, 0.09], [0, f0 + 0.065, half], DARK, { bevel: 0.014 })
    m.box([half * 2 + 0.16, 0.13, 0.12], [0, top - 0.04, half], DARK, { bevel: 0.016 })
    m.box([0.04, top - f0 - 0.2, 0.045], [0, (top + f0) / 2, half], WEATHERED, { bevel: 0.008 })
    m.box([half * 2 - 0.1, 0.036, 0.04], [0, f0 + 0.74, half], WEATHERED, { bevel: 0.008 })
  })
  rod(m, V(0, LAMP_AT + 0.42 * ISLE_LAMP.size, 0), V(0, PEAK - 0.2, 0), 0.012, 0.012, IRON, { sides: 6 })
  m.at(new THREE.Matrix4().makeScale(ISLE_LAMP.size, ISLE_LAMP.size, ISLE_LAMP.size).setPosition(0, LAMP_AT, 0), (q) => lanternBody(q, 0))

  // The roof: four slopes of split shakes over boards, with the hips capped.
  const slope = Math.hypot(EAVE.half, PEAK - EAVE.y), out = EAVE.half / slope, down = (PEAK - EAVE.y) / slope
  const on = (x, d, n) => V(x, PEAK - d * down + n * out, d * out + n * down)
  for (let k = 0; k < 4; k++) m.at(quarter(k), () => {
    const wide = (d) => d * out
    m.beam([[0.02, 0], [slope, 0], [slope, 0.05], [0.02, 0.05]], (d, n, e) => on((e ? 1 : -1) * wide(d), d, n), DARK, 0.05)
    const row = 0.21, rows = Math.ceil(slope / row)
    for (let r = 0; r < rows; r++) {
      const end = slope + 0.07 - r * row, start = Math.max(0.03, end - row * 1.45), reach = wide(end) + 0.02
      for (let x = -reach - rand() * 0.1; x < reach;) {
        const w = 0.13 + rand() * 0.13, xa = Math.max(-reach, x), xb = Math.min(reach, x + w - 0.008), tip = end + (rand() - 0.5) * 0.045, lift = 0.056 + rand() * 0.01
        x += w
        if (xb - xa < 0.04) continue
        const keep = (px, d) => THREE.MathUtils.clamp(px, -wide(d) - 0.015, wide(d) + 0.015)
        m.beam([[start, lift], [start, lift + 0.012], [tip - 0.02, lift + 0.052], [tip, lift + 0.038], [tip, lift + 0.014]], (d, n, e) => on(keep(e ? xb : xa, d), d, n), pick(SHAKES), 0.16, true)
      }
    }
    for (const x of [-0.72, -0.25, 0.25, 0.72]) m.beam(chamfered(-0.035, 0.035, -0.09, 0, 0.01), (u, n, e) => on(x + u, e ? slope + 0.01 : slope - 0.38, n), WEATHERED)
    // One board folded over each hip.
    for (let i = 0; i < 6; i++) {
      const d0 = (i / 6) * slope, d1 = ((i + 1.12) / 6) * (slope + 0.03)
      m.beam([[-0.055, 0.105], [0.045, 0.085], [0.045, 0.112], [-0.055, 0.135]], (u, n, e) => { const d = e ? d1 : d0; return on(wide(d) + u, d, n) }, pick(SHAKES), 0.1)
      m.beam([[-0.045, 0.085], [0.055, 0.105], [0.055, 0.135], [-0.045, 0.112]], (u, n, e) => { const d = e ? d1 : d0; return on(-wide(d) + u, d, n) }, pick(SHAKES), 0.1)
    }
  })
  m.add(new THREE.CylinderGeometry(0.045, 0.12, 0.16, 8), IRON, { at: [0, PEAK + 0.13, 0] })
  rod(m, V(0, PEAK + 0.15, 0), V(0, PEAK + 0.52, 0), 0.016, 0.01, IRON, { sides: 6 })
  m.add(new THREE.IcosahedronGeometry(0.052, 1), KNOB, { at: [0, PEAK + 0.33, 0] })

  // A ladder up to the lamp, for whoever tends it.
  const rail = (t, z) => V(1.72 - t * 0.72, -0.25 + t * 3.75, z)
  for (const z of [-0.2, 0.2]) rod(m, rail(0, z), rail(1, z), 0.034, 0.028, WEATHERED)
  for (let k = 0; k < 11; k++) { const t = 0.1 + k * 0.078; rod(m, rail(t, -0.25), rail(t, 0.25), 0.019, 0.019, PLANKS[k % 3], { sides: 6 }) }

  // Snow on the roof, on the ledge of the base, and blown on to the floor boards.
  peakSnow(s, {
    at: (u, v) => { const a = u * TAU + Math.PI / 4, c = Math.cos(a), z = Math.sin(a), r = Math.min(1.24, 1 / Math.max(Math.abs(c), Math.abs(z))) * v * (EAVE.half - 0.02); return V(c * r, PEAK + 0.11 - Math.max(Math.abs(c), Math.abs(z)) * r * (down / out), z * r) },
    depth: 0.17, seed: 921, around: 48, out: 11,
  })
  const icy = []
  for (let k = 0; k < 4; k++) {
    s.frame = quarter(k)
    cap(s, { at: [(k % 2 ? 0.1 : -0.12), BASE.top + 0.1, BASE.high - 0.02], size: [1.5, 0.27], depth: 0.1, seed: 930 + k })
    cap(s, { at: [(k % 2 ? -0.3 : 0.25), floor + 0.08, 0.86], size: [0.95 + rand() * 0.4, 0.22], depth: 0.08, seed: 940 + k })
    const e = EAVE.half + 0.03, turn = quarter(k)
    icy.push(straightEdge(V(-e + 0.1, EAVE.y - 0.03, e).applyMatrix4(turn), V(e - 0.1, EAVE.y - 0.03, e).applyMatrix4(turn), k * 5))
    icy.push(straightEdge(V(-0.9, floor + 0.03, 1.0).applyMatrix4(turn), V(0.9, floor + 0.03, 1.0).applyMatrix4(turn), k * 5 + 2))
  }
  s.frame = new THREE.Matrix4()
  return { solid: m.geometry(), snow: s.geometry(), ice: hangIcicles(icy, { seed: 95, gap: 0.13, longest: 0.3 }) }
}
