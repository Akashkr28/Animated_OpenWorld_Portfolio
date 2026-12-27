import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { BARKY, IRON as PEG, KNOB, lathe, log, mesher as shapesMesher, placed, POLE, rod, rope, SPLIT, STONES, TAU, V } from '../shapes'
import { CAMP } from '../../world/layout'
import { LAMP } from '../../world/campfire'
import { BARK, METAL, SHAKE, STONE } from '../../world/textures'
import { lantern } from '../cabin/cabin'
import { bumps, drape, Snow } from '../cabin/snow'
import { boulder } from '../Yard'

// The campsite's shapes, measured from the middle of the fire with the ground at 0. Built with the
// cabin's own tools, so it wears the same wood, stone, metal and snow.
const SPLIT_DARK = '#a87e50', STEEL = '#59606b', ENAMEL = '#dfe5e6', ENAMEL_RIM = '#2b3f63', ASH = '#6a625e', COAL = '#4a3a32'
const mesher = (seed) => shapesMesher(seed, [[SPLIT_DARK, [SHAKE, 0]], [COAL, [BARK, 0]], [ASH, [STONE, 0]], ...[STEEL, ENAMEL, ENAMEL_RIM].map((c) => [c, [METAL, 0]])])

// ---- Tent ------------------------------------------------------------------------------------

const { half: L, wide: WIDE, high: HIGH, face } = CAMP.tent
// In the tent's own frame x runs toward its open end and z across it.
export const TENT = new THREE.Matrix4().makeRotationY(Math.atan2(-face[1], face[0])).setPosition(CAMP.tent.x, 0, CAMP.tent.z)
const ridge = (x) => HIGH - 0.1 * (1 - (x / L) ** 2)
const SLOPE = Math.hypot(HIGH, WIDE)
const wander = bumps(91)
const PEGS = [-1.42, -0.48, 0.48, 1.42], PULLS = [-0.72, 0.72]

// A point on one side of the roof: s runs from the ridge, 0, to the ground, 1.
function roof(x, s, side) {
  const n = V(0, WIDE / SLOPE, (side * HIGH) / SLOPE)
  const sag = 0.17 * Math.sin(Math.PI * s ** 0.85) * (1 - Math.abs(x / L) ** 3) // held tight by the poles at each end
  const pull = PULLS.reduce((sum, at) => sum + Math.exp(-(((x - at) / 0.26) ** 2) - (((s - 0.42) / 0.17) ** 2)) * 0.15, 0)
  // Creases fan out from wherever the cloth is held.
  const fan = (1 - (x / L) ** 6) * (Math.sin((x * 7 + side * 2) / (0.35 + s * 0.8)) * 0.012 * s * (1 - s) * 4 + (wander(x * 3 + side * 9, s * 5) - 0.5) * 0.05 * Math.sin(Math.PI * s))
  const between = Math.min(...PEGS.map((at) => Math.abs(x - at))) / 0.47
  return V(x, ridge(x) * (1 - s) + 0.012 + 0.055 * s ** 6 * Math.min(1, between), side * WIDE * s).addScaledVector(n, pull - sag + fan)
}
// An end wall, or half of one: a runs from the middle, 0, to the outside, 1.
function wall(x, a, s, side, out) {
  return V(x + out * (-0.07 * Math.sin(Math.PI * s) * (1 - a * a) + (wander(a * 4 + side * 5 + x, s * 5) - 0.5) * 0.035), ridge(x) * (1 - s) + 0.015, side * a * WIDE * s)
}

// Cloth has two faces a finger's width apart, joined round the edge, so it's never paper thin.
export class Cloth {
  positions = []; uvs = []; edges = []; colors = []; seams = []; index = []

