import * as THREE from 'three'
import { heightAt, mulberry32 } from '../../world/heightfield'
import { fromMill, MILL } from '../../world/layout'
import { MILL_LAMP } from '../../world/lamps'
import { SHAKE, STONE, WOOD } from '../../world/textures'
import { boulder } from '../Yard'
import { lanternBody } from '../cabin/cabin'
import { chamfered } from '../cabin/Mesher'
import { bumps, cap, drape, hangIcicles, Snow, straightEdge } from '../cabin/snow'
import { lanternSnow, peakSnow } from '../lamps/lampShape'
import { IRON, KNOB, lathe, mesher, rod, TAU, V } from '../shapes'
import { DECK, radius, TOP, WINDOWS, WRAP } from './plan'

// The windmill's tower, measured from its middle with the ground at 0 and the door facing +z.
const PLASTER = '#e9dcc4', OAK = '#8a6a4c', OAK_DARK = '#66492f', BOARDS = ['#a07c58', '#937050', '#ad8963'], CREAM = '#e8dcc0', DOOR = '#4d7a72'
const MOSSY = ['#8c867d', '#9b948b', '#787169'], SHAKES = ['#7d5a46', '#8a6450', '#6e4f3f', '#96705a'], BRICKS = ['#77432f', '#6b3a2a', '#824c38']
export const SURFACES = [
  ...[OAK, OAK_DARK, ...BOARDS].map((c) => [c, [WOOD, 0]]), ...[CREAM, DOOR].map((c) => [c, [WOOD, 1]]),
  ...MOSSY.map((c, i) => [c, [STONE, 0.55 + i * 0.2]]), ...SHAKES.map((c) => [c, [SHAKE, 0]]), ...BRICKS.map((c) => [c, [STONE, 0]]),
]
const DOOR_HALF = 0.5, DOOR_LOW = 0.52, DOOR_HIGH = 2.5
const base = heightAt(MILL.x, MILL.z)
// Height of the ground at a spot in the mill's own frame.
export const ground = (x, z) => heightAt(...fromMill(x, z)) - base
const round = (a, r, y) => V(Math.sin(a) * r, y, Math.cos(a) * r)

function onWall(a, y) {
  const lean = Math.atan2(radius(y - 0.3) - radius(y + 0.3), 0.6), r = radius(y)
  return new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-lean)).setPosition(Math.sin(a) * r, y, Math.cos(a) * r)
}
const archOf = (w, h, z, n = 10) => [V(w / 2, -h / 2, z), ...Array.from({ length: n + 1 }, (_, k) => V((Math.cos((k / n) * Math.PI) * w) / 2, h / 2 + (Math.sin((k / n) * Math.PI) * w) / 2, z)), V(-w / 2, -h / 2, z)]

// ---- Walls -----------------------------------------------------------------------------------

// The plastered wall, and the deep sides of its windows. The openings themselves are cut in the shader.
function walls() {
  const position = [], normal = [], color = [], uv = [], info = [], brick = [], index = [], sides = 112, rows = 34, low = -0.55, c = new THREE.Color(PLASTER), n = bumps(311)
  const push = (p, q, a, y, info_) => { position.push(p.x, p.y, p.z); normal.push(q.x, q.y, q.z); color.push(c.r, c.g, c.b); uv.push((a / TAU) * 14, y); info.push(STONE, ...info_); brick.push(a * WRAP, y) }
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
    const y = low + ((TOP + 0.12 - low) * j) / rows, a = (i / sides) * TAU, k = i % sides
    // Never quite true: it was built by eye.
    const r = radius(y) + (n(Math.cos((k / sides) * TAU) * 2.4 + 9, Math.sin((k / sides) * TAU) * 2.4 + y * 0.7 + 9) - 0.5) * 0.035, lean = (radius(y - 0.1) - radius(y + 0.1)) / 0.2, l = Math.hypot(1, lean)
    push(round(a, r, y), V(Math.sin(a) / l, lean / l, Math.cos(a) / l), a, y, [0, 0])
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const p = j * (sides + 1) + i, q = p + sides + 1; index.push(p, p + 1, q, p + 1, q + 1, q) }
  for (const [a, y, w, h] of WINDOWS) {
    const frame = onWall(a, y), front = archOf(w, h, 0.02), start = position.length / 3
    const loop = [...front, front[0]]
    loop.forEach((p, k) => {
      const q = loop[Math.min(k + 1, loop.length - 1)], o = loop[Math.max(k - 1, 0)], d = q.clone().sub(o), inward = V(-d.y, d.x, 0).normalize().transformDirection(frame)
      for (const deep of [0, 0.5, 1]) push(p.clone().setZ(0.02 - deep * 0.36).applyMatrix4(frame), inward, a + p.x / WRAP, y + p.y, [deep, 1])
    })
    for (let k = 0; k < loop.length - 1; k++) for (let d = 0; d < 2; d++) { const p = start + k * 3 + d, q = p + 3; index.push(p, q, p + 1, q, q + 1, p + 1) }
  }
  const g = new THREE.BufferGeometry()
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['aUv', uv, 2], ['aInfo', info, 3], ['aBrick', brick, 2], ['aRim', new Array(position.length / 3).fill(0), 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size))
  g.setIndex(index)
  return g
}

