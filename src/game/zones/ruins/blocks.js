import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { bumps } from '../cabin/snow'
import { wear } from '../grove/stones'

// Cut and turned stone for the temple. Every piece starts out as the mason left it, and then the edges
// are rounded off, flakes are knocked out of them, and an end may be broken away.
const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp
const TAU = Math.PI * 2, TILE = 1.15 // metres the rock texture repeats over

// Scoops `flakes` out of the stone, each a ball at `c`. Points only ever move inward, against `out`.
const from = V()
function flaked(v, flakes) {
  for (const { c, r, out } of flakes) {
    const along = from.subVectors(v, c).dot(out), aside = from.lengthSq() - along * along
    if (aside >= r * r) continue
    const move = -Math.sqrt(r * r - aside) - along
    if (move < 0) v.addScaledVector(out, move)
  }
}
// A rough break: big steps with finer teeth on them.
export const jagged = (seed, deep) => { const n = bumps(seed); return (a, b) => deep * ((n(a * 2.6 + 3, b * 2.6 + 8) - 0.5) * 1.3 + (n(a * 7 + 1, b * 7 + 5) - 0.5) * 0.55 + (n(a * 17, b * 17 + 2) - 0.5) * 0.22) }

// A squared block, centred. `rows` gives it mouldings, as [height from -1 to 1, how far it stands out], and
// `right` and `left` are breaks for its ends, as functions of (y, z).
export function block([w, h, d], { seed = 1, bevel = 0.03, step = 0.3, chips = 5, rows, right, left, rough = 0.012, open = false } = {}) {
  const rand = mulberry32(seed), n = bumps(seed + 5), half = [w / 2, h / 2, d / 2], b = Math.min(bevel, h * 0.3, d * 0.3)
  const fine = right || left ? 0.17 : step, segs = [w, h, d].map((v, k) => (k === 1 && rows ? rows.length - 1 : clamp(Math.round(v / (k === 0 ? step : fine)), 1, 16) + 2))
  const g = new THREE.BoxGeometry(1, 1, 1, ...segs), p = g.attributes.position, v = V()
  // Grid lines go to the bevels first, and the rest are shared out between them.
  const line = (t, k) => { const i = Math.round((t + 0.5) * segs[k]), m = half[k]; return i === 0 ? -m : i === segs[k] ? m : (m - b) * (((i - 1) / (segs[k] - 2)) * 2 - 1) }
  const flakes = Array.from({ length: chips }, () => {
    const s = [0, 1, 2].map(() => (rand() < 0.5 ? -1 : 1)), along = Math.floor(rand() * 3), at = s.map((q, k) => (k === along ? (rand() * 2 - 1) * half[k] : q * half[k])), r = 0.06 + rand() ** 2 * 0.24
    const out = V(...s.map((q, k) => (k === along ? 0 : q))).normalize()
    return { c: V(...at).addScaledVector(out, r * (0.66 + rand() * 0.24)), r, out }
  })
  const rest = []
  for (let i = 0; i < p.count; i++) {
    const row = rows?.[Math.round((p.getY(i) + 0.5) * segs[1])], out = row ? row[1] : 0
    const q = [line(p.getX(i), 0), row ? row[0] * half[1] : line(p.getY(i), 1), line(p.getZ(i), 2)]
    v.set(...q)
    // Pulled in to a rounded edge.
    const inner = q.map((c, k) => clamp(c, -(half[k] - b), half[k] - b)), off = V(q[0] - inner[0], q[1] - inner[1], q[2] - inner[2]), l = off.length()
    if (l > b) v.set(...inner).addScaledVector(off, b / l)
    v.x += Math.sign(q[0]) * (Math.abs(q[0]) > half[0] - 0.01 ? out : 0); v.z += Math.sign(q[2]) * (Math.abs(q[2]) > half[2] - 0.01 ? out : 0)
    if (right && v.x > 0) v.x *= 1 + right(v.y, v.z) / half[0]
    if (left && v.x < 0) v.x *= 1 + left(v.y, v.z) / half[0]
    const lump = (n(v.x * 2.1 + v.y * 1.7 + 9, v.z * 2.1 + v.y * 1.3 + 4) - 0.5) * rough * 2
    v.addScaledVector(off.normalize(), lump)
    flaked(v, flakes)
    p.setXYZ(i, v.x, v.y, v.z)
    rest.push(v.x, v.y, v.z)
  }
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 3))
  g.setAttribute('aRestN', new THREE.Float32BufferAttribute(new THREE.BoxGeometry(1, 1, 1, ...segs).attributes.normal.array, 3))
  wear(g, 0.45)
  // `open` leaves out the underside, where nobody can look.
  if (open) {
    const index = g.index.array, keep = []
    for (let i = 0; i < index.length; i += 3) if (![0, 1, 2].every((k) => rest[index[i + k] * 3 + 1] < -half[1] * 0.8)) keep.push(index[i], index[i + 1], index[i + 2])
    g.setIndex(keep)
  }
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(new Float32Array(p.count).fill(0.88 + rand() * 0.24), 1))
  return g
}

