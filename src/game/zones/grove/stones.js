import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightAt, mulberry32 } from '../../world/heightfield'
import { GROVE, groveStones } from '../../world/layout'
import { bumps, drape, Snow } from '../cabin/snow'
import { boulder } from '../Yard'

// The ring of old stones. Each is hewn from one of five shapes, then chipped, set leaning and sunk. They
// all go into one mesh, measured from the middle of the ring at sea level.
const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep
const SUNK = 0.6

// How wide and deep each shape is at `t`, from its foot, 0, to its top, 1, and how its top slopes with x.
const SHAPES = {
  blade: { wide: 0.5, deep: 0.25, at: (t) => 1 - 0.18 * t - 0.62 * smooth(t, 0.62, 1.02), top: (x) => x * 0.2 - Math.abs(x) * 0.18, twist: 0.12 },
  slab: { wide: 0.6, deep: 0.23, at: (t) => 0.86 + 0.16 * Math.sin(t * 2.7) - 0.16 * smooth(t, 0.86, 1), top: (x) => x * 0.42, twist: -0.06 },
  finger: { wide: 0.34, deep: 0.29, at: (t) => 1.1 - 0.42 * t - 0.2 * smooth(t, 0.84, 1), top: (x) => x * -0.35, twist: 0.4 },
  hunched: { wide: 0.6, deep: 0.33, at: (t) => 1.08 - 0.3 * t ** 1.6 - 0.24 * smooth(t, 0.8, 1), top: (x) => -Math.max(0, x) * 0.55, twist: 0.05, bite: true },
  stump: { wide: 0.56, deep: 0.29, at: (t) => 1.04 - 0.12 * t, top: (x) => x * 0.5, twist: -0.08, snapped: true },
}
const RING = ['slab', 'finger', 'blade', 'slab', 'hunched', 'blade', 'stump', 'hunched']
const LEANS = [[0.05, -0.05], [0.13, 0.03], [-0.07, 0.06], [0, 0], [0.06, -0.09], [-0.12, -0.04], [0.05, 0.08], [-0.05, 0.1]]

// Softens the creases where two sides of the block meet, so corners look weathered and not cut.
export function wear(g, soft = 0.8) {
  g.computeVertexNormals()
  // Points in the same place, to a tenth of a millimetre, are found by one number. Good for anything within 5 m of its middle.
  const p = g.attributes.position.array, m = g.attributes.normal.array, count = p.length / 3, first = new Map(), group = new Uint32Array(count), sums = new Float32Array(p.length), whole = (v) => Math.round(v * 1e4) + 5e4
  for (let i = 0; i < count; i++) {
    const key = (whole(p[i * 3]) * 1e5 + whole(p[i * 3 + 1])) * 1e5 + whole(p[i * 3 + 2])
    let k = first.get(key)
    if (k === undefined) first.set(key, k = i)
    group[i] = k
    for (let c = 0; c < 3; c++) sums[k * 3 + c] += m[i * 3 + c]
  }
  const v = V(), to = V()
  for (let i = 0; i < count; i++) v.fromArray(m, i * 3).lerp(to.fromArray(sums, group[i] * 3).normalize(), soft).normalize().toArray(m, i * 3)
}