function stoneBase(m, s, rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)]
  // Three rough courses, broken by the doorway, with a sloped one on top to shed the rain.
  for (const [n, y, h, out, deep] of [[19, -0.17, 0.66, 0.2, 0.5], [21, 0.33, 0.35, 0.13, 0.42], [22, 0.64, 0.28, 0.07, 0.36], [24, 0.86, 0.15, 0.09, 0.4]]) {
    const gap = (DOOR_HALF + 0.19) / (radius(y) + out - 0.1), end = TAU - gap
    let a = gap
    while (a < end - 0.02) {
      let wide = (TAU / n) * (0.72 + rand() * 0.56)
      if (end - a - wide < 0.13) wide = end - a
      const mid = a + wide / 2, r = radius(y) + out - deep / 2
      a += wide
      m.box([wide * (r + deep * 0.42) - 0.02, h - 0.012, deep], [Math.sin(mid) * r, y + (rand() - 0.5) * 0.012, Math.cos(mid) * r], pick(MOSSY), { bevel: 0.042, wobble: 0.026, turn: [0, mid, 0], shade: 0.15 })
    }
  }
  const lumps = [boulder(7, 2), boulder(21, 2), boulder(35, 2)]
  for (let k = 0; k < 17; k++) {
    const a = 0.45 + (k / 17) * (TAU - 0.9) + rand() * 0.2, size = 0.13 + rand() ** 2 * 0.24, p = round(a, 3.0 + rand() * 0.28, 0)
    m.add(lumps[k % 3], pick(MOSSY), { at: [p.x, ground(p.x, p.z) + size * 0.06, p.z], turn: [rand(), rand() * 6, rand()], scale: [size * 1.2, size, size], shade: 0.16 })
  }
  // Snow lies along the ledge, and has blown up in a bank against the stones.
  const n = bumps(312)
  s.floor = 0.03
  s.grid(120, 5, (u, v) => {
    const a = 0.27 + u * (TAU - 0.54), r = radius(0.93) + 0.005 + v * 0.115, thin = 0.35 + n(Math.sin(a) * 3 + 5, Math.cos(a) * 3 + 5) * 0.9
    return [round(a, r + 0.01, 0.94 + 0.085 * thin * Math.sqrt(Math.max(0, 1 - v ** 4)) * Math.min(1, u * 40, (1 - u) * 40)), round(a, r, 0.9), [a * r, r]]
  })
  s.floor = 0.08
  s.grid(90, 8, (u, v) => {
    const a = 0.32 + u * (TAU - 0.64), size = (0.35 + n(Math.sin(a) * 1.7 + 8, Math.cos(a) * 1.7 + 8) * 1.1) * Math.min(1, u * 9, (1 - u) * 9), r = 2.72 + v * (0.45 + size * 0.75), p = round(a, r, 0), g = ground(p.x, p.z)
    return [p.clone().setY(g + 0.08 + 0.4 * size * (1 - v) ** 1.7 * (0.85 + n(a * 6, v * 4) * 0.3) - 0.06 * v), p.clone().setY(g - 0.08), [a * r, r]]
  })
}

