import * as THREE from 'three'
import { distToPath, distToRiver, heightAt, mulberry32 } from '../../world/heightfield'
import { bumps, rounded, Snow, toEdges } from '../cabin/snow'
import { TAU, V } from '../shapes'
import { FALL, faceAt, foot, inFrame, lip, spot, SPLITS, waterAt, wide } from './place'

// Slabs of bedded rock, laid along the hillside's own contours in layers, so the cliff steps back in
// ledges but never leaves the ground that visitors bump into.
const MIDDLE = spot(0, 3), REACH = 21, DIP = [0.075, -0.045] // the beds tilt a little
const beds = (x, z, y) => y - (x - MIDDLE[0]) * DIP[0] - (z - MIDDLE[1]) * DIP[1]

// A block with worn corners and split faces, one metre each way.
export function slab(seed, detail = 2) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, rand = mulberry32(seed), v = V(0, 0, 0)
  const cuts = Array.from({ length: 7 }, () => { const a = rand() * TAU; return { n: V(Math.cos(a), (rand() - 0.5) * 0.9, Math.sin(a)).normalize(), d: 0.47 + rand() * 0.14 } })
  const waves = Array.from({ length: 5 }, () => [V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(11), rand() * 6])
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    v.multiplyScalar(0.5 / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) ** 0.86)
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.9) }
    v.multiplyScalar(1 + waves.reduce((s, [k, q]) => s + Math.sin(v.dot(k) + q), 0) * 0.02)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}
export const SLABS = 4

function layers() {
  const rand = mulberry32(1207), levels = []
  for (let y = foot.y - 1.4; y < 31;) { const roll = rand(), thick = roll < 0.42 ? 0.38 + rand() * 0.36 : roll < 0.82 ? 0.85 + rand() * 0.5 : 1.5 + rand() * 0.6; levels.push([y, thick]); y += thick }
  return levels
}

export function placeCliff() {
  const rand = mulberry32(417), slabs = Array.from({ length: SLABS }, () => []), snow = [], ledges = [], step = 0.7, n = Math.ceil((REACH * 2) / step)
  const field = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => { const x = MIDDLE[0] - REACH + i * step, z = MIDDLE[1] - REACH + j * step; return beds(x, z, heightAt(x, z)) }))
  const turn = new THREE.Quaternion(), tilt = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(-DIP[0], 1, -DIP[1]).normalize()), UP = V(0, 1, 0)
  for (const [low, thick] of layers()) {
    // Everywhere the ground passes through the middle of this bed.
    const level = low + thick * 0.55, points = []
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = field[j][i], b = field[j][i + 1], c = field[j + 1][i], x = MIDDLE[0] - REACH + i * step, z = MIDDLE[1] - REACH + j * step
      if (a > level !== b > level) points.push([x + (step * (level - a)) / (b - a), z])
      if (a > level !== c > level) points.push([x, z + (step * (level - a)) / (c - a)])
    }
    points.sort(() => rand() - 0.5)
    const laid = []
    for (const [x, z] of points) {
      if (Math.hypot(x - MIDDLE[0], z - MIDDLE[1]) > REACH - rand() * 5 || distToPath(x, z) < 3.4) continue
      const e = 1.3, gx = heightAt(x + e, z) - heightAt(x - e, z), gz = heightAt(x, z + e) - heightAt(x, z - e), slope = Math.hypot(gx, gz) / (2 * e)
      if (slope < (distToPath(x, z) < 9 ? 1.5 : 1.0)) continue
      const { s, d } = inFrame(x, z), h = lip.y - heightAt(x, z), inWater = Math.abs(s) < wide(h) + 0.2 && d > -1.2
      // Keep the channel above the lip and the pool below clear.
      if (!inWater && distToRiver(x, z) < 0.15) continue
      if (inWater && (h < 0.7 || h > FALL - 0.2)) continue
      if (rand() < 0.07) continue
      const long = (1.2 + rand() ** 1.5 * 2.6) * (0.68 + thick * 0.36)
      if (laid.some((q) => Math.hypot(q[0] - x, q[1] - z) < (q[2] + long) * 0.36)) continue
      laid.push([x, z, long])
      const ox = -gx / (slope * 2 * e), oz = -gz / (slope * 2 * e), juts = inWater ? 0.05 + rand() * 0.22 : 0.1 + rand() ** 1.5 * (0.6 + thick * 0.28)
      const y = low + thick / 2 + (x - MIDDLE[0]) * DIP[0] + (z - MIDDLE[1]) * DIP[1], yaw = Math.atan2(ox, oz) + (rand() - 0.5) * 0.28
      // Near the brow the hill levels off behind, and a deep block would poke back out of it.
      const buried = (deep) => [-0.4, 0, 0.4].every((k) => heightAt(x + ox * (juts - deep) + oz * k * long, z + oz * (juts - deep) - ox * k * long) > y + thick * 0.42)
      let deep = 1.7 + rand() * 0.7
      if (!buried(deep)) deep = 1.0
      if (!buried(deep)) continue
      turn.setFromAxisAngle(UP, yaw).premultiply(tilt)
      const at = V(x + ox * (juts - deep / 2), y + (rand() - 0.5) * 0.14, z + oz * (juts - deep / 2)), tone = 0.74 + rand() * 0.46
      slabs[Math.floor(rand() * SLABS)].push({ matrix: new THREE.Matrix4().compose(at, turn, V(long * 1.08, thick * (1.03 + rand() * 0.06), deep)), tone })
      // The part of its top that sticks out past the bed above holds the snow.
      const shelf = Math.min(2, 0.4 + juts * 0.8 + (thick / slope) * 0.75)
      const edge = V(x + ox * (juts - shelf / 2 - 0.03), y + thick * 0.51, z + oz * (juts - shelf / 2 - 0.03))
      if (!inWater && rand() < 0.86) snow.push(new THREE.Matrix4().compose(edge, turn, V(long * (0.9 + rand() * 0.12), 0.85 + rand() * 0.75, shelf)))
      ledges.push({ x: x + ox * juts, z: z + oz * juts, y: y - thick * 0.42, out: [ox, oz], long, s, d })
    }
  }
  return { slabs, snow, ledges }
}