  sheet(nu, nv, place, { color, trim = color, thick = 0.014, size, seams = 1, away }) {
    const grid = [], c = new THREE.Color(color), t = new THREE.Color(trim)
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) grid.push(place(i / nu, j / nv))
    const at = (i, j) => grid[Math.min(nu, Math.max(0, i)) * (nv + 1) + Math.min(nv, Math.max(0, j))]
    const normal = (i, j) => at(i + 1, j).clone().sub(at(i - 1, j)).cross(at(i, j + 1).clone().sub(at(i, j - 1))).normalize()
    const mid = normal(nu >> 1, nv >> 1), turn = mid.dot(at(nu >> 1, nv >> 1).clone().sub(away)) < 0 ? -1 : 1
    const start = this.positions.length / 3, row = nv + 1, count = (nu + 1) * row
    for (const layer of [0, 1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const p = at(i, j).clone()
      if (layer) p.addScaledVector(normal(i, j), -thick * turn)
      const u = (i / nu) * size[0], v = (j / nv) * size[1], edge = Math.min(v, size[1] - v), side = Math.min(u, size[0] - u)
      this.positions.push(p.x, p.y, p.z)
      this.uvs.push(u, v)
      this.edges.push(Math.min(edge, side))
      this.seams.push(seams)
      const k = edge < 0.075 ? t : c
      this.colors.push(k.r, k.g, k.b)
    }
    const quad = (a, b, d, e, flip) => this.index.push(...(flip ? [a, d, b, b, d, e] : [a, b, d, b, e, d]))
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = start + i * row + j
      quad(a, a + row, a + 1, a + row + 1, turn < 0)
      quad(a + count, a + row + count, a + 1 + count, a + row + 1 + count, turn > 0)
    }
    const rim = (a, b, flip) => quad(a, b, a + count, b + count, flip)
    for (let i = 0; i < nu; i++) { rim(start + i * row, start + (i + 1) * row, turn > 0); rim(start + i * row + nv, start + (i + 1) * row + nv, turn < 0) }
    for (let j = 0; j < nv; j++) { rim(start + j, start + j + 1, turn < 0); rim(start + nu * row + j, start + nu * row + j + 1, turn > 0) }
  }

  geometry() {
    const g = new THREE.BufferGeometry(), set = (name, data, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, n))
    set('position', this.positions, 3); set('aUv', this.uvs, 2); set('aCloth', this.edges.flatMap((e, i) => [e, this.seams[i]]), 2); set('color', this.colors, 3)
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
}

