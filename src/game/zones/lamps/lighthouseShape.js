import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { DOOR_LAMP } from '../../world/lamps'
import { METAL, STONE, WOOD } from '../../world/textures'
import { lanternBody } from '../cabin/cabin'
import { bumps, cap, hangIcicles, Snow } from '../cabin/snow'
import { IRON, KNOB, lathe, mesher, rod, STONES, TAU, V } from '../shapes'
import { lanternSnow, peakSnow } from './lampShape'

// The Contact Tower. Heights are from the ground, and the door faces +z, toward the mailbox.
export const TOP = 12, LENS_AT = 13.35
const CREAM = '#efe2cd', CORAL = '#cf5b43', TEAL = '#2b9488', NAVY = '#34355c', REDDISH = '#b84f3a', DARK = '#6c665e'
const SURFACES = [[NAVY, [METAL, 0]], [REDDISH, [METAL, 0]], [TEAL, [WOOD, 1]], [CREAM, [STONE, 0]], [DARK, [STONE, 0]]]
const BANDS = [[CREAM, 0], [CORAL, 3], [CREAM, 6], [CORAL, 9]], COURSE = 0.13, ROUND = 60
const radius = (y) => 1.8 + 1.16 * (1 - Math.min(1, y / TOP)) ** 1.55
const ring = (n, r, y, k) => V(Math.cos((k / n) * TAU) * r, y, Math.sin((k / n) * TAU) * r)

// The smooth body, laid in brick courses, with a hard line where the paint changes.
function body() {
  const position = [], normal = [], color = [], uv = [], info = [], brick = [], index = [], sides = 96, c = new THREE.Color()
  BANDS.forEach(([hex, from], b) => {
    const to = b < 3 ? BANDS[b + 1][1] : TOP, y0 = b ? from : 0.2, rows = 6, start = position.length / 3
    // Bands start and end on a joint between courses.
    const snap = (y) => Math.round(y / COURSE) * COURSE
    c.set(hex)
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
      const y = snap(y0) + ((snap(to) - snap(y0)) * j) / rows, r = radius(y), a = (i / sides) * TAU, lean = (radius(y - 0.1) - radius(y + 0.1)) / 0.2, l = Math.hypot(1, lean)
      position.push(Math.cos(a) * r, y, Math.sin(a) * r)
      normal.push(Math.cos(a) / l, lean / l, Math.sin(a) / l)
      color.push(c.r, c.g, c.b)
      uv.push((i / sides) * 16, y)
      info.push(STONE, 0, 0)
      brick.push(-(i / sides) * ROUND, y / COURSE)
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const p = start + j * (sides + 1) + i, q = p + sides + 1; index.push(p, q, p + 1, p + 1, q, q + 1) }
  })
  const g = new THREE.BufferGeometry()
  for (const [name, data, size] of [['position', position, 3], ['normal', normal, 3], ['color', color, 3], ['aUv', uv, 2], ['aInfo', info, 3], ['aBrick', brick, 2], ['aRim', new Array(position.length / 3).fill(0), 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size))
  g.setIndex(index)
  return g
}

// A frame on the wall: x along it, y up from `y`, z straight out. `a` is 0 at the door.
function onWall(a, y) {
  const r = radius(y), lean = Math.atan2(radius(y - 0.3) - radius(y + 0.3), 0.6)
  return new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(-lean)).setPosition(Math.sin(a) * r, y, Math.cos(a) * r)
}

export const WINDOWS = [[0.12, 5.1, 0.5, 0.8], [1.75, 4.3, 0.5, 0.8], [-1.7, 6.6, 0.46, 0.74], [0.35, 8.5, 0.44, 0.7], [2.9, 7.7, 0.44, 0.7], [-0.95, 10.4, 0.4, 0.62]]
// Stones fanned round an arch, from its springing line up.
function arch(m, w, y, deep, thick, hex, n, rand) {
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI, r = w + thick / 2, long = ((Math.PI * (w + thick * 0.45)) / n) - 0.012, key = k === (n - 1) / 2 ? 0.05 : 0
    m.box([long, thick + key, deep], [Math.cos(a) * (r + key / 2), y + Math.sin(a) * (r + key / 2), 0], hex(rand), { bevel: 0.016, wobble: 0.006, turn: [0, 0, a - Math.PI / 2], shade: 0.1 })
  }
}