// Turned stone. `rows` runs up the outside as [radius, height, { flute, leaf, sharp, shade, cap }]. `flute` is how
// deep its grooves are cut, `leaf` how far carved leaves stand out, and `sharp` starts a new edge. `snap`
// breaks everything above its `from` with a jagged top.
export function turned(rows, { seed = 1, around = 96, flutes = 20, leaves = 16, chips = 6, snap, rough = 0.01 } = {}) {
  const rand = mulberry32(seed), n = bumps(seed + 3), list = rows.flatMap(([r, y, o = {}]) => (o.sharp ? [{ r, y, ...o, cap: o.sharp === 'cap' ? !o.cap : o.cap }, { r, y, ...o }] : [{ r, y, ...o }]))
  const wide = Math.max(...rows.map((k) => k[0])), low = Math.min(...rows.map((k) => k[1])), high = Math.max(...rows.map((k) => k[1]))
  const flakes = Array.from({ length: chips }, () => {
    const a = rand() * TAU, r = 0.07 + rand() ** 2 * 0.2, y = rand() < 0.6 ? (rand() < 0.5 ? low : high) : low + rand() * (high - low)
    return { c: V(Math.cos(a) * (wide + r * 0.8), y, Math.sin(a) * (wide + r * 0.8)), r, out: V(Math.cos(a), 0, Math.sin(a)) }
  })
  const position = [], rest = [], restN = [], shade = [], index = [], v = V(), tiles = Math.max(1, Math.round((TAU * wide) / TILE)) * TILE, tone = 0.9 + rand() * 0.2
  list.forEach(({ r, y, flute = 0, leaf = 0, shade: dark = 1, cap = false }) => {
    for (let k = 0; k <= around; k++) {
      const a = ((k % around) / around) * TAU, groove = Math.sin(((((a * flutes) / TAU) % 1 + 1) % 1) * Math.PI) ** 0.75
      const petal = Math.abs(Math.cos((a * leaves) / 2)) ** 0.6, vein = Math.abs(Math.cos((a * leaves) / 2)) > 0.985 ? 0.5 : 0
      const out = r * (1 - flute * groove) + leaf * (petal - 0.55 - vein * 0.4) + (r > 0.02 ? (n(Math.cos(a) * 1.6 + 4, Math.sin(a) * 1.6 + y * 1.8 + 6) - 0.5) * rough * 2 : 0)
      v.set(Math.cos(a) * out, y, Math.sin(a) * out)
      if (snap && y > snap.from) v.y += snap.jag(v.x, v.z) * ((y - snap.from) / (high - snap.from))
      flaked(v, flakes)
      position.push(v.x, v.y, v.z)
      rest.push(...(cap ? [v.x, v.y, v.z] : [(k / around) * tiles, v.y, 0]))
      restN.push(...(cap ? [0, 1, 0] : [0, 0, 1]))
      shade.push(tone * dark * (1 - Math.min(1, flute * 7) * groove * 0.34) * (leaf ? 0.62 + 0.38 * petal : 1))
    }
  })
  for (let i = 0; i < list.length - 1; i++) {
    if (list[i].r === list[i + 1].r && list[i].y === list[i + 1].y) continue
    for (let k = 0; k < around; k++) { const a = i * (around + 1) + k, b = a + around + 1; index.push(a, b, a + 1, b, b + 1, a + 1) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 3))
  g.setAttribute('aRestN', new THREE.Float32BufferAttribute(restN, 3))
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1))
  // The seam down its back, and each edge, are blended a little so they read as worn.
  wear(g, 0.4)
  return g
}