// A stone standing upright with its foot at -SUNK. Remembers where each point was before it was leaned or
// felled, so its rock and carving move with it.
function hew(kind, tall, seed, { sunk = SUNK, mark = tall * 0.62, brokenFoot = false } = {}) {
  const s = SHAPES[kind], rand = mulberry32(seed), n = bumps(seed + 7), g = new THREE.BoxGeometry(1, 1, 1, 18, 40, 10), p = g.attributes.position, v = V()
  const edge = (a, k) => 1 + 0.06 * Math.sin(a * 2 + k) + 0.05 * Math.sin(a * 3 + k * 2.3)
  // Flakes struck off the corners leave shallow scoops. A few bigger ones come off the head.
  const flakes = Array.from({ length: 17 }, (_, k) => {
    const t = k < 5 ? 0.82 + rand() * 0.2 : 0.22 + rand() * 0.66, sx = rand() < 0.5 ? -1 : 1, sz = rand() < 0.5 ? -1 : 1, r = 0.13 + rand() ** 1.6 * 0.42, bite = 0.028 + rand() * 0.055 + (k < 5 ? 0.02 : 0)
    const out = V(sx * (0.5 + rand() * 0.6), (rand() - 0.3) * 0.7, sz * (0.5 + rand() * 0.5)).normalize()
    return { c: V(sx * s.wide * s.at(t) * 0.86, lerp(0, tall, t), sz * s.deep * s.at(t) * 0.86).addScaledVector(out, r - bite), r }
  })
  if (s.bite) flakes.push({ c: V(s.wide * 1.22, tall * 0.7, 0.05), r: 0.4 }, { c: V(-s.wide * 1.3, tall * 0.3, -0.1), r: 0.36 })
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 2, z = p.getZ(i) * 2
    const t = p.getY(i) + 0.5, a = Math.atan2(z, x), square = 1 / Math.max((Math.abs(x) ** 3.6 + Math.abs(z) ** 3.6) ** (1 / 3.6) / Math.max(Math.abs(x), Math.abs(z), 1e-4), 1e-4)
    const w = s.at(t) * edge(a, seed) * square
    x *= s.wide * w; z *= s.deep * (0.35 + 0.65 * s.at(t)) * edge(a, seed) * square
    // Its head slopes, and a snapped one ends in a rough break with a tall splinter at one side.
    const jag = (n(x * 5 + 3, z * 5 + 3) - 0.5) * 0.3 + (n(x * 13 + 3, z * 13 + 9) - 0.5) * 0.13 + 0.26 * Math.max(0, x / s.wide) ** 3
    const crown = s.snapped ? jag : (n(x * 3 + 3, z * 3 + 3) - 0.5) * 0.12, dip = brokenFoot ? (n(x * 5 + 8, z * 5 + 1) - 0.5) * 0.32 : 0
    let y = lerp(-sunk + dip, tall + s.top(x) + crown, t)
    // Beds in the rock stand out as low ledges, broken up by finer pitting.
    const bed = n(y * 3.1 + x * 0.5, seed) * 0.05 + (n(y * 8 + x * 1.3, a * 1.2 + 9) - 0.5) * 0.035 + (n(x * 7 + z * 9 + 5, y * 7) - 0.5) * 0.03, l = Math.hypot(x, z) || 1
    v.set(x + (x / l) * bed, y, z + (z / l) * bed)
    for (const { c, r } of flakes) { const d = v.distanceTo(c); if (d < r) v.sub(c).multiplyScalar(r / Math.max(d, 0.01)).add(c) }
    p.setXYZ(i, v.x, v.y, v.z)
  }
  wear(g)
  const face = []
  for (let i = 0; i < p.count; i++) face.push(p.getX(i) / 0.66 + 0.5, (p.getY(i) - mark) / 0.99 + 0.5)
  g.setAttribute('aRest', p.clone())
  g.setAttribute('aRestN', g.attributes.normal.clone())
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 2))
  g.deleteAttribute('uv')
  // A slow twist up its length, then it's one with the stone's own frame.
  for (let i = 0; i < p.count; i++) { const q = s.twist * (p.getY(i) / tall), c = Math.cos(q), k = Math.sin(q), x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * c + z * k, p.getY(i), z * c - x * k) }
  wear(g)
  return g
}

// The highest point of some triangles over any (x, z), found through a grid of which triangle lies where.
export function heightOf(p, triangles, box) {
  const N = 28, cells = Array.from({ length: N * N }, () => []), w = box.max.x - box.min.x || 1, d = box.max.z - box.min.z || 1
  const cell = (v, low, size) => Math.min(N - 1, Math.max(0, Math.floor(((v - low) / size) * N)))
  for (let i = 0; i < triangles.length; i += 3) {
    const t = [0, 1, 2].flatMap((k) => [p.getX(triangles[i + k]), p.getY(triangles[i + k]), p.getZ(triangles[i + k])])
    const i0 = cell(Math.min(t[0], t[3], t[6]), box.min.x, w), i1 = cell(Math.max(t[0], t[3], t[6]), box.min.x, w), j0 = cell(Math.min(t[2], t[5], t[8]), box.min.z, d), j1 = cell(Math.max(t[2], t[5], t[8]), box.min.z, d)
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) cells[a * N + b].push(t)
  }
  return (x, z) => {
    let best = -Infinity
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of cells[cell(x, box.min.x, w) * N + cell(z, box.min.z, d)]) {
      const area = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      if (Math.abs(area) < 1e-10) continue
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / area, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / area
      if (u >= 0 && v >= 0 && u + v <= 1) best = Math.max(best, u * ay + v * by + (1 - u - v) * cy)
    }
    return best
  }
}

// Snow lying on whatever part of a stone faces the sky, found by dropping points on to it.
export function capOn(s, g, frame, { above, depth, columns = 14, rows = 9, seed }) {
  const p = g.attributes.position, index = g.index.array, box = new THREE.Box3(), at = V(), keep = []
  for (let i = 0; i < p.count; i++) if (at.fromBufferAttribute(p, i).y > above) box.expandByPoint(at)
  for (let i = 0; i < index.length; i += 3) if (Math.max(p.getY(index[i]), p.getY(index[i + 1]), p.getY(index[i + 2])) > above - 0.1) keep.push(index[i], index[i + 1], index[i + 2])
  const heightOver = heightOf(p, keep, box)
  const middle = box.getCenter(V()), half = box.getSize(V()).multiplyScalar(0.47), start = s.thick.length
  s.frame = frame
  drape(s, {
    columns, rows, depth, seed,
    place: (u, w) => {
      const a = u * 2 - 1, inside = 1 / Math.max(1, (Math.abs(a) ** 3 + Math.abs(w) ** 3) ** (1 / 3))
      for (let pull = inside; pull > 0.1; pull *= 0.93) {
        const x = middle.x + a * pull * half.x, z = middle.z + w * pull * half.z
        const y = heightOver(x, z)
        if (y > above) return { point: V(x, y, z), up: V(a * 0.12, 1, w * 0.12).normalize(), uv: [x, z + Math.sign(w) * (box.max.y - y) * 0.5] }
      }
      return { point: middle.clone().setY(above), up: V(0, 1, 0), uv: [0, 0] }
    },
  })
  for (let i = start; i < s.thick.length; i++) s.thick[i] *= 2.4 // small and packed, so it shouldn't glow blue
  s.frame = new THREE.Matrix4()
}