function doorway(m, s, rand) {
  const r = radius(DOOR_LOW), pick = (list) => list[Math.floor(rand() * list.length)], tall = DOOR_HIGH - DOOR_LOW
  // A heavy frame let into the wall, leaning back with it a little.
  m.at(new THREE.Matrix4().makeRotationX(-0.075).setPosition(0, DOOR_LOW, r), () => {
    for (const x of [-1, 1]) m.box([0.17, tall + 0.06, 0.62], [x * (DOOR_HALF + 0.085), tall / 2 - 0.03, -0.14], OAK_DARK, { bevel: 0.022, wobble: 0.008 })
    m.box([DOOR_HALF * 2 + 0.56, 0.2, 0.74], [0, tall + 0.1, -0.16], OAK, { bevel: 0.03, wobble: 0.012 })
    m.box([DOOR_HALF * 2, 0.07, 0.4], [0, 0.0, 0.02], OAK_DARK, { bevel: 0.014 })
    for (let k = 0; k < 5; k++) m.box([0.193, tall - 0.05, 0.06], [-0.4 + k * 0.2, tall / 2 + 0.02, 0.04 + (rand() - 0.5) * 0.01], DOOR, { bevel: 0.012, shade: 0.1 })
    // Two halves, as on any mill, so sacks could be passed over the lower one.
    m.box([0.98, 0.035, 0.03], [0, 1.02, 0.072], OAK_DARK, { bevel: 0.006 })
    for (const y of [0.24, 0.82, 1.24, 1.76]) {
      m.box([0.78, 0.06, 0.018], [-0.09, y, 0.081], IRON, { bevel: 0.005 })
      for (const x of [-0.4, -0.2, 0, 0.2]) m.add(new THREE.IcosahedronGeometry(0.016, 0), IRON, { at: [x, y, 0.094] })
    }
    m.box([0.07, 0.16, 0.02], [0.38, 0.95, 0.082], KNOB, { bevel: 0.006 })
    m.add(new THREE.TorusGeometry(0.05, 0.011, 6, 14), KNOB, { at: [0.38, 0.9, 0.1] })
  })
  m.at(new THREE.Matrix4().setPosition(0, DOOR_LOW, r), () => {
    // Three worn stone steps, the lowest half sunk in the ground.
    for (const [w, h, z, y] of [[1.42, 0.34, 0.33, -0.2], [1.66, 0.34, 0.64, -0.36], [1.9, 0.36, 0.95, -0.54]]) m.box([w, h, 0.42], [(rand() - 0.5) * 0.04, y, z], pick(MOSSY), { bevel: 0.045, wobble: 0.02, turn: [0, (rand() - 0.5) * 0.03, 0] })
    for (const [w, z, y, k] of [[1.3, 0.36, -0.03, 0], [1.55, 0.67, -0.19, 1], [1.8, 0.98, -0.36, 2]]) { s.frame = new THREE.Matrix4().setPosition(0, DOOR_LOW, r); cap(s, { at: [0, y, z], size: [w, 0.3], depth: 0.1, seed: 320 + k, worn: 1.3 }) }
    cap(s, { at: [0, tall + 0.2, -0.13], size: [1.5, 0.34], depth: 0.08, seed: 324 })
    s.frame = new THREE.Matrix4()
  })
}

