import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { SHAKE, WOOD } from '../../world/textures'
import { cap, Snow } from '../cabin/snow'
import { IRON, mesher, ROPE, rod, V } from '../shapes'

// A clinker-built rowing boat: overlapping painted planks on ribs, three seats, floorboards, oars and
// a coil of rope. x runs from stern to bow, and 0 is the waterline.
export const HULL = { half: 2.05, beam: 0.72 }
export const RING = V(1.99, 0.42, 0), CLEAT = V(-1.9, 0.33, 0.3) // where the two mooring ropes are made fast
const CORAL = '#c65a42', CREAM = '#e4d6bb', BELOW = '#3f5058', INSIDE = '#9b7a58', FRAME = '#7d5f45', OAR = '#b8936a', BLADE = '#dccfb4'
const SURFACES = [[CORAL, [WOOD, 1]], [CREAM, [WOOD, 1]], [BELOW, [WOOD, 1]], [BLADE, [WOOD, 1]], [INSIDE, [WOOD, 0]], [FRAME, [WOOD, 0]], [OAR, [WOOD, 0]], ['#b7a27c', [SHAKE, 0]]]

const long = (t) => -HULL.half + 0.05 + t * (HULL.half * 2 - 0.09)
const wide = (t) => HULL.beam * (t < 0.42 ? 0.7 + 0.3 * Math.sin((t / 0.42) * (Math.PI / 2)) : Math.max(0.035, Math.max(0, Math.cos(((t - 0.42) / 0.58) * (Math.PI / 2))) ** 0.72))
const sheer = (t) => 0.33 + 0.2 * t ** 3 + 0.05 * (1 - t) ** 2
const keel = (t) => -0.27 + 0.3 * Math.max(0, (t - 0.78) / 0.22) ** 2 + 0.05 * (1 - t) ** 2
// A point on the shell: q goes from the keel, 0, to the rim, 1. `out` moves it outward.
function shell(along, up, side, out = 0) {
  const t = Math.min(1, along), q = Math.min(1, up), a = q ** 0.62 * (0.94 + 0.06 * q), y = keel(t) + (sheer(t) - keel(t)) * q ** 1.45
  return V(long(t), y - out * (1 - q) * 0.8, side * (wide(t) * a + out * (0.35 + 0.65 * q)))
}

// How wide the inside is at some height, for fitting seats between the sides.
function inner(t, y) {
  const q = Math.min(1, Math.max(0, (y - keel(t)) / (sheer(t) - keel(t))) ** (1 / 1.45))
  return shell(t, q, 1, -0.03).z
}