const CANVAS = '#cbb68c', TRIM = '#2f8f86', BAG = '#c8553a', LINING = '#e3c99a', SHEET = '#55665a', PILLOW = '#e6dcc6'
function tentCloth() {
  const cloth = new Cloth(), core = V(0, 0.5, 0)
  for (const side of [-1, 1]) cloth.sheet(44, 24, (u, s) => roof((u * 2 - 1) * L, s, side), { color: CANVAS, trim: TRIM, size: [L * 2, SLOPE], away: core })
  cloth.sheet(24, 16, (u, s) => wall(-L + 0.03, Math.abs(u * 2 - 1), s, u < 0.5 ? -1 : 1, -1), { color: CANVAS, trim: TRIM, size: [WIDE * 2, HIGH], away: core })
  // The door is two flaps hung from the front edges, one thrown right back and one standing wide.
  for (const [side, open] of [[-1, 1.75], [1, 2.3]]) {
    const top = V(L - 0.03, ridge(L), 0), hinge = V(0, -HIGH, side * WIDE).normalize()
    cloth.sheet(14, 16, (a, s) => {
      const p = wall(L - 0.03, a, s, side, 1), from = p.clone().sub(top), along = hinge.clone().multiplyScalar(from.dot(hinge)), free = from.sub(along)
      // It curls more the further it is from the edge it hangs by.
      free.applyAxisAngle(hinge, side * open * (0.72 + 0.4 * (1 - a) * s))
      const q = top.clone().add(along).add(free)
      return q.setY(Math.max(q.y, 0.02 + 0.012 * Math.sin(a * 9 + s * 5)))
    }, { color: CANVAS, trim: TRIM, size: [WIDE, HIGH], seams: 0, away: core })
  }
  // Groundsheet, and a quilted bag with its corner turned back.
  cloth.sheet(24, 20, (u, v) => V((u * 2 - 1) * (L - 0.06), 0.045 + wander(u * 9, v * 9) * 0.02, (v * 2 - 1) * (WIDE - 0.01)), { color: SHEET, size: [L * 2, WIDE * 2], seams: 0, away: V(0, -1, 0) })
  const lying = (x, across, tall, width) => {
    const a = across * Math.PI, quilt = 0.72 + 0.28 * Math.abs(Math.sin((x * Math.PI) / 0.17)) ** 0.5, foot = Math.sqrt(Math.max(0, 1 - Math.max(0, (x - 0.62) / 0.3) ** 2))
    return V(x, 0.05 + tall * quilt * Math.sin(a) ** 0.55 * (0.35 + 0.65 * foot), 0.56 - Math.cos(a) * width * (0.55 + 0.45 * foot))
  }
  cloth.sheet(60, 18, (u, v) => lying(-1.08 + u * 1.98, v, 0.21, 0.35), { color: BAG, size: [1.98, 1.1], seams: 0, away: V(0, -0.4, 0.56) })
  cloth.sheet(14, 12, (u, v) => {
    const p = lying(-1.02 + u * 0.52, 0.42 + v * 0.55, 0.255, 0.37), lift = Math.max(0, 1 - u * 1.4) * v
    return p.add(V(u * 0.05, lift * 0.06, lift * 0.09))
  }, { color: LINING, trim: BAG, size: [0.52, 0.5], seams: 0, away: V(0, -0.4, 0.56) })
  cloth.sheet(16, 14, (u, v) => {
    const a = u * 2 - 1, b = v * 2 - 1, puff = ((1 - a ** 4) * (1 - b ** 4)) ** 0.5
    return V(-1.18 + a * 0.16, 0.07 + puff * 0.13 * (1 - 0.35 * Math.exp(-(a * a + b * b) * 5)), 0.56 + b * 0.27)
  }, { color: PILLOW, size: [0.32, 0.54], seams: 0, away: V(-1.18, -1, 0.56) })
  return cloth.geometry().applyMatrix4(TENT)
}

function tentFrame(m) {
  m.at(TENT, () => {
    for (const end of [-1, 1]) {
      const x = end * (L - 0.05)
      rod(m, V(x, -0.3, 0), V(x, ridge(L) + 0.16, 0), 0.034, 0.026, POLE)
      m.add(new THREE.IcosahedronGeometry(0.036, 1), KNOB, { at: [x, ridge(L) + 0.17, 0] })
      // The long ropes, one straight out behind and a pair in front, inside the open flaps.
      for (const z of end > 0 ? [-0.6, 0.6] : [0]) guy(m, V(x, ridge(L) + 0.07, 0), V(end * (L + (z ? 1.3 : 1.15)), 0, z), 0.05)
    }
    for (const side of [-1, 1]) {
      for (const x of PULLS) guy(m, roof(x, 0.42, side), V(x * 1.12, 0, side * (WIDE + 0.72)), 0.035)
      for (const x of PEGS) peg(m, roof(x, 1, side).setY(0), V(0, 0, side))
    }
    m.at(new THREE.Matrix4().makeTranslation(LAMP.along, ridge(LAMP.along) - 0.05, 0), () => lantern(m, ridge(LAMP.along) - 0.05 - LAMP.height))
  })
}
function peg(m, at, away) {
  const lean = away.clone().setY(0).normalize()
  const head = at.clone().addScaledVector(lean, 0.05).setY(0.13)
  rod(m, at.clone().addScaledVector(lean, -0.06).setY(-0.28), head, 0.009, 0.013, PEG, { sides: 6 })
  rod(m, head, head.clone().addScaledVector(lean, -0.05).add(V(0, 0.012, 0)), 0.011, 0.009, PEG, { sides: 6 })
}
function guy(m, from, to, sag) {
  const flat = to.clone().sub(from).setY(0)
  peg(m, to, flat)
  const end = to.clone().addScaledVector(flat.normalize(), 0.02).setY(0.1)
  rope(m, from, end, sag)
  // A wooden slider for tightening it.
  const a = from.clone().lerp(end, 0.68).add(V(0, -sag * 0.87, 0)), b = from.clone().lerp(end, 0.75).add(V(0, -sag * 0.75, 0))
  rod(m, a, b, 0.022, 0.022, POLE, { sides: 6 })
}

