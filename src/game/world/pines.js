import * as THREE from 'three'
import { mulberry32 } from './heightfield'
import { BARK, NEEDLES, shade, tint, TreeMesh, UP, V } from './trees'

// Pines built from solid, layered boughs. Every bough is a drooping sheet of needles folded over a
// ridge, a darker sheet beneath it, two side sprays, and a pad of snow with real thickness on top.
// `coat` tells the shader what each part is.
const UNDER = 0, TOP = 1, PAD = 2, SOLID = 3

class PineMesh extends TreeMesh {
  coats = []; drops = []

  put(p, n, c, tile, s, t, flex, beat, coat, drop = null) {
    this.coats.push(coat)
    this.drops.push(drop?.x ?? 0, drop?.y ?? 0, drop?.z ?? 0)
    return this.vertex(p, n, c, tile, s, t, flex, beat)
  }
  trunk(points, radii, color, sides) {
    const before = this.positions.length
    this.tube(points, radii, color, sides)
    for (let i = before / 3; i < this.positions.length / 3; i++) { this.coats.push(SOLID); this.drops.push(0, 0, 0) }
  }
  quads(start, rows, cols, flip = false) {
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = start + i * (cols + 1) + j, b = a + cols + 1
      this.indices.push(...(flip ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, a + 1, b + 1, b]))
    }
  }
  geometry() {
    const g = super.geometry()
    g.setAttribute('aCoat', new THREE.Float32BufferAttribute(this.coats, 1))
    g.setAttribute('aDrop', new THREE.Float32BufferAttribute(this.drops, 3))
    g.computeBoundingSphere()
    return g
  }
}

// One bough. `s` runs from the trunk to the tip.
function bough(m, rand, from, out, length, { rise, droop, wide, light, snow, detail }) {
  const side = V(-out.z, 0, out.x), beat = rand(), rows = detail > 1 ? 4 : 2
  const spine = (s) => from.clone().addScaledVector(out, length * s * (1 - droop * s * 0.25)).addScaledVector(UP, length * (rise * s - droop * s * s))
  const half = (length * wide) / 2, fold = length * 0.13
  const outward = (p) => V(p.x, 0, p.z).normalize()

  const sheet = (coat, lower, scale, bright, cols, turn = 0, reach = [0, 1]) => {
    const start = m.positions.length / 3
    const c = Math.cos(turn), sn = Math.sin(turn), dir = out.clone().multiplyScalar(c).addScaledVector(side, sn), across = side.clone().multiplyScalar(c).addScaledVector(out, -sn)
    for (let i = 0; i <= rows; i++) {
      const a = i / rows, s = reach[0] + (reach[1] - reach[0]) * a
      const mid = turn ? spine(reach[0]).addScaledVector(dir, length * (reach[1] - reach[0]) * a).addScaledVector(UP, -length * 0.16 * a * a) : spine(s)
      for (let j = 0; j <= cols; j++) {
        const e = (j / cols) * 2 - 1
        const p = mid.clone().addScaledVector(across, e * half * scale).addScaledVector(UP, -Math.abs(e) * fold - lower * length * (1 - a * 0.7))
        const n = coat === TOP ? UP.clone().multiplyScalar(0.8).addScaledVector(across, e * 0.45).addScaledVector(outward(p), 0.35) : outward(p).multiplyScalar(0.55).addScaledVector(UP, -0.7)
        // Little light reaches the inside of the tree.
        const glow = bright * light * (0.42 + s * 0.68)
        m.put(p, n.normalize(), shade(glow), NEEDLES, 0.02 + (j / cols) * 0.96, 0.985 - a * 0.97, 0.15 + s * 0.85, beat, coat)
      }
    }
    m.quads(start, rows, cols)
  }
  sheet(TOP, 0, 1, 1.08, 2)
  sheet(UNDER, 0.09, 0.86, 0.34, detail > 1 ? 2 : 1)
  if (detail > 1) for (const t of [-0.75, 0.75]) sheet(TOP, 0.03, 0.55, 0.9, 1, t, [0.3, 0.82])

  if (rand() > snow) return
  // Snow sits along the middle of the bough, thickest past halfway where the needles are densest.
  const start = m.positions.length / 3, steps = detail > 1 ? 4 : 2, begin = 0.12 + rand() * 0.1, end = 0.84 + rand() * 0.12
  for (let i = 0; i <= steps; i++) {
    const a = i / steps, s = begin + (end - begin) * a, belly = Math.sin(Math.PI * (0.1 + a * 0.85)) ** 0.7
    const w = half * 0.7 * belly * (0.6 + rand() * 0.75), tall = length * 0.085 * belly * (0.45 + rand() * 1.1) + 0.03
    const mid = spine(s), slip = (rand() - 0.5) * half * 0.45
    for (const e of [-1, 0, 1]) {
      const p = mid.clone().addScaledVector(side, e * w + slip).addScaledVector(UP, -Math.abs(e) * fold * 0.72 * (w / half) + (e ? 0.015 : tall))
      const n = UP.clone().addScaledVector(side, e * 0.85).addScaledVector(out, i === steps ? 0.7 : 0).normalize()
      m.put(p, n, shade(1), BARK, 0.5, 0.5, 0.15 + s * 0.85, beat, PAD, V(0, (e ? 0.05 : tall + 0.08), 0))
    }
  }
  m.quads(start, steps, 2)
}

