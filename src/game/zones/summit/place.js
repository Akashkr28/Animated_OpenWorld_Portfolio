import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTouchDevice } from '../../../lib/device'
import { distToEdge, distToRiver, heightAt, mulberry32, slopeAt } from '../../world/heightfield'
import { landmark, WATERFALL } from '../../world/layout'
import { bumps, Snow } from '../cabin/snow'
import { SLABS } from '../falls/cliffShape'
import { heightOf, wear } from '../grove/stones'
import { boulder } from '../Yard'

// Where everything on the mountain top stands, and the cairn itself. All measured in the world, not from the cairn.
export const TOP = landmark('summit')
const V = (x, y, z) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, UP = V(0, 1, 0), lerp = THREE.MathUtils.lerp
export const LEE = [0.83, 0.55] // the way the wind usually blows, which is also how the ripples in SnowGround lie
const away = (x, z) => Math.hypot(x - TOP.x, z - TOP.z)

// ---- The cairn: flat stones off the hillside, worn round, the biggest at the bottom.
// [half its width, half its depth, how thick, how far it's shifted off the one below]
const PILE = [
  [1.06, 0.88, 0.46, 0, 0], [0.8, 0.74, 0.27, 0.13, -0.08], [0.86, 0.62, 0.42, -0.2, 0.07], [0.6, 0.52, 0.2, 0.15, 0.08], [0.63, 0.46, 0.33, -0.1, -0.13],
  [0.42, 0.37, 0.17, 0.12, 0.06], [0.44, 0.3, 0.28, -0.1, 0.05], [0.27, 0.23, 0.13, 0.08, -0.06], [0.24, 0.17, 0.2, -0.05, 0.04], [0.13, 0.11, 0.12, 0.03, -0.02],
]
function flatStone(seed, a, b, thick) {
  const g = new THREE.IcosahedronGeometry(1, (a > 0.4 ? 8 : 5) - (isTouchDevice() ? 2 : 0)), p = g.attributes.position, n = bumps(seed), rand = mulberry32(seed), v = V()
  // Worn round, but never a true oval: a few broad faces, a dent or two, and a belly to one side.
  const faces = Array.from({ length: 6 }, () => { const t = rand() * TAU; return { n: V(Math.cos(t), (rand() - 0.5) * 0.7, Math.sin(t)).normalize(), d: 0.8 + rand() * 0.14 } }), q = rand() * TAU, r = rand() * TAU
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    for (const f of faces) { const over = v.dot(f.n) - f.d; if (over > 0) v.addScaledVector(f.n, -over * 0.72) }
    const t = Math.atan2(v.z, v.x), wide = 1 + 0.07 * Math.sin(t * 2 + q) + 0.045 * Math.sin(t * 3 + r), lump = 1 + (n(v.x * 1.7 + 5, v.z * 1.7 + v.y * 1.3 + 5) - 0.5) * 0.13 + (n(v.x * 5 + 9, v.z * 5 + v.y * 4 + 2) - 0.5) * 0.035
    // Top and bottom are pressed flat, so each stone has something to sit on.
    const y = Math.sign(v.y) * (1 - (1 - Math.min(1, Math.abs(v.y))) ** 2.1)
    p.setXYZ(i, v.x * a * wide * lump, y * 0.5 * thick * (0.94 + (n(v.x * 2 + 1, v.z * 2 + 8) - 0.5) * 0.24), v.z * b * wide * lump)
  }
  g.deleteAttribute('uv')
  g.setIndex([...Array(p.count).keys()])
  wear(g, 1)
  return g
}