export function buildStones() {
  const parts = [], s = new Snow(), pebbles = [], rand = mulberry32(601), colliders = [], lumps = [boulder(7, 1), boulder(21, 1), boulder(35, 1)]
  const settle = (g, frame, i, glyph) => {
    const q = g.clone().applyMatrix4(frame), p = q.attributes.position, up = [], id = []
    for (let k = 0; k < p.count; k++) { up.push(p.getY(k) - heightAt(p.getX(k) + GROVE.x, p.getZ(k) + GROVE.z)); id.push(i + (glyph ? 0 : 0.5)) }
    q.setAttribute('aUp', new THREE.Float32BufferAttribute(up, 1))
    q.setAttribute('aStone', new THREE.Float32BufferAttribute(id, 1))
    parts.push(q)
  }
  const turned = (x, z, yaw, y = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x - GROVE.x, heightAt(x, z) + y, z - GROVE.z)

  for (const { i, a, x, z, high } of groveStones) {
    const inward = Math.atan2(-Math.cos(a), -Math.sin(a)), kind = RING[i], y = heightAt(x, z)
    if (i === GROVE.fallen) {
      // It went over backwards long ago, and the turf has been climbing its sides since.
      const long = 2.55, g = hew(kind, long, 610 + i, { sunk: 0.15 }), yaw = inward - 0.45
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + 0.075, 0.1, 0, 'YXZ')).multiply(new THREE.Matrix4().makeTranslation(0, -long / 2, 0)))
      const frame = turned(x, z, yaw, 0.13)
      settle(g, frame, i, true)
      capOn(s, g, frame, { above: 0.02, depth: 0.14, columns: 16, rows: 22, seed: 640 + i })
      colliders.push({ box: [0.6, 0.3, 1.3], at: [x, y + 0.15, z], turn: yaw })
    } else {
      const tall = i === GROVE.broken ? 1.12 : high, g = hew(kind, tall, 610 + i * 3, { mark: i === GROVE.broken ? 0.86 : tall * 0.6 }), [lx, lz] = LEANS[i]
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lx, 0, lz)))
      const frame = turned(x, z, inward + (rand() - 0.5) * 0.24)
      settle(g, frame, i, true)
      capOn(s, g, frame, { above: tall - (kind === 'blade' ? 0.42 : 0.34), depth: 0.15, seed: 640 + i })
      colliders.push({ round: [tall / 2, 0.5], at: [x, y + tall / 2, z] })
      if (i === GROVE.broken) {
        // Its top half lies where it dropped.
        const piece = hew('blade', 0.95, 677, { sunk: 0, brokenFoot: true }), px = x + Math.cos(a + 1.25) * 1.25, pz = z + Math.sin(a + 1.25) * 1.25, yaw = inward + 1.0
        piece.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2 + 0.2, 0.28, 0, 'YXZ')).multiply(new THREE.Matrix4().makeTranslation(0, -0.48, 0)))
        const lying = turned(px, pz, yaw, 0.08)
        settle(piece, lying, i, false)
        capOn(s, piece, lying, { above: 0.08, depth: 0.12, columns: 12, rows: 12, seed: 661 })
        colliders.push({ box: [0.42, 0.28, 0.5], at: [px, heightAt(px, pz) + 0.12, pz], turn: yaw })
      }
    }
    // Packing stones round the foot, and chips scattered further out.
    for (let k = 0; k < 11; k++) {
      const near = k < 6, b = (k / 6) * Math.PI * 2 + rand(), r = near ? 0.5 + rand() * 0.22 : 0.85 + rand() * 0.9, size = near ? 0.09 + rand() * 0.12 : 0.035 + rand() * 0.06, long = i === GROVE.fallen && near ? 1.35 : 1
      const px = x + Math.cos(b) * r * long, pz = z + Math.sin(b) * r * long
      pebbles.push(lumps[k % 3].clone().applyMatrix4(new THREE.Matrix4().compose(V(px - GROVE.x, heightAt(px, pz) + size * (near ? 0.02 : 0.1), pz - GROVE.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(), rand() * 6, rand())), V(size * 1.25, size * 0.9, size))))
    }
  }
  return { parts: { stones: mergeGeometries(parts), pebbles: mergeGeometries(pebbles), snow: s.geometry() }, colliders }
}