const SHAPES = [
  // Tall, narrow spruce.
  { height: 12.5, reach: 2.5, low: 1.3, layers: 15, per: 8, power: 0.9, rise: 0.1, droop: 0.42, wide: 0.6, snow: 0.85, lean: 0.25 },
  // Broad, full fir with skirts near the ground.
  { height: 10, reach: 3.9, low: 0.8, layers: 13, per: 10, power: 0.8, rise: 0.16, droop: 0.4, wide: 0.52, snow: 0.9, lean: 0.3 },
  // Medium, dense and even.
  { height: 8, reach: 2.7, low: 0.7, layers: 12, per: 9, power: 0.95, rise: 0.22, droop: 0.38, wide: 0.6, snow: 0.85, lean: 0.2 },
  // Old and weathered: bare trunk low down, uneven gaps, a lean.
  { height: 13, reach: 3.5, low: 4.2, layers: 11, per: 7, power: 0.62, rise: 0.14, droop: 0.34, wide: 0.6, snow: 0.7, lean: 1.1, ragged: 0.3 },
  // Young tree bowed under its load.
  { height: 4.6, reach: 1.7, low: 0.35, layers: 9, per: 8, power: 0.9, rise: 0.06, droop: 0.55, wide: 0.7, snow: 1, lean: 0.5 },
]

const frame = (shape, rand) => {
  const lean = V(rand() - 0.5, 0, rand() - 0.5).normalize().multiplyScalar(shape.lean)
  return { lean, at: (y) => V(0, y, 0).addScaledVector(lean, (y / shape.height) ** 2) }
}