export function buildBoat() {
  const m = mesher(61, SURFACES), rand = mulberry32(14), STATIONS = 22, STRAKES = 6
  const bar = (a, b, r, hex, r1 = r) => rod(m, a, b, r, r1, hex, { sides: 7 })
  for (const side of [-1, 1]) for (let j = 0; j < STRAKES; j++) {
    const q0 = j / STRAKES, q1 = Math.min(1, (j + 1.16) / STRAKES), hex = j < 2 ? BELOW : j < 4 ? CREAM : CORAL
    // Each plank's lower edge laps over the one beneath it.
    const p = (i, up, layer) => shell(i / STATIONS, up ? q1 : q0, side, (up ? 0.002 : 0.02) - layer * 0.02)
    const inside = (i) => V(long((i + 0.5) / STATIONS), 0.2, 0)
    for (const layer of [0, 1]) {
      m.begin(layer ? INSIDE : hex, V(0, 0, 0), V(1, 0, 0), 0.14)
      const color = m.vary(layer ? INSIDE : hex, 0.07), t = m.texture
      for (let i = 0; i < STATIONS; i++) {
        const quad = [p(i, 0, layer), p(i, 1, layer), p(i + 1, 1, layer), p(i + 1, 0, layer)], low = Math.min(...quad.map((v) => v.y)), high = Math.max(...quad.map((v) => v.y))
        m.uvAt = (v) => [v.x / 2.3 + t.slide, (t.plank + 0.5 + THREE.MathUtils.clamp((v.y - low) / (high - low + 0.001) - 0.5, -0.45, 0.45)) / 13]
        // Turned outward on the painted side, and inward on the bare one.
        m.face(quad, layer ? inside(i).add(V(0, 0, side * 4)).setY(-3) : inside(i), color)
      }
      if (!layer) for (let i = 0; i < STATIONS; i++) m.face([p(i, 0, 0), p(i + 1, 0, 0), p(i + 1, 0, 1), p(i, 0, 1)], V(0, 3, 0), color)
    }
    delete m.uvAt
  }
  for (const side of [-1, 1]) for (let i = 0; i < STATIONS; i++) bar(shell(i / STATIONS, 1, side, 0.006), shell((i + 1.05) / STATIONS, 1, side, 0.006), 0.03, FRAME)
  // Keel and stem, one long curve from the stern to above the bow.
  for (let i = 0; i < STATIONS; i++) bar(V(long(i / STATIONS), keel(i / STATIONS) - 0.012, 0), V(long(Math.min(1, (i + 1.05) / STATIONS)), keel((i + 1) / STATIONS) - 0.012, 0), 0.032, BELOW)
  bar(V(long(1), keel(1) - 0.02, 0), V(long(1) + 0.045, sheer(1) + 0.12, 0), 0.04, FRAME, 0.034)
  // Transom, in the shape of the hull at the stern.
  const half = Array.from({ length: 7 }, (_, i) => shell(0, i / 6, 1, 0.004)), rim = [...half.map((p) => [p.z, p.y]), ...half.slice(1).reverse().map((p) => [-p.z, p.y])]
  m.beam(rim, (z, y, e) => V(long(0) + (e ? 0.045 : -0.012) - (y > 0 ? y * 0.12 : 0), y, z), CORAL, 0.04)
  for (const t of [0.1, 0.24, 0.38, 0.52, 0.66, 0.8]) for (const side of [-1, 1]) for (let i = 0; i < 6; i++) bar(shell(t, i / 6, side, -0.028), shell(t, (i + 1.05) / 6, side, -0.028), 0.019, FRAME)
  for (let k = 0; k < 5; k++) m.box([2.5 - Math.abs(k - 2) * 0.3, 0.02, 0.135], [-0.2, -0.085 + Math.abs(k - 2) * 0.012, (k - 2) * 0.147], INSIDE, { bevel: 0.006, turn: [(k - 2) * 0.05, 0, 0], shade: 0.12 })
  const seats = [[-1.55, 0.42], [-0.42, 0.26], [0.72, 0.26], [1.45, 0.34]]
  for (const [x, w] of seats) {
    const at = (px) => (px - long(0)) / (long(1) - long(0)), z = Math.min(inner(at(x - w / 2), 0.15), inner(at(x + w / 2), 0.15))
    m.box([w, 0.036, z * 2], [x, 0.17, 0], INSIDE, { bevel: 0.01, shade: 0.1 })
    for (const s of [-1, 1]) m.box([0.05, 0.15, 0.03], [x, 0.24, s * (z - 0.02)], FRAME, { bevel: 0.008 })
  }
  for (const side of [-1, 1]) {
    // Rowlocks, and an oar lying along each side with its blade toward the bow.
    const t = (-0.02 - long(0)) / (long(1) - long(0)), at = shell(t, 1, side, 0.006)
    rod(m, at.clone().add(V(0, -0.1, 0)), at.clone().add(V(0, 0.05, 0)), 0.011, 0.011, IRON, { sides: 6 })
    m.add(new THREE.TorusGeometry(0.045, 0.0095, 6, 12, Math.PI * 1.3), IRON, { at: [at.x, at.y + 0.1, at.z], turn: [0, 0, Math.PI * 0.85] })
    const from = V(-1.62, 0.225, side * 0.24), to = V(1.22, 0.245, side * (0.17 + rand() * 0.06))
    rod(m, from, from.clone().lerp(to, 0.07), 0.016, 0.018, OAR, { sides: 8 })
    rod(m, from.clone().lerp(to, 0.07), from.clone().lerp(to, 0.8), 0.024, 0.02, OAR, { sides: 8 })
    const tip = from.clone().lerp(to, 0.9)
    m.box([0.6, 0.016, 0.13], [tip.x, tip.y, tip.z], BLADE, { bevel: 0.007, turn: [0.12 * side, 0.01 * side, 0.005] })
  }
  for (const [r, y] of [[0.13, 0.2], [0.115, 0.226], [0.13, 0.252], [0.1, 0.276]]) m.add(new THREE.TorusGeometry(r, 0.017, 6, 18), ROPE, { at: [1.43 + (rand() - 0.5) * 0.02, y, (rand() - 0.5) * 0.02], turn: [Math.PI / 2, 0, 0], shade: 0.08 })
  m.add(new THREE.TorusGeometry(0.045, 0.009, 6, 14), IRON, { at: [RING.x, RING.y, 0], turn: [0, Math.PI / 2, 0] })
  rod(m, CLEAT.clone().add(V(0, 0, -0.07)), CLEAT.clone().add(V(0, 0, 0.07)), 0.013, 0.013, IRON, { sides: 6 })
  rod(m, CLEAT.clone().add(V(0, -0.05, 0)), CLEAT, 0.013, 0.013, IRON, { sides: 6 })

  const s = new Snow()
  for (const [i, [x, w]] of seats.entries()) {
    if (i === 3) continue // the coil of rope is there
    const z = inner((x - long(0)) / (long(1) - long(0)), 0.15)
    cap(s, { at: [x, 0.19, (rand() - 0.5) * 0.1], size: [w * 0.96, z * (1.5 + rand() * 0.3)], depth: 0.075, seed: 90 + i })
  }
  cap(s, { at: [0.15, -0.07, 0.05], size: [0.75, 0.55], depth: 0.05, seed: 97 })
  return { wood: m.geometry(), snow: s.geometry() }
}

// A rope of length 1 along x, bent into place every frame by whatever it's tied to.
export function buildMooring() {
  const m = mesher(4), parts = 16
  for (let i = 0; i < parts; i++) rod(m, V(i / parts, 0, 0), V((i + 1) / parts, 0, 0), 0.02, 0.02, ROPE, { sides: 6, shade: 0.03 })
  return m.geometry()
}