function windows(m, glow, pane, s, rand) {
  const warm = new THREE.Color('#ffa94a'), deep = new THREE.Color('#f08c38'), hot = new THREE.Color('#ffd591')
  WINDOWS.forEach(([a, y, w, h], i) => {
    const frame = onWall(a, y), half = w / 2
    m.at(frame, () => {
      // An arch of brick, a thick stone sill, and a cream frame set well back.
      for (let k = 0; k < 7; k++) { const t = ((k + 0.5) / 7) * Math.PI, r = half + 0.075; m.box([(Math.PI * (half + 0.12)) / 7 - 0.014, 0.13, 0.12], [Math.cos(t) * r, h / 2 + Math.sin(t) * r, -0.042], BRICKS[Math.floor(rand() * 3)], { bevel: 0.012, wobble: 0.006, turn: [0, 0, t - Math.PI / 2], shade: 0.13 }) }
      m.box([w + 0.24, 0.1, 0.4], [0, -h / 2 - 0.045, -0.06], MOSSY[i % 3], { bevel: 0.024, wobble: 0.01 })
      const z = -0.25
      for (const x of [-1, 1]) m.box([0.05, h, 0.05], [x * (half - 0.025), 0, z], CREAM, { bevel: 0.01 })
      m.box([0.032, h + half, 0.04], [0, half / 2, z], CREAM, { bevel: 0.008 })
      for (const [at, t] of [[-h / 2 + 0.03, 0.05], [h / 2, 0.032]]) m.box([w, t, 0.04], [0, at, z], CREAM, { bevel: 0.008 })
    })
    glow.at(frame, () => {
      const rim = archOf(w + 0.04, h, -0.325), lamp = V(((i % 3) - 1) * 0.06, -0.02, -0.325)
      rim.forEach((p, k) => { const q = rim[(k + 1) % rim.length], mid = [p.clone().lerp(lamp, 0.55), q.clone().lerp(lamp, 0.55)]; glow.face([p, q, mid[1], mid[0]], V(0, 0, -1), k > rim.length - 3 ? deep : warm); glow.face([mid[0], mid[1], lamp], V(0, 0, -1), hot) })
      // A sack or a beam stands against the light.
      if (i % 2) glow.box([0.15, 0.13, 0.015], [0.09, -h / 2 + 0.06, -0.31], '#7a3f1c', { bevel: 0.04 })
      else glow.box([w, 0.05, 0.015], [0, h / 2 + 0.07, -0.31], '#a85a24', { bevel: 0.01 })
    })
    pane.at(frame, () => { pane.uvAt = (p) => [p.x / half, p.y / (h / 2 + half)]; pane.begin('', V(0, 0, 0), V(1, 0, 0), 1); pane.face(archOf(w, h, -0.245), V(0, 0, -1), new THREE.Color('#ffffff')) })
    s.frame = frame
    cap(s, { at: [0, -h / 2 + 0.005, 0.06], size: [w + 0.18, 0.2], depth: 0.085, seed: 330 + i })
    s.frame = new THREE.Matrix4()
  })
}

// ---- Balcony ---------------------------------------------------------------------------------