export function buildLighthouse() {
  const m = mesher(101, SURFACES), glow = mesher(102), s = new Snow(), rand = mulberry32(101), icy = []
  const stone = () => STONES[Math.floor(rand() * 4)], warm = new THREE.Color('#ffb45a')

  // Heavy footing stones, sunk into the ground, with a sloped course on top.
  for (const [n, r, y, h, deep] of [[26, 3.0, -0.12, 0.62, 0.42], [24, 2.93, 0.27, 0.18, 0.34]]) for (let k = 0; k < n; k++) {
    const a = ((k + (n === 24 ? 0.4 : 0)) / n) * TAU, wide = (TAU * r) / n
    m.box([wide * 1.02, h, deep], [Math.sin(a) * r, y + (rand() - 0.5) * 0.02, Math.cos(a) * r], stone(), { bevel: 0.035, wobble: 0.02, turn: [0, a, 0], shade: 0.14 })
  }

  // The door: planked, strapped with iron, under an arch of cut stone.
  const wide = 0.6, spring = 1.72
  m.at(new THREE.Matrix4().setPosition(0, 0.18, radius(0.2) - 0.01), () => {
    for (const x of [-1, 1]) for (let k = 0; k < 6; k++) m.box([k % 2 ? 0.3 : 0.22, 0.29, 0.74], [x * (wide + (k % 2 ? 0.15 : 0.11)), 0.16 + k * 0.29, -0.2], stone(), { bevel: 0.022, wobble: 0.008, shade: 0.1 })
    m.at(new THREE.Matrix4().setPosition(0, 0, -0.2), () => arch(m, wide, spring, 0.74, 0.25, stone, 9, rand))
    for (let k = 0; k < 6; k++) {
      const x = -wide + 0.1 + k * 0.2, tall = spring + Math.sqrt(Math.max(0, wide ** 2 - (Math.abs(x) + 0.04) ** 2))
      m.box([0.188, tall, 0.07], [x, tall / 2, 0.02 + (rand() - 0.5) * 0.008], TEAL, { bevel: 0.012, shade: 0.09 })
    }
    for (const y of [0.42, 1.5]) {
      m.box([0.98, 0.065, 0.018], [-0.08, y, 0.066], IRON, { bevel: 0.005 })
      for (const x of [-0.5, -0.2, 0.1, 0.36]) m.add(new THREE.IcosahedronGeometry(0.017, 0), IRON, { at: [x, y, 0.08] })
    }
    m.add(new THREE.TorusGeometry(0.07, 0.013, 6, 14), KNOB, { at: [0.4, 0.98, 0.085] })
    m.box([0.06, 0.12, 0.02], [0.4, 1.05, 0.066], KNOB, { bevel: 0.006 })
    m.box([1.56, 0.3, 0.62], [0, -0.17, 0.3], stone(), { bevel: 0.045, wobble: 0.02 })
    m.box([1.9, 0.3, 0.42], [0.03, -0.29, 0.66], stone(), { bevel: 0.045, wobble: 0.02 })
    cap(s, { at: [-0.45, -0.02, 0.42], size: [0.62, 0.3], depth: 0.07, seed: 951 })
    cap(s, { at: [0, spring + wide + 0.29, -0.08], size: [0.46, 0.44], depth: 0.09, seed: 952 })
  })

  // Small deep windows climbing round with the stair inside.
  WINDOWS.forEach(([a, y, w, h], i) => {
    m.at(onWall(a, y), () => {
      const half = w / 2
      for (const x of [-1, 1]) for (let k = 0; k < 3; k++) m.box([0.14 + (k % 2) * 0.05, h / 3 - 0.01, 0.24], [x * (half + 0.07 + (k % 2) * 0.025), -h / 2 + (h / 3) * (k + 0.5), 0.02], stone(), { bevel: 0.016, wobble: 0.006 })
      arch(m, half, h / 2, 0.24, 0.13, stone, 5, rand)
      m.box([w + 0.42, 0.1, 0.34], [0, -h / 2 - 0.05, 0.06], stone(), { bevel: 0.02, wobble: 0.008 })
      m.box([0.03, h + half, 0.04], [0, half / 2, 0.055], CREAM, { bevel: 0.006 })
      m.box([w, 0.03, 0.04], [0, 0.06, 0.055], CREAM, { bevel: 0.006 })
      m.box([w, 0.03, 0.04], [0, h / 2 - 0.01, 0.055], CREAM, { bevel: 0.006 })
    })
    glow.at(onWall(a, y), () => {
      const half = w / 2, top = Array.from({ length: 9 }, (_, k) => V(Math.cos((k / 8) * Math.PI) * half, h / 2 + Math.sin((k / 8) * Math.PI) * half, 0.03))
      glow.face([V(half, -h / 2, 0.03), ...top, V(-half, -h / 2, 0.03)], V(0, 0, -1), warm)
    })
    s.frame = onWall(a, y)
    cap(s, { at: [0, -h / 2, 0.13], size: [w + 0.34, 0.2], depth: 0.075, seed: 960 + i })
    s.frame = new THREE.Matrix4()
  })

  // The gallery, carried on corbels, with an iron railing round it.
  const deck = TOP + 0.02, edge = 2.62
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * TAU
    for (const [r, y, d] of [[1.98, deck - 0.27, 0.42], [1.9, deck - 0.5, 0.24]]) m.box([0.2, 0.22, d], [Math.sin(a) * r, y, Math.cos(a) * r], stone(), { bevel: 0.03, wobble: 0.01, turn: [0, a, 0] })
  }
  m.add(lathe([[1.7, deck - 0.17], [edge - 0.06, deck - 0.17], [edge, deck - 0.12], [edge + 0.03, deck - 0.04], [edge, deck + 0.02], [1.2, deck + 0.06]], 64), CREAM)
  const posts = 20, rail = edge - 0.1
  for (let k = 0; k < posts; k++) {
    const p = ring(posts, rail, deck, k)
    rod(m, p, p.clone().add(V(0, 1.0, 0)), 0.024, 0.02, NAVY, { sides: 8 })
    m.add(new THREE.IcosahedronGeometry(0.043, 1), KNOB, { at: [p.x, deck + 1.03, p.z] })
    m.add(new THREE.CylinderGeometry(0.036, 0.05, 0.05, 8), NAVY, { at: [p.x, deck + 0.045, p.z] })
  }
  for (const [y, r] of [[0.94, 0.02], [0.64, 0.013], [0.34, 0.013]]) for (let k = 0; k < 60; k++) rod(m, ring(60, rail, deck + y, k), ring(60, rail, deck + y, k + 1.04), r, r, NAVY, { sides: 6, shade: 0.03 })

  // The lantern room: a low iron wall, tall bars, and a domed roof with a vent.
  m.add(lathe([[1.36, deck], [1.38, deck + 0.05], [1.33, deck + 0.08], [1.33, deck + 0.5], [1.39, deck + 0.53], [1.39, deck + 0.59], [1.2, deck + 0.6]], 40), REDDISH)
  const glass = [deck + 0.6, deck + 2.08], bars = 12
  for (let k = 0; k < bars; k++) { const a = ring(bars, 1.26, glass[0], k), b = ring(bars, 1.26, glass[1], k); rod(m, a, b, 0.026, 0.026, NAVY, { sides: 6 }) }
  for (const y of [glass[0] + 0.74]) for (let k = 0; k < 36; k++) rod(m, ring(36, 1.26, y, k), ring(36, 1.26, y, k + 1.04), 0.014, 0.014, NAVY, { sides: 5, shade: 0.03 })
  const e = glass[1]
  m.add(lathe([[1.2, e - 0.04], [1.5, e - 0.03], [1.58, e + 0.02], [1.56, e + 0.09], [1.42, e + 0.19], [1.2, e + 0.42], [0.9, e + 0.64], [0.55, e + 0.8], [0.26, e + 0.87], [0.22, e + 0.9], [0.22, e + 0.99], [0.3, e + 1.0], [0.3, e + 1.05]], 36), NAVY)
  // Raised seams down the dome.
  const dome = [[1.42, 0.2], [1.2, 0.43], [0.9, 0.65], [0.55, 0.81], [0.28, 0.88]]
  for (let k = 0; k < bars; k++) for (let i = 0; i < 4; i++) rod(m, ring(bars, dome[i][0], e + dome[i][1], k), ring(bars, dome[i + 1][0], e + dome[i + 1][1], k), 0.02, 0.02, NAVY, { sides: 5 })
  m.add(new THREE.SphereGeometry(0.24, 18, 12), KNOB, { at: [0, e + 1.2, 0] })
  rod(m, V(0, e + 1.4, 0), V(0, e + 2.1, 0), 0.02, 0.008, IRON, { sides: 6 })
  m.add(lathe([[0.42, deck + 0.05], [0.34, deck + 0.12], [0.16, deck + 0.2], [0.14, deck + 0.62], [0.36, deck + 0.7], [0.36, deck + 0.76], [0, deck + 0.77]], 20), IRON)

  // The lamp by the door hangs from a bracket, like the ones on the paths.
  const [lx, ly, lz] = DOOR_LAMP.local, size = DOOR_LAMP.size, hook = ly + 0.46 * size + 0.05, wall = radius(hook) * Math.cos(Math.asin(lx / radius(hook)))
  rod(m, V(lx, hook + 0.02, wall - 0.1), V(lx, hook + 0.02, lz + 0.08), 0.018, 0.014, IRON, { sides: 6 })
  for (let k = 0; k < 6; k++) { const at = (t) => V(lx, hook - 0.36 + 0.36 * Math.sin((t * Math.PI) / 2), wall + (lz - wall - 0.04) * (1 - Math.cos((t * Math.PI) / 2))); rod(m, at(k / 6), at((k + 1.06) / 6), 0.011, 0.011, IRON, { sides: 6 }) }
  m.box([0.1, 0.56, 0.04], [lx, hook - 0.16, wall + 0.01], IRON, { bevel: 0.01, turn: [-0.18, Math.asin(lx / radius(hook)), 0] })
  m.at(new THREE.Matrix4().makeScale(size, size, size).setPosition(lx, ly, lz), (q) => lanternBody(q, 0))
  lanternSnow(s, lx, ly, lz, size, 981)

  // Snow: a blanket on the dome, and a ragged ring blown against the railing.
  peakSnow(s, { at: (u, v) => { const r = 0.24 + v * 1.18, a = u * TAU; let i = 0; while (i < 3 && dome[3 - i][0] < r) i++; const [r1, y1] = dome[4 - i], [r0, y0] = dome[3 - i]; return V(Math.cos(a) * r, e + 0.03 + y1 + ((y0 - y1) * (r - r1)) / (r0 - r1), Math.sin(a) * r) }, depth: 0.15, seed: 991, around: 44, out: 10 })
  const n = bumps(993)
  s.floor = 0.03
  s.grid(110, 7, (u, v) => {
    const a = u * TAU, thin = Math.max(0, 1 - 1.6 * n(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5) * n(Math.cos(a) * 5 + 7, Math.sin(a) * 5 + 7) * 1.6), r = edge - 0.03 - v * (0.32 + thin * 0.42), high = 0.13 * thin * Math.sqrt(Math.max(0, 1 - Math.abs(v * 2 - 1) ** 4)) * (0.7 + n(a * 5, 3) * 0.6)
    return [V(Math.cos(a) * r, deck + 0.025 + high, Math.sin(a) * r), V(Math.cos(a) * r, deck - 0.01, Math.sin(a) * r), [a * r, r]]
  })
  const about = (r, y, shift) => ({ from: 0, to: TAU * r, shift, at: (d) => V(Math.cos(d / r) * r, y, Math.sin(d / r) * r) })
  icy.push(about(edge, deck - 0.12, 0), about(1.57, e, 9))
  return { solid: m.geometry(), body: body(), glow: glow.geometry(), snow: s.geometry(), ice: hangIcicles(icy, { seed: 103, gap: 0.15, longest: 0.5 }), glass }
}

// The lens: rings of prisms round the flame, bulging at a bull's-eye on each side where the beams leave.
export function buildLens() {
  const profile = []
  for (let k = 0; k <= 26; k++) { const t = k / 26, y = (t - 0.5) * 1.16, tooth = k % 2 ? 0.045 : 0, barrel = 0.5 - 0.62 * y * y; profile.push([barrel + tooth, y]) }
  const m = mesher(104)
  for (const y of [-0.6, 0.6]) for (let k = 0; k < 24; k++) rod(m, ring(24, 0.33, y, k), ring(24, 0.33, y, k + 1.05), 0.025, 0.025, KNOB, { sides: 6, shade: 0.03 })
  for (let k = 0; k < 8; k++) for (let i = 0; i < 6; i++) { const at = (t) => { const y = (t - 0.5) * 1.18; return ring(8, 0.56 - 0.62 * y * y, y, k + 0.5) }; rod(m, at(i / 6), at((i + 1) / 6), 0.013, 0.013, KNOB, { sides: 5, shade: 0.03 }) }
  return { glass: lathe(profile, 40), frame: m.geometry() }
}