function tentSnow(s) {
  s.frame = TENT.clone()
  const n = bumps(33)
  // Lies along the ridge and slides off the steep sides, so its lower edge is ragged.
  drape(s, {
    columns: 64, rows: 34, depth: 0.15, seed: 12,
    place: (u, w) => {
      const x = (u * 2 - 1) * (L + 0.03), side = w < 0 ? -1 : 1, reach = 0.36 + n(x * 1.7 + side * 6, 2) * 0.3 + n(x * 5 + side * 3, 5) * 0.08, t = Math.abs(w) * reach
      const lean = THREE.MathUtils.smoothstep(t, 0, 0.3)
      return { point: roof(Math.max(-L, Math.min(L, x)), t, side), up: V(0, 1, side * lean * 0.9).normalize(), uv: [x, side * t * SLOPE] }
    },
  })
  // What slid off has gathered along the hem.
  for (const side of [-1, 1]) drape(s, {
    columns: 44, rows: 14, depth: 0.17, seed: 20 + side,
    place: (u, w) => ({ point: V((u * 2 - 1) * (L - 0.12) - 0.1, 0.02, side * (WIDE + 0.36) + w * 0.27), up: V(0, 1, 0), uv: [u * 3.2, w * 0.3] }),
    shape: (u) => Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.5 * (0.55 + n(u * 7 + side * 4, 9) * 0.7),
  })
  s.frame = new THREE.Matrix4()
}

// ---- Fire ------------------------------------------------------------------------------------

function hearth(m) {
  const rand = mulberry32(404), shapes = [boulder(5, 2), boulder(19, 2), boulder(33, 2)]
  for (let i = 0, a = 0.2; i < 12; i++, a += TAU / 12) {
    const size = 0.17 + rand() * 0.08, r = 0.8 + (rand() - 0.5) * 0.09, from = m.colors.length
    m.add(shapes[i % 3], STONES[Math.floor(rand() * STONES.length)], { at: [Math.cos(a) * r, size * 0.16, Math.sin(a) * r], turn: [rand() * 0.6, -a + rand(), rand() * 0.6], scale: [size, size * (0.85 + rand() * 0.4), size * 1.15], shade: 0.14 })
    // Smoke has blackened the sides that face the flames.
    for (let k = from; k < m.colors.length; k += 3) {
      const soot = 0.22 + 0.78 * THREE.MathUtils.smoothstep(Math.hypot(m.positions[k], m.positions[k + 2]), 0.7, 0.9)
      for (let c = 0; c < 3; c++) m.colors[k + c] *= soot
    }
  }
}
function burning(m) {
  const rand = mulberry32(77)
  m.add(new THREE.IcosahedronGeometry(1, 3), ASH, { at: [0, 0, 0], scale: [0.6, 0.1, 0.6] })
  for (let i = 0; i < 34; i++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * 0.46, size = 0.03 + rand() * 0.045
    m.add(new THREE.IcosahedronGeometry(1, 0), COAL, { at: [Math.cos(a) * r, 0.1 * (1 - r) + size * 0.3, Math.sin(a) * r], turn: [rand() * 6, rand() * 6, 0], scale: [size * 1.3, size * 0.8, size], shade: 0.2 })
  }
  // Five logs crossed over one another, sawn ends out toward the stones.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.35 + (rand() - 0.5) * 0.4, outer = V(Math.cos(a) * 0.63, 0.1 + rand() * 0.03, Math.sin(a) * 0.63), inner = V(-Math.cos(a) * (0.14 + rand() * 0.12), 0.3 + i * 0.035, -Math.sin(a) * 0.16)
    const middle = outer.clone().add(inner).multiplyScalar(0.5), dir = outer.clone().sub(inner), length = dir.length()
    const turn = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), dir.normalize())).setPosition(middle)
    m.at(turn, () => log(m, { length, radius: 0.062 + rand() * 0.02, seed: 50 + i, sides: 10 }))
  }
}