export const EDGE = 3.08
function balcony(m, s, icy, rand) {
  const pick = (list) => list[Math.floor(rand() * list.length)], inner = radius(DECK) - 0.12, posts = 14, rail = EDGE - 0.09
  // Joists run out of the wall, each held up by a brace, with a rim of timber round their ends.
  for (let k = 0; k < 14; k++) {
    const a = ((k + 0.5) / 14) * TAU, turn = new THREE.Matrix4().makeRotationY(a)
    m.at(turn, () => {
      m.box([0.12, 0.16, EDGE - inner + 0.02], [0, DECK - 0.13, (EDGE + inner) / 2 - 0.02], OAK_DARK, { bevel: 0.018, wobble: 0.008 })
      const low = V(0, DECK - 0.84, radius(DECK - 0.84) - 0.06), high = V(0, DECK - 0.17, EDGE - 0.22), up = high.clone().sub(low).normalize().cross(V(1, 0, 0))
      m.beam(chamfered(-0.05, 0.05, -0.055, 0.055, 0.014), (u, v, e) => (e ? high : low).clone().addScaledVector(up, v).add(V(u, 0, 0)), OAK, 0.1)
    })
  }
  for (let k = 0; k < 28; k++) {
    const a0 = (k / 28) * TAU, a1 = ((k + 1) / 28) * TAU - 0.003
    m.beam(chamfered(-0.2, -0.02, -0.04, 0.03, 0.012), (v, o, e) => round(e ? a1 : a0, EDGE + o, DECK + v), OAK, 0.08)
  }
  // Boards fan out from the wall, sawn off by eye at the outer end.
  const count = 58
  for (let k = 0; k < count; k++) {
    const mid = (k / count) * TAU, out = EDGE + 0.05 + rand() * 0.05, dip = (rand() - 0.5) * 0.008
    m.beam(chamfered(-0.48, 0.48, 0, 0.05, 0.045), (u, v, e) => { const r = e ? out : inner; return round(mid + (u * TAU) / count, r, DECK + dip + (v < 0.03 ? 0.006 : 0.044)) }, pick(BOARDS), 0.13)
  }
  const span = TAU / posts, high = 0.92
  for (let k = 0; k < posts; k++) {
    const a = k * span, p = round(a, rail, DECK)
    m.at(new THREE.Matrix4().makeRotationY(a).setPosition(p.x, DECK, p.z), () => {
      m.beam(chamfered(-0.045, 0.045, -0.045, 0.045, 0.014), (u, v, e) => V(u, e ? high + 0.06 : -0.16, v + 0.02), OAK_DARK, 0.1)
      m.add(new THREE.IcosahedronGeometry(0.02, 0), IRON, { at: [0, -0.08, 0.075] })
    })
    // Between posts: two rails, crossed laths under them, and a flat handrail on top.
    const from = (t, y, o = 0) => { const q = round(a, rail, DECK + y).lerp(round(a + span, rail, DECK + y), t), n = round(a + span / 2, 1, 0); return q.addScaledVector(n, o) }
    const bar = (t0, y0, t1, y1, w, d, o, hex) => {
      const p0 = from(t0, y0, o), p1 = from(t1, y1, o), n = round(a + span / 2, 1, 0), up = p1.clone().sub(p0).normalize().cross(n).normalize()
      m.beam(chamfered(-w / 2, w / 2, -d / 2, d / 2, Math.min(w, d) * 0.25), (u, v, e) => (e ? p1 : p0).clone().addScaledVector(up, u).addScaledVector(n, v), hex, 0.12)
    }
    bar(0, 0.74, 1, 0.74, 0.07, 0.045, 0.02, OAK)
    bar(0, 0.14, 1, 0.14, 0.07, 0.045, 0.02, OAK)
    bar(0.02, 0.17, 0.98, 0.71, 0.05, 0.022, 0.035, pick(BOARDS))
    bar(0.02, 0.71, 0.98, 0.17, 0.05, 0.022, 0.008, pick(BOARDS))
    bar(-0.012, high + 0.07 + rand() * 0.006, 1.012, high + 0.07, 0.05, 0.14, 0.02, OAK)
    if (rand() < 0.86) {
      const f0 = rand() * 0.2, f1 = 1 - rand() * 0.25
      drape(s, { columns: 16, rows: 6, depth: 0.075, seed: 350 + k, place: (u, w) => ({ point: from(f0 + (f1 - f0) * u, high + 0.095, 0.02 + w * 0.066), up: V(0, 1, 0), uv: [u * 1.2 + k, w * 0.07] }) })
    }
    icy.push(straightEdge(round(a, EDGE + 0.03, DECK - 0.18), round(a + span, EDGE + 0.03, DECK - 0.18), k * 3))
  }
  // The miller's way out on to it, up and round from the front door.
  m.at(onWall(-0.86, DECK + 0.82), () => {
    for (const x of [-1, 1]) m.box([0.11, 1.62, 0.2], [x * 0.38, 0, 0.0], OAK_DARK, { bevel: 0.018 })
    m.box([1.0, 0.13, 0.26], [0, 0.85, 0], OAK, { bevel: 0.02 })
    for (let k = 0; k < 4; k++) m.box([0.163, 1.58, 0.05], [-0.25 + k * 0.168, 0, 0.03 + (rand() - 0.5) * 0.008], DOOR, { bevel: 0.01, shade: 0.1 })
    for (const y of [-0.5, 0.5]) m.box([0.6, 0.05, 0.016], [-0.03, y, 0.062], IRON, { bevel: 0.005 })
    m.add(new THREE.TorusGeometry(0.04, 0.01, 6, 12), KNOB, { at: [0.25, -0.02, 0.075] })
  })
  // Snow drifts against the railing and thins toward the wall, where people walk.
  const n = bumps(341)
  s.floor = 0.03
  s.grid(120, 7, (u, v) => {
    const a = u * TAU, thin = Math.min(1, Math.max(0, 1.25 - 2.6 * n(Math.sin(a) * 2.2 + 5, Math.cos(a) * 2.2 + 5) * n(Math.sin(a) * 4 + 7, Math.cos(a) * 4 + 7))), r = EDGE + 0.015 - v * (0.2 + thin * 0.42)
    return [round(a, r, DECK + 0.045 + 0.14 * thin * Math.sqrt(Math.max(0, 1 - Math.abs(v * 2 - 1) ** 4)) * (0.7 + n(a * 5, 3) * 0.6)), round(a, r, DECK + 0.015), [a * r, r]]
  })
}