export function buildCairn() {
  const parts = [], rand = mulberry32(1511), ground = heightAt(TOP.x, TOP.z)
  let below = null, x = 0, z = 0, top = 0
  const add = (g, id) => {
    const p = g.attributes.position, up = []
    for (let i = 0; i < p.count; i++) up.push(p.getY(i) - (heightAt(p.getX(i), p.getZ(i)) - 0.02))
    g.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1))
    g.setAttribute('aStone', new THREE.Float32BufferAttribute(new Float32Array(p.count).fill((id % 7) + 0.5), 1))
    g.setAttribute('aFace', new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2))
    parts.push(g)
  }
  const stone = (seed, a, b, thick) => { const g = flatStone(seed, a, b, thick); return g.setAttribute('aRest', g.attributes.position.clone()).setAttribute('aRestN', g.attributes.normal.clone()) }
  PILE.forEach(([a, b, thick, dx, dz], i) => {
    const g = stone(1520 + i * 7, a, b, thick)
    x += dx; z += dz
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((rand() - 0.5) * 0.17, rand() * TAU, (rand() - 0.5) * 0.17, 'YXZ')))
    const p = g.attributes.position
    let y = ground + thick * 0.24
    if (below) {
      // Lowered until it touches the stone below, then let down a hair further so they bear on each other.
      let drop = -Infinity
      for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) drop = Math.max(drop, below(p.getX(k) + x, p.getZ(k) + z) - p.getY(k))
      y = drop - 0.028 * Math.min(1, a * 1.6)
    }
    g.translate(x, y, z)
    const box = new THREE.Box3().setFromBufferAttribute(p)
    below = heightOf(p, g.index.array, box)
    top = box.max.y
    g.translate(TOP.x, 0, TOP.z)
    add(g, i)
  })
  // Three more lean against its foot, waiting for somebody to add them.
  for (const [k, [px, pz, a, b, thick, tilt, turn]] of [[1.18, 0.5, 0.36, 0.27, 0.15, 0.5, 0.4], [-0.85, 0.98, 0.42, 0.3, 0.18, 0.12, 2.1], [-1.24, -0.4, 0.28, 0.2, 0.13, 0.3, 3.4]].entries()) {
    const g = stone(1620 + k * 5, a, b, thick), sx = TOP.x + px, sz = TOP.z + pz
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, turn, tilt, 'YXZ')).setPosition(sx, heightAt(sx, sz) + thick * 0.3 + tilt * a * 0.35, sz))
    add(g, k + 3)
  }
  return { stones: mergeGeometries(parts), high: top - ground }
}