// ---- Seat, kettle, mug and firewood ----------------------------------------------------------

const { seat, wood: pile } = CAMP
const PILE_TURN = Math.atan2(pile.z, -pile.x) + 0.25 // sawn ends toward the fire, so they catch its light
const SEAT_R = 0.29, SEAT_LONG = 2
// Lies side-on to the fire, so sitting on it faces the flames.
const SEAT = placed(seat.x, SEAT_R * 0.86, seat.z, Math.atan2(-seat.z, seat.x) + Math.PI / 2 + 0.12)
const MUG_AT = 0.62

function kettle(m) {
  // On a flat stone at the edge of the heat.
  m.box([0.46, 0.13, 0.38], [0, -0.005, 0], STONES[1], { bevel: 0.035, wobble: 0.02, turn: [0, 0.4, 0] })
  const up = new THREE.Matrix4().makeTranslation(0, -0.037, 0)
  m.add(lathe([[0, 0], [0.13, 0], [0.152, 0.02], [0.158, 0.07], [0.145, 0.135], [0.108, 0.185], [0.075, 0.2], [0.072, 0.21], [0.03, 0.226], [0, 0.23]]), STEEL, { at: [0, 0.058, 0], shade: 0 })
  m.at(up, () => {
  m.add(new THREE.SphereGeometry(0.017, 10, 8), KNOB, { at: [0, 0.335, 0] })
  rod(m, V(0.12, 0.165, 0), V(0.225, 0.275, 0), 0.034, 0.017, STEEL, { sides: 10 })
  rod(m, V(0.225, 0.275, 0), V(0.25, 0.283, 0), 0.018, 0.021, STEEL, { sides: 10 })
  const arc = Array.from({ length: 10 }, (_, i) => { const a = (i / 9) * Math.PI; return V(Math.cos(a) * 0.112, 0.275 + Math.sin(a) * 0.135, 0) })
  arc.slice(1).forEach((p, i) => rod(m, arc[i], p, 0.009, 0.009, i > 2 && i < 6 ? POLE : STEEL, { sides: 6 }))
  })
}
function mug(m) {
  m.add(lathe([[0, 0], [0.043, 0], [0.047, 0.006], [0.05, 0.088], [0.0535, 0.093], [0.0535, 0.097], [0.047, 0.097], [0.044, 0.012], [0, 0.012]], 16), ENAMEL, { shade: 0 })
  m.add(new THREE.TorusGeometry(0.051, 0.0045, 6, 18), ENAMEL_RIM, { at: [0, 0.096, 0], turn: [Math.PI / 2, 0, 0] })
  m.add(new THREE.CylinderGeometry(0.0455, 0.0455, 0.004, 16), '#4b2a18', { at: [0, 0.075, 0] }) // cocoa
  m.add(new THREE.TorusGeometry(0.027, 0.0055, 6, 12, Math.PI), ENAMEL, { at: [0.05, 0.05, 0], turn: [0, 0, -Math.PI / 2] })
}
function firewood(m) {
  const rand = mulberry32(12)
  m.at(placed(pile.x, 0, pile.z, PILE_TURN), () => {
    // Two bearers keep it off the snow, and a stake at each side holds it up.
    for (const x of [-0.28, 0.28]) m.at(placed(x, 0.03, 0, Math.PI / 2), () => log(m, { length: 1.02, radius: 0.045, seed: 71 + x * 10, sides: 8 }))
    for (const z of [-0.5, 0.5]) for (const x of [-0.28, 0.28]) rod(m, V(x, -0.25, z), V(x + (rand() - 0.5) * 0.05, 0.62 + rand() * 0.06, z * 1.06), 0.027, 0.02, BARKY)
    for (const [row, count] of [[0, 5], [1, 4], [2, 3]]) for (let k = 0; k < count; k++) {
      const z = (k - (count - 1) / 2) * 0.185 + (rand() - 0.5) * 0.02, y = 0.155 + row * 0.158
      m.at(placed((rand() - 0.5) * 0.08, y, z, (rand() - 0.5) * 0.08, 0, rand() * 6), () => {
        const long = 0.76 + rand() * 0.1
        if (rand() < 0.4) return log(m, { length: long, radius: 0.08, seed: 80 + row * 7 + k, sides: 12 })
        // Split with an axe: two pale flat faces, and bark still on the back.
        const r = 0.125, arc = Array.from({ length: 6 }, (_, i) => (i / 5) * Math.PI * 0.62), off = [-0.055, -0.055]
        m.beam([[off[0], off[1]], ...arc.map((a) => [off[0] + Math.cos(a) * r, off[1] + Math.sin(a) * r])], (u, v, e) => V((e - 0.5) * long, u, v), rand() < 0.5 ? SPLIT : SPLIT_DARK, 0.12)
        arc.slice(1).forEach((a, i) => m.beam([[r, 0], [r + 0.013, 0], [r + 0.013, 1], [r, 1]].map(([q, t]) => { const b = arc[i] + (a - arc[i]) * t; return [off[0] + Math.cos(b) * q, off[1] + Math.sin(b) * q] }), (u, v, e) => V((e - 0.5) * (long + 0.004), u, v), BARKY, 0.05))
      })
    }
  })
}