function lamp(m, s) {
  const [lx, ly, lz] = MILL_LAMP.local, size = MILL_LAMP.size, hook = ly + 0.46 * size + 0.05, a = Math.atan2(lx, lz), wall = radius(hook), out = Math.hypot(lx, lz)
  const at = (r, y) => round(a, r, y)
  m.box([0.1, 0.44, 0.04], at(wall + 0.005, hook - 0.12).toArray(), IRON, { bevel: 0.01, turn: [-0.1, a, 0] })
  rod(m, at(wall - 0.06, hook + 0.02), at(out + 0.07, hook + 0.02), 0.018, 0.014, IRON, { sides: 6 })
  for (let k = 0; k < 6; k++) { const q = (t) => at(wall + (out - wall - 0.04) * (1 - Math.cos((t * Math.PI) / 2)), hook - 0.3 + 0.3 * Math.sin((t * Math.PI) / 2)); rod(m, q(k / 6), q((k + 1.06) / 6), 0.011, 0.011, IRON, { sides: 6 }) }
  m.at(new THREE.Matrix4().makeScale(size, size, size).setPosition(lx, ly, lz), (q) => lanternBody(q, 0))
  lanternSnow(s, lx, ly, lz, size, 361)
}

export function buildTower() {
  const m = mesher(301, SURFACES), glow = mesher(302), pane = mesher(303), s = new Snow(), rand = mulberry32(301), icy = []
  stoneBase(m, s, rand)
  doorway(m, s, rand)
  windows(m, glow, pane, s, rand)
  balcony(m, s, icy, rand)
  lamp(m, s)
  // The curb: a ring of heavy timber that the cap turns on.
  for (let k = 0; k < 18; k++) { const a0 = (k / 18) * TAU, a1 = ((k + 1) / 18) * TAU - 0.008; m.beam(chamfered(-0.14, 0.09, -0.16, 0.11, 0.03), (v, o, e) => round(e ? a1 : a0, 1.72 + o, TOP + v), OAK_DARK, 0.1) }
  return { walls: walls(), solid: m.geometry(), glow: glow.geometry(), glass: pane.geometry(), snow: s.geometry(), ice: hangIcicles(icy, { seed: 304, gap: 0.15, longest: 0.42 }) }
}

// ---- Cap -------------------------------------------------------------------------------------

// Everything here turns with the wind. Heights are from the top of the tower, with the sails toward +z.
export const HUB = { y: 0.66, z: 2.72, tilt: 0.155 }
const EAVE = 2.14, PEAK = 2.0, SOFFIT = 0.08
const dome = (h) => EAVE * Math.max(0, 1 - h / PEAK) ** 0.72 // how wide the roof is at this height
// `d` runs from the eave, 0, to the peak, 1, and `n` is how far off the boards.
function onDome(a, d, n) {
  const h = d * PEAK, e = 0.01, r = dome(h), slope = Math.atan2(dome(Math.max(0, h - e)) - dome(Math.min(PEAK * 0.985, h + e)), Math.min(PEAK * 0.985, h + e) - Math.max(0, h - e))
  return V(Math.sin(a) * (r + n * Math.cos(slope)), SOFFIT + h + n * Math.sin(slope), Math.cos(a) * (r + n * Math.cos(slope)))
}
const HOUSE = { half: 0.62, front: 2.24, wall: 1.02, ridge: 1.52 } // the little gabled front the axle comes out of