// ---- The mountain's own rock: beds that stand out of the slope in steps, boulders, and gravel round them all.
const nearFalls = (x, z) => Math.hypot(x - WATERFALL.x, z - WATERFALL.z) < 25 || distToRiver(x, z) < 2.2
export function placeRocks() {
  const rand = mulberry32(1709), ledges = Array.from({ length: SLABS }, () => []), boulders = [], gravel = [], drifts = [], few = isTouchDevice() ? 0.5 : 1
  const BED = 1.05, DIP = [0.1, -0.07], bed = (x, z, y) => y + (x - TOP.x) * DIP[0] + (z - TOP.z) * DIP[1], laid = []
  const tilt = new THREE.Quaternion().setFromUnitVectors(UP, V(DIP[0], 1, DIP[1]).normalize()), turn = new THREE.Quaternion()
  for (let k = 0; k < 5200; k++) {
    const a = rand() * TAU, r = 3.4 + Math.sqrt(rand()) * 41, x = TOP.x + Math.cos(a) * r, z = TOP.z + Math.sin(a) * r, y = heightAt(x, z), slope = slopeAt(x, z)
    if (y < 19 || slope < 0.62 || nearFalls(x, z) || distToEdge(x, z) < 1.5) continue
    // Outcrops come in bands along the hill, with open slope between them.
    if (Math.sin(x * 0.19 + z * 0.13 + 1) + Math.sin(z * 0.23 - x * 0.11) * 0.8 + (slope - 0.8) * 2.0 < 0.55) continue
    const layer = Math.round(bed(x, z, y) / BED), off = bed(x, z, y) / BED - layer
    if (Math.abs(off) > 0.12) continue
    const e = 1.3, gx = heightAt(x + e, z) - heightAt(x - e, z), gz = heightAt(x, z + e) - heightAt(x, z - e), l = Math.hypot(gx, gz) || 1, ox = -gx / l, oz = -gz / l
    const thick = 0.95 + rand() * 0.75, long = 1.7 + rand() ** 1.4 * 3.6
    if (laid.some((q) => q[3] === layer && Math.hypot(q[0] - x, q[1] - z) < (q[2] + long) * 0.36)) continue
    laid.push([x, z, long, layer])
    // Its top runs back into the hill, and only its face and a lip of its top stand clear.
    const juts = 0.22 + rand() ** 1.4 * 0.75, deep = Math.min(2.4, 1.0 + 0.5 / slope), top = y + 0.1 + rand() * 0.16
    turn.setFromAxisAngle(UP, Math.atan2(ox, oz) + (rand() - 0.5) * 0.34).premultiply(tilt)
    ledges[Math.floor(rand() * SLABS)].push({ matrix: new THREE.Matrix4().compose(V(x + ox * (juts - deep / 2), top - thick / 2, z + oz * (juts - deep / 2)), turn, V(long * 1.06, thick, deep)), tone: 0.78 + rand() * 0.42 })
    // Bits that have come off lie below.
    for (let j = 0; j < 5; j++) gravel.push([x + ox * (juts + 0.2 + rand() * 1.3) + oz * (rand() - 0.5) * long, z + oz * (juts + 0.2 + rand() * 1.3) - ox * (rand() - 0.5) * long, 0.05 + rand() ** 2 * 0.16])
  }
  // Closer to the top the slope eases off, and the beds break through it as whole outcrops, two or three steps high.
  const outcrops = [], solid = []
  for (let k = 0; k < 700 && outcrops.length < 11; k++) {
    const a = rand() * TAU, r = 6.5 + rand() * 17, x = TOP.x + Math.cos(a) * r, z = TOP.z + Math.sin(a) * r, slope = slopeAt(x, z)
    if (heightAt(x, z) < 29 || slope < 0.28 || slope > 0.85 || nearFalls(x, z) || distToEdge(x, z) < 3.2 || outcrops.some((q) => Math.hypot(q[0] - x, q[1] - z) < 6)) continue
    outcrops.push([x, z])
    const e = 1.3, gx = heightAt(x + e, z) - heightAt(x - e, z), gz = heightAt(x, z + e) - heightAt(x, z - e), l = Math.hypot(gx, gz) || 1, ox = -gx / l, oz = -gz / l, steps = 2 + (rand() < 0.45 ? 1 : 0)
    let slide = 0, wide = 2.7 + rand() * 1.7
    for (let j = 0; j < steps; j++) {
      const back = j * (0.75 + rand() * 0.25), px = x - ox * back - oz * slide, pz = z - oz * back + ox * slide, thick = 0.95 + rand() * 0.3, deep = 1.5 + rand() * 0.5, top = heightAt(px, pz) + 0.42 + rand() * 0.2, yaw = Math.atan2(ox, oz) + (rand() - 0.5) * 0.3
      turn.setFromAxisAngle(UP, yaw).premultiply(tilt)
      const at = V(px, top - thick / 2, pz), item = { matrix: new THREE.Matrix4().compose(at, turn, V(wide, thick, deep)), tone: 0.8 + rand() * 0.35 }
      ledges[Math.floor(rand() * SLABS)].push(item)
      solid.push({ at: [at.x, at.y, at.z], half: [wide * 0.44, thick * 0.47, deep * 0.44], turn: yaw })
      for (let q = 0; q < 7; q++) gravel.push([px + ox * (deep * 0.6 + rand() * 1.2) + oz * (rand() - 0.5) * wide, pz + oz * (deep * 0.6 + rand() * 1.2) - ox * (rand() - 0.5) * wide, 0.04 + rand() ** 2 * 0.17])
      slide += (rand() - 0.5) * 1.5; wide *= 0.72 + rand() * 0.16
    }
    drifts.push([x + ox * 0.3, z + oz * 0.3, 0.95])
  }
  const rock = (x, z, scale) => { boulders.push({ x, z, y: heightAt(x, z) + scale * 0.16, scale, rot: rand() * TAU, tilt: (rand() - 0.5) * 0.6, tint: 0.82 + rand() * 0.3 }); if (scale > 0.42) drifts.push([x, z, scale]) }
  // A few by hand, where they frame the cairn without standing in the view.
  for (const [dx, dz, s] of [[4.7, 1.9, 0.95], [5.7, 3.0, 0.5], [4.1, 3.1, 0.34], [-3.3, -4.6, 1.2], [-4.6, -4.0, 0.55], [-1.9, -5.3, 0.45], [5.3, -5.6, 0.7]]) rock(TOP.x + dx, TOP.z + dz, s)
  for (let k = 0; k < 900 && boulders.length < 54; k++) {
    const a = rand() * TAU, r = 6 + Math.sqrt(rand()) * 34, x = TOP.x + Math.cos(a) * r, z = TOP.z + Math.sin(a) * r, s = 0.3 + rand() ** 2.2 * 1.25
    if (heightAt(x, z) < 21 || slopeAt(x, z) > 0.95 || nearFalls(x, z) || distToEdge(x, z) < 1.2 + s || outcrops.some((q) => Math.hypot(q[0] - x, q[1] - z) < 2.4) || boulders.some((b) => Math.hypot(b.x - x, b.z - z) < (b.scale + s) * 1.5)) continue
    rock(x, z, s)
    for (let j = 0; j < 3; j++) { const b = rand() * TAU, d = s * (1.2 + rand()); if (rand() < 0.6) rock(x + Math.cos(b) * d, z + Math.sin(b) * d, s * (0.2 + rand() * 0.25)) }
  }
  for (const b of boulders) for (let j = 0; j < 9; j++) { const a = rand() * TAU, d = b.scale * (0.9 + rand() * 1.2); gravel.push([b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, 0.03 + rand() ** 2 * 0.12]) }
  for (let k = 0; k < 420; k++) { const a = rand() * TAU, d = 1.2 + rand() ** 1.4 * 11; gravel.push([TOP.x + Math.cos(a) * d, TOP.z + Math.sin(a) * d, 0.022 + rand() ** 3 * 0.09]) }
  return { ledges, solid, boulders, drifts, gravel: gravel.filter(([x, z], i) => away(x, z) > 1.1 && !nearFalls(x, z) && i % 10 < few * 10).map(([x, z, s]) => ({ x, z, y: heightAt(x, z) + s * 0.2, scale: s, rot: rand() * TAU, tilt: rand() * 2, tint: 0.75 + rand() * 0.45 })) }
}
export const pebble = () => boulder(35, 1)