export function buildCamp() {
  const solid = mesher(7), fire = mesher(8), snow = new Snow()
  tentFrame(solid)
  hearth(solid)
  burning(fire)
  solid.at(SEAT, () => log(solid, { length: SEAT_LONG, radius: SEAT_R, seed: 31, sides: 22 }))
  solid.at(SEAT.clone().multiply(placed(MUG_AT, SEAT_R * 0.985, 0.03, 0.9)), () => mug(solid))
  solid.at(placed(-0.93, 0, 0.78, 2.4), () => kettle(solid))
  firewood(solid)
  // A few chips left where the wood was split.
  const rand = mulberry32(3)
  for (let i = 0; i < 9; i++) solid.box([0.07 + rand() * 0.08, 0.016, 0.03 + rand() * 0.03], [pile.x + 0.75 + rand() * 0.6, 0.03, pile.z + 0.5 + (rand() - 0.5) * 0.7], SPLIT, { bevel: 0.006, turn: [rand() * 0.4, rand() * 6, rand() * 0.3] })

  tentSnow(snow)
  snow.frame = SEAT.clone()
  drape(snow, {
    columns: 56, rows: 18, depth: 0.13, seed: 44,
    // The side facing the fire has melted back, and the end with the mug is brushed clean.
    place: (u, w) => { const x = (u * 2 - 1) * (SEAT_LONG / 2 - 0.02), a = w * 0.82 + 0.16; return { point: V(x, Math.cos(a) * SEAT_R * 0.96, Math.sin(a) * SEAT_R * 0.96), up: V(0, 1, Math.sin(a) * 0.4).normalize(), uv: [x, a * SEAT_R] } },
    shape: (u) => 1 - Math.exp(-(((((u * 2 - 1) * SEAT_LONG) / 2 - MUG_AT) / 0.2) ** 2)),
  })
  snow.frame = placed(pile.x, 0.6, pile.z, PILE_TURN)
  drape(snow, { columns: 24, rows: 18, depth: 0.1, seed: 47, place: (u, w) => { const x = (u * 2 - 1) * 0.37; return { point: V(x, -0.12 * Math.abs(w) ** 1.6 - 0.02, w * 0.25), up: V(0, 1, w * 0.35).normalize(), uv: [x, w * 0.36] } } })
  return { solid: solid.geometry(), fire: fire.geometry(), canvas: tentCloth(), snow: snow.geometry() }
}