export function buildCap() {
  const m = mesher(305, SURFACES), s = new Snow(), rand = mulberry32(305), icy = [], pick = (list) => list[Math.floor(rand() * list.length)]
  // Boards under the eave, then rows of shakes to the top, each hanging a little crooked.
  m.add(lathe([[1.5, 0.12], [1.78, 0.1], [EAVE - 0.04, 0.06], [EAVE - 0.02, 0.11], [EAVE * 0.86, 0.36]], 48), OAK_DARK)
  const rows = 13
  for (let r = 0; r < rows; r++) {
    const low = r / rows - 0.012, top = Math.min(0.975, low + 1.5 / rows), wide = dome(low * PEAK), across = 0.15 + 0.05 * (wide / EAVE), count = Math.max(6, Math.round((wide * TAU) / across))
    for (let k = 0; k < count; k++) {
      const a = ((k + (r % 2) * 0.5 + (rand() - 0.5) * 0.16) / count) * TAU, half = (Math.PI / count) * (0.9 + rand() * 0.14), tip = low + (rand() - 0.5) * 0.018, crook = (rand() - 0.5) * 0.012, lift = 0.012 + rand() * 0.012
      const p = onDome(a, tip, 0)
      if (p.z > 0.2 && Math.abs(p.x) < HOUSE.half - 0.06 && p.y < HOUSE.ridge - 0.42) continue // behind the front
      m.rim = r === 0 ? 0.22 : 0
      m.beam([[top, lift], [top, lift + 0.012], [tip + 0.012, lift + 0.056], [Math.max(tip, -0.03), lift + 0.04], [Math.max(tip, -0.03), lift + 0.012]], (d, n, e) => onDome(a + (e ? half : -half), Math.max(0, d + (d < tip + 0.013 ? crook * (e ? 1 : -1) : 0)), n), pick(SHAKES), 0.16, true)
    }
  }
  m.rim = 0
  // A trim board round the eave, and a turned finial on a lead collar.
  for (let k = 0; k < 26; k++) { const a0 = (k / 26) * TAU, a1 = ((k + 1) / 26) * TAU - 0.004; m.beam(chamfered(-0.1, 0.07, -0.02, 0.035, 0.012), (v, o, e) => round(e ? a1 : a0, EAVE + o, SOFFIT + v), CREAM, 0.06) }
  const peak = SOFFIT + PEAK
  m.add(lathe([[0.4, peak - 0.17], [0.33, peak - 0.03], [0.17, peak + 0.06], [0.1, peak + 0.09]], 20), IRON)
  m.add(lathe([[0.09, peak + 0.06], [0.1, peak + 0.13], [0.055, peak + 0.2], [0.05, peak + 0.25], [0.115, peak + 0.33], [0.13, peak + 0.41], [0.1, peak + 0.49], [0.04, peak + 0.55], [0.03, peak + 0.62], [0.014, peak + 0.78], [0, peak + 0.8]], 16), CREAM)

  // The gabled front: posts, boarded sides, and a roof of its own running back into the dome.
  const { half, front, wall, ridge } = HOUSE, back = 0.35
  for (const x of [-1, 1]) {
    for (let k = 0; k < 5; k++) { const y0 = -0.02 + k * 0.208; m.box([0.045, 0.202, front - back], [x * (half - 0.03), y0 + 0.1, (front + back) / 2], pick(BOARDS), { bevel: 0.01, shade: 0.12, wobble: 0.004 }) }
    m.box([0.13, wall + 0.1, 0.13], [x * (half - 0.02), wall / 2 - 0.03, front - 0.04], OAK_DARK, { bevel: 0.02 })
  }
  // Boards across the front, cut to the gable, with the axle's bearing let in to them.
  const count = 7
  for (let k = 0; k < count; k++) {
    const x0 = -half + 0.06 + (k * (half * 2 - 0.12)) / count, x1 = x0 + (half * 2 - 0.12) / count - 0.007, up = (x) => wall + (ridge - wall) * (1 - Math.abs(x) / half) - 0.02
    m.beam([[x0, -0.02], [x1, -0.02], [x1, up(x1)], [x0, up(x0)]], (x, y, e) => V(x, y, front - 0.05 + e * 0.05), pick(BOARDS), 0.12)
  }
  m.box([half * 2 + 0.16, 0.16, 0.2], [0, -0.03, front - 0.03], OAK_DARK, { bevel: 0.024 })
  const bear = V(0, HUB.y - (HUB.z - front) * Math.tan(HUB.tilt), front)
  m.box([0.86, 0.17, 0.2], [0, bear.y - 0.31, front + 0.02], OAK, { bevel: 0.028 })
  for (const x of [-1, 1]) m.box([0.17, 0.46, 0.18], [x * 0.33, bear.y - 0.04, front + 0.015], OAK, { bevel: 0.026 })
  m.box([0.86, 0.13, 0.18], [0, bear.y + 0.25, front + 0.015], OAK, { bevel: 0.024 })
  for (const x of [-1, 1]) for (const y of [-0.31, 0.25]) m.add(new THREE.IcosahedronGeometry(0.024, 0), IRON, { at: [x * 0.33, bear.y + y, front + 0.12] })
  // The axle: thick oak, running from deep in the cap out to the hub, with iron hoops round its neck.
  const axis = V(0, Math.sin(HUB.tilt), Math.cos(HUB.tilt)), hub = V(0, HUB.y, HUB.z)
  rod(m, hub.clone().addScaledVector(axis, -2.6), hub.clone().addScaledVector(axis, 0.05), 0.2, 0.19, OAK_DARK, { sides: 14 })
  for (const d of [-0.36, -0.52]) rod(m, hub.clone().addScaledVector(axis, d - 0.04), hub.clone().addScaledVector(axis, d + 0.03), 0.214, 0.214, IRON, { sides: 14 })

  const pitch = Math.atan2(ridge - wall, half), long = Math.hypot(half, ridge - wall) + 0.17, face = front + 0.17
  const slab = (side, d, n, z) => V(side * (d * Math.cos(pitch) + n * Math.sin(pitch)), ridge + 0.03 - d * Math.sin(pitch) + n * Math.cos(pitch), z)
  for (const side of [-1, 1]) {
    m.beam([[0, 0], [long, 0], [long, 0.04], [0, 0.04]], (d, n, e) => slab(side, d, n, e ? face : back), OAK_DARK, 0.05)
    for (let r = 0; r < 4; r++) for (let z = back; z < face - 0.02;) {
      const w = 0.13 + rand() * 0.08, z1 = Math.min(face + 0.02, z + w - 0.008), end = long + 0.04 - r * 0.2 + (rand() - 0.5) * 0.03, start = Math.max(0.01, end - 0.29), lift = 0.045 + rand() * 0.01
      m.beam([[start, lift], [start, lift + 0.012], [end - 0.02, lift + 0.05], [end, lift + 0.036], [end, lift + 0.012]], (d, n, e) => slab(side, d, n, e ? z1 : z), pick(SHAKES), 0.16, true)
      z += w
    }
    m.beam(chamfered(-0.1, 0.075, 0, 0.055, 0.014), (n, o, e) => slab(side, e ? long + 0.03 : 0, n, face + o - 0.02), CREAM, 0.06)
    for (let z = back; z < face; z += 0.34) m.beam([[-0.02, 0.1], [0.12, 0.09], [0.12, 0.125], [-0.02, 0.135]], (d, n, e) => slab(side, d, n, Math.min(face + 0.03, z + (e ? 0.36 : 0))), pick(SHAKES), 0.1)
    drape(s, { columns: 26, rows: 10, depth: 0.15, seed: 371 + side, place: (u, w) => { const d = (w + 1) * 0.5 * (long - 0.05), z = back + 0.3 + u * (face - back - 0.32); return { point: slab(side, d, 0.09, z), up: V(side * 0.4, 1, 0).normalize(), uv: [z, side * d] } } })
    icy.push(straightEdge(slab(side, long + 0.02, 0.03, back + 0.7), slab(side, long + 0.02, 0.03, face), side * 7))
  }

  // Snow over the dome, slipping a little toward the eave.
  peakSnow(s, { at: (u, v) => onDome(u * TAU, 0.965 * (1 - v ** 1.15) + 0.004, 0.05), depth: 0.2, seed: 381, around: 72, out: 20 })
  icy.push({ from: 0, to: TAU * EAVE, shift: 4, at: (d) => round(d / EAVE, EAVE + 0.02, SOFFIT - 0.09) })
  return { solid: m.geometry(), snow: s.geometry(), ice: hangIcicles(icy, { seed: 306, gap: 0.14, longest: 0.42 }) }
}

export { BOARDS, OAK, OAK_DARK }