// Snow banked up behind each rock, on the side the wind leaves alone: steep against the stone, then a long tail.
export function buildDrifts(rocks) {
  const s = new Snow(), rand = mulberry32(1801)
  s.floor = 0.05
  for (const [x, z, r] of [[TOP.x, TOP.z, 1.05], ...rocks]) {
    const n = bumps(Math.floor(rand() * 9000)), swing = (rand() - 0.5) * 0.4, c = Math.cos(swing), k = Math.sin(swing), ax = LEE[0] * c - LEE[1] * k, az = LEE[0] * k + LEE[1] * c
    const long = r * (3.2 + rand() * 1.4), wide = r * (1.0 + rand() * 0.25), high = r * (0.42 + rand() * 0.16)
    // Not where the ground drops away: it would hang down the cliff like a cloth.
    if ([0.25, 0.5, 0.75, 1].some((t) => slopeAt(x + ax * long * t, z + az * long * t) > 0.9)) continue
    s.grid(22, 12, (i, j) => {
      const w = j * 2 - 1, u = i, bend = (n(u * 2.2 + 3, 1) - 0.5) * r * 0.8, half = wide * (1 - u * 0.62), d = r * 0.25 + u * long, across = w * half + bend * u
      const px = x + ax * d - az * across, pz = z + az * d + ax * across, land = heightAt(px, pz)
      // A soft crest that leans to one side as it runs out.
      const crest = Math.max(0, 1 - Math.abs(w + (n(u * 3 + 9, 4) - 0.5) * 0.5) ** 1.8), lift = high * Math.min(1, u * 7 + 0.35) * (1 - u) ** 1.35 * crest * (0.82 + n(d * 1.8 + 5, across * 2 + 9) * 0.36)
      return [V(px, land + lift - 0.012, pz), V(px, land - 0.07, pz), [d, across]]
    })
  }
  const g = s.geometry(), thick = g.attributes.aThick
  for (let i = 0; i < thick.count; i++) thick.setX(i, thick.getX(i) * 1.8)
  return g
}