function pine(shape, seed, detail) {
  const rand = mulberry32(seed), m = new PineMesh(), { height, reach, low, power, ragged = 0 } = shape
  const { at } = frame(shape, rand)
  const cuts = detail > 1 ? 7 : 3, thick = height * 0.026
  m.trunk(Array.from({ length: cuts + 1 }, (_, i) => at((i / cuts) * height)), Array.from({ length: cuts + 1 }, (_, i) => thick * (1 - i / cuts) ** 0.8 + 0.02 + (i ? 0 : thick * 0.35)), tint('#8a6a52', 1.1), detail > 1 ? 8 : 5)
  if (detail > 1 && shape.low > 2) {
    // Dead stubs below the living branches.
    for (let y = 1.5; y < low; y += 0.55) {
      const a = rand() * 6.28, d = V(Math.cos(a), 0.1 - rand() * 0.4, Math.sin(a))
      m.trunk([at(y), at(y).addScaledVector(d, 0.4 + rand() * 0.8)], [0.045, 0.01], tint('#6d5848'), 4)
    }
  }
  const layers = detail > 1 ? shape.layers : Math.ceil(shape.layers * 0.62), per = detail > 1 ? shape.per : Math.max(5, Math.round(shape.per * 0.62))
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1), y = low + (height * 0.965 - low) * t ** 0.92
    const length = (reach * (1 - t) ** power + 0.28) * (0.92 + (l % 2) * 0.12)
    const count = Math.max(4, Math.round(per * (1 - t * 0.35)))
    for (let b = 0; b < count; b++) {
      if (rand() < ragged) continue
      const angle = (b / count) * Math.PI * 2 + l * 2.4 + (rand() - 0.5) * 0.45, long = length * (0.8 + rand() * 0.36)
      bough(m, rand, at(y + (rand() - 0.5) * 0.24), V(Math.cos(angle), 0, Math.sin(angle)), long, {
        rise: shape.rise + t * 0.45, droop: shape.droop * (1.15 - t * 0.6) + (rand() - 0.5) * 0.1, wide: shape.wide * (detail > 1 ? 1 : 1.6), light: 0.74 + t * 0.4, snow: shape.snow, detail,
      })
    }
  }
  return m.geometry()
}

// Far away only the silhouette counts: ragged skirts, pale above and dark beneath.
function farPine(shape, seed) {
  const rand = mulberry32(seed), m = new PineMesh(), { height, reach, low, power } = shape, { at } = frame(shape, rand)
  m.trunk([at(0), at(low + 1)], [height * 0.03, height * 0.024], tint('#5e4a3c'), 4)
  const tiers = Math.round(Math.max(4, shape.layers * 0.48)), sides = 7
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, y = low + (height - low) * t, tall = ((height - low) / tiers) * 1.7, r = reach * (1 - t) ** power * 0.95 + 0.15
    const start = m.positions.length / 3, turn = rand() * 6
    for (let i = 0; i <= sides * 2; i++) {
      const j = i % (sides * 2), a = turn + (j / (sides * 2)) * Math.PI * 2, tooth = j % 2 ? 0.68 : 1
      const p = at(y).add(V(Math.cos(a) * r * tooth, j % 2 ? 0.12 * tall : -0.1 * tall, Math.sin(a) * r * tooth)), out = V(Math.cos(a), 0, Math.sin(a))
      m.put(p, out.clone().addScaledVector(UP, 0.75).normalize(), tint(j % 2 ? '#3a7046' : '#5b9258', 0.95 + t * 0.35), BARK, 0.5, 0.5, 0, 0.5, SOLID)
    }
    const top = m.put(at(Math.min(height, y + tall)), UP.clone(), tint('#3f7a49', 0.95 + t * 0.35), BARK, 0.5, 0.5, 0, 0.5, SOLID)
    const under = m.put(at(y + tall * 0.2), UP.clone().negate(), tint('#24402b'), BARK, 0.5, 0.5, 0, 0.5, UNDER)
    for (let i = 0; i < sides * 2; i++) { m.indices.push(start + i + 1, start + i, top); m.indices.push(start + i, start + i + 1, under) }
  }
  return m.geometry()
}

// Five kinds, each at three levels of detail, near to far.
export const buildPines = (dense) => SHAPES.map((shape, i) => [pine(shape, 300 + i, dense ? 2 : 1), pine(shape, 300 + i, 1), farPine(shape, 300 + i)])

// How often each kind turns up, and how wide it is to walk into: not just the trunk but the dense
// middle of its lowest boughs, so nobody can stand inside one.
export const PINE_MIX = [0.26, 0.22, 0.24, 0.12, 0.16]
const GIRTH = [0.95, 1.35, 1.0, 0.6, 0.75]
export function pineKind(item) {
  let roll = Math.abs(Math.sin(item.x * 12.9898 + item.z * 78.233) * 43758.5453) % 1, k = 0
  while (k < PINE_MIX.length - 1 && roll > PINE_MIX[k]) roll -= PINE_MIX[k++]
  return item.kind ?? k
}
export const pineGirth = (item) => GIRTH[pineKind(item)] * item.scale