// One pillow of snow a metre square, stretched over each ledge.
export function ledgeSnow() {
  const s = new Snow(), n = bumps(1301)
  s.floor = 0.02
  s.grid(12, 6, (i, j) => {
    const u = toEdges(i * 2 - 1), w = toEdges(j * 2 - 1), x = u * 0.5 * (1 + (n(w * 2 + 5, 2) - 0.5) * 0.14), z = w * 0.5 * (1 + (n(u * 4 + 9, 6) - 0.5) * 0.3)
    return [V(x, 0.02 + 0.3 * (0.5 + n(x * 4 + 3, z * 3 + 7) * 0.9) * rounded(u) * rounded(w, 4), z), V(x, -0.06, z), [x * 2, z]]
  })
  return s.geometry()
}

// Ice hangs in ranks from the ledges either side of the falls, thick and fused near the water and
// thinning into icicles further off.
export function buildColumns(ledges) {
  const s = new Snow(), rand = mulberry32(733)
  const hang = (top, long, r, lean) => {
    const sides = 9, rows = Math.max(5, Math.round(long * 3.2)), start = s.positions.length / 3, seed = rand() * 50
    for (let j = 0; j <= rows; j++) {
      const t = j / rows, wide_ = r * (1 - t ** 1.5) ** 0.9 * (0.5 + 0.5 * Math.min(1, t * 5)) * (0.85 + 0.3 * Math.abs(Math.sin(t * long * 2.7 + seed))) + 0.004
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * TAU, bulge = 1 + 0.2 * Math.sin(a * 3 + seed + t * 2)
        s.push(top.clone().add(V(Math.cos(a) * wide_ * bulge + lean[0] * t * long * 0.05, -t * long, Math.sin(a) * wide_ * bulge + lean[1] * t * long * 0.05)), top)
      }
    }
    for (let j = 0; j < rows; j++) for (let k = 0; k < sides; k++) { const a = start + j * sides + k, b = start + j * sides + ((k + 1) % sides); s.index.push(a, b, a + sides, b, b + sides, a + sides) }
  }
  for (const { x, z, y, out: o, long, s: side, d } of ledges) {
    const gap = Math.abs(side) - wide(lip.y - y), near = 1 - THREE.MathUtils.clamp((gap - 0.2) / 5.5, 0, 1)
    if (gap < -0.35 || near <= 0 || d < -1.5) continue
    const n = Math.round(long * (1.5 + near * 3.4))
    for (let k = 0; k < n; k++) {
      if (rand() > 0.35 + near * 0.65) continue
      const inset = -0.06 - rand() * 0.14, u = ((k + rand()) / n - 0.5) * long * 0.92, r = 0.03 + near ** 1.6 * (0.06 + rand() ** 1.4 * 0.3), length = (0.35 + rand() ** 1.5 * 1.5) * (0.4 + near * 2.4)
      hang(V(x + o[1] * u + o[0] * inset, y + 0.12, z - o[0] * u + o[1] * inset), Math.min(length, y - foot.y + 0.6), r, o)
    }
  }
  return s.geometry()
}

// The lip's shoulders: big blocks either side, holding the river in until it goes over.
export function shoulders() {
  return [[-3.6, -0.4, -1.0, 2.5, 2.3, 0.2], [3.7, -0.3, -1.1, 2.4, 2.1, -0.25], [-3.9, -2.9, -0.6, 2.2, 1.5, -0.1], [3.9, -3.1, -0.7, 2.6, 1.7, 0.15], [-3.3, 0.55, -2.5, 1.7, 1.4, 0.3], [3.5, 0.7, -2.7, 1.9, 1.5, -0.2]].map(([s, d, up, size, high, turn], i) => {
    const [x, z] = spot(s, d), yaw = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05 * (i % 3), Math.PI / 4 + turn + i, 0.06))
    return { matrix: new THREE.Matrix4().compose(V(x, lip.y + up, z), yaw, V(size, high, size * 0.9)), tone: 0.86 + (i % 3) * 0.12 }
  })
}

// Boulders: the ones that part the falling water, and two shouldering the lip.
export function fallsBoulders() {
  const list = SPLITS.map(([s, h, r], i) => {
    const [x, z] = spot(s, Math.max(faceAt(s, h), waterAt(h) - r * 0.75)); return { x, y: lip.y - h, z, scale: r * 1.25, rot: i * 2.1 + 0.6 }
  })
  for (const [s, d, up, scale] of [[1.15, -0.15, -0.42, 0.62], [-1.5, -0.3, -0.36, 0.5]]) { const [x, z] = spot(s, d); list.push({ x, y: lip.y + up, z, scale, rot: s * 2 }) }
  return list.map(({ x, y, z, scale, rot }) => ({ matrix: new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot * 0.3, rot, 0.2)), V(scale, scale * 0.95, scale)), tone: 0.95 }))
}
