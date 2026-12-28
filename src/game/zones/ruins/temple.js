import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { isTouchDevice } from '../../../lib/device'
import { heightAt, mulberry32, RUINS_GROUND } from '../../world/heightfield'
import { RUINS, templeSlabs } from '../../world/layout'
import { buildCap, hangIcicles, Snow, straightEdge } from '../cabin/snow'
import { capOn } from '../grove/stones'
import { boulder } from '../Yard'
import { block, jagged, turned } from './blocks'

// The ruined temple, measured from the middle of its floor at sea level. Everything of stone goes into one
// mesh, and the snow and ice that winter brings go into two more.
const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = THREE.MathUtils.lerp, TAU = Math.PI * 2
const { x0, x1, z0, z1, steps, altar } = RUINS, F = RUINS_GROUND + RUINS.floor
const ground = (x, z) => heightAt(x + RUINS.x, z + RUINS.z)
const AROUND = isTouchDevice() ? 60 : 80 // points round a column: a multiple of its 20 flutes
const PLINTH = 0.24, TORUS = 0.2, FOOT = PLINTH + TORUS, WHOLE = 4.9, NECK = 0.62, ABACUS = 0.2
export const TOP = F + FOOT + WHOLE + NECK + ABACUS // where beams rest
// Columns swell a little on their way up, and narrow toward the top.
export const shaftRadius = (y) => 0.52 - 0.075 * (y / WHOLE) ** 1.5 + 0.012 * Math.sin((y / WHOLE) * Math.PI)
const at = (x, y, z, turn = 0, tilt = 0, roll = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(roll, turn, tilt, 'YXZ')).setPosition(x, y, z)

const FLUTE = 0.085
// `hidden` ones are stacked, so the middle of each end is left out.
function drum(y, long, seed, snap, hidden = false) {
  const a = shaftRadius(y), b = shaftRadius(y + long), lip = 0.018, dark = { flute: FLUTE, shade: 0.55 }, on = (t) => [lerp(a, b, t), long * t, { flute: FLUTE }]
  const rows = [[hidden ? a * 0.8 : 0, 0, { cap: true }], [a - lip, 0, { ...dark, sharp: 'cap' }], [a, lip, { flute: FLUTE }], ...(snap ? [0.2, 0.4, 0.6, 0.8] : [0.33, 0.67]).map(on), [b, long - lip, { flute: FLUTE }], [b - lip, long, { ...dark, sharp: 'cap', cap: true }]]
  const inner = (snap ? [0.86, 0.7, 0.54, 0.38, 0.2, 0] : hidden ? [0.8] : [0]).map((k) => [b * k, long, { cap: true }])
  return turned([...rows, ...inner], { seed, around: AROUND, chips: 9, snap: snap && { from: long * 0.4, jag: jagged(seed, snap) } })
}
const base = (seed) => turned([
  [0.4, 0, {}], [0.6, 0.0, { shade: 0.6 }], [0.655, 0.035, {}], [0.668, 0.075, {}], [0.64, 0.115, {}], [0.6, 0.128, { shade: 0.6 }], [0.575, 0.145, { shade: 0.75 }], [0.59, 0.17, {}], [0.57, 0.196, {}], [0.5, TORUS, { sharp: 'cap', cap: true }], [0.3, TORUS, { cap: true }], [0, TORUS, { cap: true }],
], { seed, around: 48, flutes: 1, chips: 4 })
// Two rings of leaves under a square slab.
const capital = (seed) => {
  const r = shaftRadius(WHOLE)
  return turned([
    [0, 0, { cap: true }], [r - 0.02, 0, { shade: 0.55, sharp: 'cap' }], [r + 0.035, 0.02, {}], [r + 0.045, 0.045, {}], [r + 0.02, 0.07, { shade: 0.6 }],
    [r, 0.085, { leaf: 0.01, shade: 0.7 }], [r + 0.012, 0.15, { leaf: 0.045 }], [r + 0.035, 0.22, { leaf: 0.06 }], [r + 0.075, 0.27, { leaf: 0.075 }], [r + 0.085, 0.3, { leaf: 0.06 }], [r + 0.04, 0.31, { shade: 0.6, leaf: 0.02 }],
    [r + 0.04, 0.36, { leaf: 0.035 }], [r + 0.08, 0.44, { leaf: 0.055 }], [r + 0.15, 0.52, { leaf: 0.065 }], [r + 0.2, 0.565, { leaf: 0.04 }], [r + 0.17, 0.59, { shade: 0.7 }], [r + 0.15, NECK, { shade: 0.6, sharp: 'cap', cap: true }], [0, NECK, { cap: true }],
  ], { seed, around: isTouchDevice() ? 64 : 96, leaves: 16, chips: 6 })
}

const MOULD = { // [height from -1 to 1, how far it stands out]
  beam: [[-1, 0], [-0.94, 0], [-0.3, 0], [-0.26, 0.03], [0.5, 0.03], [0.56, 0.065], [0.7, 0.08], [0.78, 0.1], [0.94, 0.1], [1, 0.085]],
  cornice: [[-1, 0], [-0.55, 0], [-0.5, 0.05], [-0.3, 0.06], [-0.24, 0.17], [0.3, 0.2], [0.42, 0.25], [0.9, 0.28], [1, 0.26]],
  slab: [[-1, -0.06], [-0.6, -0.03], [-0.35, 0.0], [0.7, 0.01], [1, 0]],
  body: [[-1, 0.1], [-0.86, 0.1], [-0.76, 0.06], [-0.66, 0.015], [-0.6, 0], [-0.2, 0], [0.3, 0], [0.62, 0], [0.7, 0.02], [0.8, 0.07], [0.88, 0.1], [1, 0.1]],
}

export function buildTemple() {
  const parts = [], snowy = new Snow(), caps = [], colliders = [], edges = [], rand = mulberry32(911)
  let count = 0
  // `floor` measures height from the temple's floor. Slabs and steps say how damp they are with `up`.
  const settle = (g, frame, { up = 'floor', mark = false } = {}) => {
    const q = g.clone().applyMatrix4(frame), p = q.attributes.position, ups = [], ids = [], face = [], rest = g.attributes.aRest, id = mark ? 0 : (++count % 7) + 1.5
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k)
      ups.push(up === 'floor' ? y - F : up === 'ground' ? y - ground(p.getX(k), p.getZ(k)) : up + (y - F) * 2)
      ids.push(id)
      face.push(rest.getX(k) / 0.52 + 0.5, (rest.getY(k) + 0.02) / 0.78 + 0.5)
    }
    q.setAttribute('aUp', new THREE.Float32BufferAttribute(ups, 1))
    q.setAttribute('aStone', new THREE.Float32BufferAttribute(ids, 1))
    q.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 2))
    parts.push(q)
    return q
  }
  const cap = (x, y, z, size, depth, more = {}) => caps.push({ at: [x, y, z], size, depth, seed: 700 + caps.length, ...more })
  const solid = (x, y, z, half, turn = 0) => colliders.push({ box: half, at: [x, y, z], turn })

  // ---- Floor: slabs a little out of true, some cracked across, and many gone.
  for (const s of templeSlabs) {
    if (s.gone) continue
    const w = s.x1 - s.x0 - 0.035, d = s.z1 - s.z0 - 0.035, x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, seed = 1000 + s.id * 3
    const sunk = rand() ** 2 * 0.035, lean = () => (rand() - 0.5) * 0.022, near = Math.hypot(x - altar.x, z - altar.z) < 2.2
    const place = (cx) => at(x + cx, F - 0.075 - sunk - rand() * 0.012, z, 0, lean(), lean())
    if (rand() < 0.42 && !near) {
      const cut = (rand() - 0.5) * w * 0.4, slant = (rand() - 0.5) * 0.7, n = jagged(seed, 0.16), line = (y, q) => n(q, 1) + q * slant, a = cut + w / 2, b = w / 2 - cut, gap = 0.014 + rand() * 0.02
      settle(block([a, 0.15, d], { seed, chips: 3, open: true, right: line }), place(-w / 2 + a / 2 - gap), { up: 0.66 })
      if (rand() < 0.86) settle(block([b, 0.15, d], { seed: seed + 1, chips: 3, open: true, left: (y, q) => -line(y, q) }), place(w / 2 - b / 2 + gap), { up: 0.66 })
    } else settle(block([w, 0.15, d], { seed, chips: 4, open: true }), place(0), { up: 0.66 })
  }

  // ---- Steps all the way round, wide ones in front, on a foundation that shows where the ground falls away.
  const { rise, front, side } = steps
  for (let k = 0; k < 9; k++) {
    const course = k < 3, high = course ? rise : 0.42, top = course ? F - k * rise : F - 3 * rise - (k - 3) * 0.42, out = Math.min(k, 2), under = course ? 0.12 : 0
    const l = x0 - out * side, r = x1 + out * side, b = z0 - out * side, f = z1 + out * front, deep = k === 0 ? 0.88 : course ? 0.62 : 0.7
    // Each run is [start, end, where its outer face is, which way it faces].
    for (const [from, to, line, way] of [[l, r, f, 'z+'], [l, r, b, 'z-'], [b + deep, f - deep, l, 'x-'], [b + deep, f - deep, r, 'x+']]) {
      const along = way[0] === 'z', s = way[1] === '+' ? 1 : -1, n = Math.max(1, Math.round((to - from) / (course ? 1.55 : 1.15)))
      const joints = Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n) + (i && i < n ? (rand() - 0.5) * 0.4 : 0))
      for (let i = 0; i < n; i++) {
        const long = joints[i + 1] - joints[i] - 0.016, mid = (joints[i] + joints[i + 1]) / 2, tx = along ? mid : line, tz = along ? line : mid
        const land = ground(tx + (along ? 0 : s * 0.2), tz + (along ? s * 0.2 : 0))
        if (!course && top < land - 0.05) continue
        const lost = course && k > 0 && rand() < (way === 'z+' ? 0.05 : 0.13) && Math.abs(mid) > 1.6, slip = course && rand() < 0.2 ? rand() * 0.07 : 0, drop = k === 2 ? rand() ** 2 * 0.05 : rand() * 0.012
        if (lost) continue
        const c = line - s * (deep / 2 - slip), broken = rand() < 0.14 ? jagged(1500 + k * 90 + i, 0.2) : undefined
        const g = block([long, high + under, deep], { seed: 1400 + k * 200 + i * 5 + n + (along ? 0 : 60) + s * 20, chips: way === 'z+' ? 6 : 4, step: 0.42, right: broken, bevel: 0.026, open: course })
        settle(g, at(along ? mid : c, top - (high + under) / 2 - drop, along ? c : mid, along ? 0 : Math.PI / 2, (rand() - 0.5) * 0.012, (rand() - 0.5) * 0.02), { up: 'ground' })
      }
      if (course) {
        const wide = way === 'z+' ? front : side, size = k === 0 ? 0.7 : wide - 0.05, c = line - s * (size / 2 + 0.02)
        const parts_ = Math.round((to - from) / 4.6)
        for (let i = 0; i < parts_; i++) { const a = lerp(from, to, (i + 0.5) / parts_), len = ((to - from) / parts_) * (0.8 + rand() * 0.18); cap(along ? a : c, top - 0.005, along ? c : a, along ? [len, size] : [size, len], k === 0 ? 0.07 : 0.1, { worn: way === 'z+' && Math.abs(a) < 2.6 ? 1.3 : 0 }) }
      }
    }
    if (course) { const tall = 1.4; solid((l + r) / 2, top - tall, (b + f) / 2, [(r - l) / 2, tall, (f - b) / 2]) }
  }

  // ---- Columns.
  const tops = []
  RUINS.columns.forEach(([x, z, high], i) => {
    const seed = 2000 + i * 40, whole = high === WHOLE, lean = whole || !high ? 0 : 0.012, turn = (rand() - 0.5) * 0.03
    settle(block([1.36, PLINTH + 0.1, 1.36], { seed, chips: 8, bevel: 0.035, right: i === 5 ? jagged(77, 0.34) : undefined }), at(x, F + PLINTH / 2 - 0.05, z, turn, i === 11 ? 0.03 : 0))
    if (i !== 11) settle(base(seed + 1), at(x, F + PLINTH, z, rand() * 6))
    let y = 0
    const drums = Math.max(1, Math.round(high / 0.98))
    for (let k = 0; k < drums && high; k++) {
      const last = k === drums - 1, long = high / drums, off = () => (rand() - 0.5) * (whole ? 0.012 : 0.03)
      const g = drum(y, long, seed + 5 + k, last && !whole ? Math.min(0.34, long * 0.45) : 0, !last || whole), frame = at(x + off() + y * lean, F + FOOT + y, z + off(), (rand() - 0.5) * 0.05, -lean, 0)
      settle(g, frame)
      if (last && !whole) tops.push([g, frame, long * 0.62])
      y += long
    }
    if (whole) {
      const turn_ = (rand() - 0.5) * 0.03
      settle(capital(seed + 20), at(x, F + FOOT + WHOLE, z, rand()))
      settle(block([1.3, ABACUS, 1.3], { seed: seed + 21, chips: 7, bevel: 0.022, rows: MOULD.slab }), at(x, TOP - ABACUS / 2, z, turn_))
    }
    const reach = high ? FOOT + high + (whole ? NECK + ABACUS : 0) : PLINTH + (i === 11 ? 0 : TORUS)
    colliders.push({ round: [reach / 2, high ? 0.62 : 0.68], at: [x, F + reach / 2, z] })
    if (!high) cap(x, F + reach - 0.01, z, i === 11 ? [1.25, 1.25] : [0.95, 0.95], 0.13)
    else for (const s of [-1, 1]) cap(x + s * 0.02, F + PLINTH - 0.005, z + s * 0.62, [1.2, 0.16], 0.05)
  })
  for (const [g, frame, above] of tops) capOn(snowy, g, frame, { above, depth: 0.13, columns: 12, rows: 10, seed: 760 })
  // The one that stands alone still has its snow, and drips from its slab.
  cap(6, TOP - 0.01, 1.5, [1.24, 1.24], 0.2)
  for (const s of [-1, 1]) edges.push(straightEdge(V(5.38, TOP - ABACUS * 0.8, 1.5 + s * 0.62), V(6.62, TOP - ABACUS * 0.8, 1.5 + s * 0.62), 3 + s))

  // ---- The beam: a block from each column's middle to the next, the second cracked right through, and the third
  // broken off just past the column that holds it.
  const H = 0.66, D = 0.96, by = TOP + H / 2, crack = jagged(31, 0.2), split = (y, q) => crack(y, q) + y * 0.3
  const beam = (from, to, seed, more, tilt = 0, drop = 0, turn = 0) => settle(block([to - from, H, D], { seed, rows: MOULD.beam, bevel: 0.03, step: 0.26, chips: 13, rough: 0.016, ...more }), at((from + to) / 2, by - drop, -6 + turn, turn * 0.3, tilt))
  beam(-6.68, -2.015, 3001, {})
  beam(-1.985, 0.42, 3004, { right: split }, -0.0035, 0.004, 0.02)
  beam(0.47, 1.985, 3007, { left: (y, q) => -split(y, q) }, 0.006, 0.004, -0.015)
  beam(2.015, 2.95, 3010, { right: jagged(37, 0.36) }, 0, 0, 0.01)
  const cy = TOP + H, CH = 0.34, cornice = (from, to, seed, more, turn = 0) => settle(block([to - from, CH, D + 0.1], { seed, rows: MOULD.cornice, step: 0.28, chips: 12, bevel: 0.025, ...more }), at((from + to) / 2, cy + CH / 2, -6 + turn, turn * 0.4))
  cornice(-6.72, -5.0, 3020, {})
  cornice(-4.97, -3.36, 3023, {}, 0.015)
  cornice(-3.33, -2.35, 3026, { right: jagged(41, 0.5) }, -0.02)
  cap(-4.75, cy + CH - 0.01, -6, [4.1, 1.35], 0.24)
  cap(-0.72, cy - 0.01, -6, [2.5, 1.0], 0.2); cap(1.85, cy - 0.01, -6, [1.9, 1.0], 0.2)
  for (const s of [-1, 1]) {
    edges.push(straightEdge(V(-6.8, cy + CH * 0.4, -6 + s * 0.74), V(-2.7, cy + CH * 0.4, -6 + s * 0.74), 20 + s))
    edges.push(straightEdge(V(-2.1, cy - 0.12, -6 + s * 0.57), V(2.7, cy - 0.12, -6 + s * 0.57), 30 + s))
  }

  // ---- Pieces on the ground. `lying` rests one on its side.
  const lying = (g, x, z, r, turn, roll, y = F) => { const f = at(x, y + r * 0.93, z, turn).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationY(roll)); return f }
  // A front column came down across the floor, drum by drum, with its capital flung furthest.
  RUINS.drums.forEach(([x, z], i) => {
    const last = i === RUINS.drums.length - 1, away = Math.atan2(0.86, 0.5) + [0.12, -0.2, 0.3, 0.9][i]
    if (last) {
      const g = capital(3101), f = at(x, F + 0.42, z, 0.6, 1.12, 0.12).multiply(new THREE.Matrix4().makeTranslation(0, -0.3, 0))
      settle(g, f)
      solid(x, F + 0.35, z, [0.45, 0.35, 0.5], 0.6)
    } else {
      const long = [0.92, 0.95, 0.8][i], g = drum([1.4, 2.4, 3.4][i], long, 3080 + i, i === 2 ? 0.3 : 0), f = lying(g, x, z, shaftRadius([1.4, 2.4, 3.4][i]), away, i * 1.7).multiply(new THREE.Matrix4().makeTranslation(0, -long / 2, 0))
      settle(g, f)
      solid(x, F + 0.42, z, [long / 2, 0.42, 0.44], away)
      snowOn(snowy, V(x, F + 0.93, z), away, long * 0.86, 0.46, 780 + i)
    }
  })
  // Its slab lies cracked beside it, and the rest of the beam where it fell, half on the floor and half off the back.
  settle(block([1.28, ABACUS, 1.28], { seed: 3105, rows: MOULD.slab, chips: 9, right: jagged(47, 0.4) }), at(-5.05, F + 0.13, -0.35, 0.5, 0.07, -0.05))
  cap(-5.05, F + 0.23, -0.35, [1.0, 1.05], 0.1, { turn: 0.5 })
  const chunk = (size, seed, x, y, z, turn, tilt, roll, more, col = true, snowDeep = 0.16) => {
    const g = block(size, { seed, chips: 13, rough: 0.018, step: 0.24, ...more }), f = at(x, y, z, turn, tilt, roll)
    settle(g, f, { up: y > F - 0.1 ? 'floor' : 'ground' })
    if (col) { const e = 0.92; solid(x, y, z, size.map((v) => (v / 2) * e), turn) }
    if (snowDeep) caps.push({ frame: f.clone().multiply(new THREE.Matrix4().makeTranslation(0, size[1] / 2 - 0.01, 0)), at: [0, 0, 0], size: [size[0] * 0.92, size[2] * 0.94], depth: snowDeep, seed: 800 + seed % 50 })
  }
  chunk([1.75, H, D], 3201, 4.35, F + 0.27, -4.75, -0.34, 0.07, 0.1, { rows: MOULD.beam, left: (y, q) => -jagged(37, 0.36)(y, q), right: jagged(51, 0.35) })
  const outside = ground(4.9, -8.9)
  chunk([1.5, H, D], 3204, 4.9, outside + 0.16, -8.9, 0.5, -0.2, 0.16, { rows: MOULD.beam, left: jagged(53, 0.5) })
  chunk([1.1, CH, 1.05], 3207, -0.6, ground(-0.6, -8.7) + 0.08, -8.7, 1.1, 0.16, -0.1, { rows: MOULD.cornice, left: jagged(57, 0.4) })
  // The north-east column fell outward, over the steps and into the grass.
  for (const [x, z, y0, long, turn, roll, i] of [[8.65, -6.5, 1.8, 0.95, -0.2, 1, 0], [9.75, -6.95, 2.8, 0.9, -0.55, 3, 1]]) {
    const y = ground(x, z) - 0.12, g = drum(y0, long, 3120 + i, i ? 0.32 : 0), f = lying(g, x, z, shaftRadius(y0), turn, roll, y).multiply(new THREE.Matrix4().makeTranslation(0, -long / 2, 0))
    settle(g, f, { up: 'ground' })
    solid(x, y + 0.42, z, [long / 2, 0.42, 0.44], turn)
    snowOn(snowy, V(x, y + 0.92, z), turn, long * 0.86, 0.46, 790 + i)
  }

  // ---- What's left of the inner room.
  const C = 0.33, T = 0.5
  RUINS.walls.forEach(([ax, az, bx, bz, courses], w) => {
    const total = Math.hypot(bx - ax, bz - az), turn = -Math.atan2(bz - az, bx - ax), spot = (d) => [lerp(ax, bx, d / total), lerp(az, bz, d / total)], highest = Math.max(...courses), cell = total / courses.length
    for (let c = 0; c < highest; c++) {
      let end = 0
      courses.forEach((k, i) => { if (k > c) end = (i + 1) * cell })
      const start = courses[0] > c ? 0 : courses.findIndex((k) => k > c) * cell
      const last = Math.min(total, end + (end < total ? (rand() - 0.7) * 0.4 : 0)), n = Math.max(1, Math.round((last - start) / 0.82)), shift = c % 2 ? 0.42 / n : 0
      for (let i = 0; i < n + (shift ? 1 : 0); i++) {
        const a = lerp(start, last, Math.max(0, (i - (shift ? 0.5 : 0)) / n)), b = lerp(start, last, Math.min(1, (i + (shift ? 0.5 : 1)) / n)), [x, z] = spot((a + b) / 2), top = b >= last - 0.01 && last < total
        settle(block([b - a - 0.012, C, T], { seed: 3300 + w * 70 + c * 12 + i, chips: 6, right: top && rand() < 0.8 ? jagged(60 + c + w * 5, 0.24) : undefined }), at(x, F + C * (c + 0.5) - (c ? 0 : 0.01), z, turn + (rand() - 0.5) * 0.03, (rand() - 0.5) * 0.014, 0))
      }
    }
    courses.forEach((k, i) => {
      const [x, z] = spot((i + 0.5) * cell)
      solid(x, F + (k * C) / 2, z, [cell / 2, (k * C) / 2, T / 2], turn)
      cap(x, F + k * C - 0.01, z, [cell * 0.97, T * 0.94], 0.13, { turn })
    })
  })
  for (const [x, z, turn, tilt] of [[1.25, -3.2, 0.7, 0.05], [1.95, -4.75, -0.4, 0.5], [-2.2, -2.9, 1.9, -0.04], [2.75, -1.55, 0.3, 0.06], [-4.35, -3.55, 0.2, 0.05]]) chunk([0.74, C, T * 0.95], 3400 + Math.round(x * 10), x, F + 0.15 + Math.abs(tilt) * 0.25, z, turn, tilt, 0.03, { chips: 9 }, true, 0.1)

  // ---- The altar, up on its own step, with a stone bowl for the fire.
  const { x: ox, z: oz } = altar, DAIS = 0.13, body = 0.62, table = 0.17
  settle(block([1.32, DAIS + 0.06, 1.85], { seed: 3501, right: (y, q) => jagged(71, 0.1)(y, q) }), at(ox - 0.66, F + DAIS / 2 - 0.03, oz, 0, 0.004))
  settle(block([1.22, DAIS + 0.06, 1.85], { seed: 3504, left: (y, q) => -jagged(71, 0.1)(y, q), chips: 8 }), at(ox + 0.65, F + DAIS / 2 - 0.045, oz, 0.012, -0.012))
  settle(block([1.36, body, 0.82], { seed: 3507, rows: MOULD.body, step: 0.2, chips: 6, bevel: 0.024 }), at(ox, F + DAIS + body / 2, oz), { mark: true })
  settle(block([1.78, table, 1.16], { seed: 3511, rows: MOULD.slab, step: 0.18, chips: 14, bevel: 0.03, right: jagged(73, 0.16) }), at(ox, F + DAIS + body + table / 2, oz, 0.015))
  const deck = F + DAIS + body + table
  settle(turned([[0, 0, { cap: true }], [0.2, 0, { sharp: 'cap', shade: 0.6 }], [0.21, 0.03, {}], [0.16, 0.05, { shade: 0.7 }], [0.24, 0.085, { leaf: 0.012 }], [0.33, 0.14, { leaf: 0.022 }], [0.385, 0.2, { leaf: 0.01 }], [0.4, 0.225, {}], [0.4, 0.25, {}], [0.375, 0.262, { sharp: true }], [0.345, 0.255, {}], [0.3, 0.2, { shade: 0.6 }], [0.2, 0.15, { shade: 0.34 }], [0.08, 0.13, { shade: 0.24 }], [0, 0.128, { shade: 0.2 }]], { seed: 3515, around: 64, leaves: 14, chips: 3 }), at(ox - 0.02, deck, oz))
  solid(ox, F + DAIS / 2, oz, [1.3, DAIS / 2, 0.92])
  solid(ox, (F + DAIS + deck) / 2, oz, [0.86, (deck - F - DAIS) / 2, 0.56])
  cap(ox + 0.62, deck - 0.01, oz, [0.38, 0.95], 0.08); cap(ox - 0.64, deck - 0.01, oz + 0.05, [0.4, 0.9], 0.09)
  cap(ox, F + DAIS - 0.01, oz - 0.72, [2.3, 0.34], 0.08)

  // ---- Rubble: broken bits gathered under what they fell from, and chips everywhere.
  const lumps = [boulder(7, 1), boulder(21, 1), boulder(35, 1)].map((g) => {
    g.deleteAttribute('uv')
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
    return g.setAttribute('aRest', g.attributes.position.clone()).setAttribute('aRestN', g.attributes.normal.clone()).setAttribute('aShade', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  })
  const spots = [[3.6, -5.6], [5.5, -4.6], [-3.6, 3.5], [-4.6, 1.6], [1.2, -3.7], [6.2, -2.4], [-6, 5.2], [2.4, 4.4], [-5.6, -1.8], [-6.2, 2.6], [8.8, -6.4], [4.4, -8.6], [-0.4, -8.4], [2.9, -2.2], [7.9, 1.8], [-8, 3.4]]
  for (let k = 0; k < (isTouchDevice() ? 90 : 170); k++) {
    const [sx, sz] = spots[k % spots.length], a = rand() * TAU, r = 0.35 + rand() ** 0.8 * 1.15, x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r
    if (Math.abs(x) < 1.5 && z > -0.3) continue // the way in stays clear
    if (Math.hypot(x - altar.x, z - altar.z) < 1.5) continue
    const inside = x > x0 && x < x1 && z > z0 && z < z1, foot = inside ? F - 0.01 : ground(x, z), big = k % 6 === 0, size = big ? 0.13 + rand() * 0.13 : 0.03 + rand() ** 2 * 0.075
    if (!inside && x > x0 - 0.75 && x < x1 + 0.75 && z > z0 - 0.75 && z < z1 + 1) continue
    if (big) settle(block([size * 2.1, size * 1.3, size * 1.5], { seed: 3600 + k, chips: 5, bevel: 0.02, step: 0.12, right: jagged(k, 0.2) }), at(x, foot + size * 0.5, z, rand() * 6, (rand() - 0.5) * 0.4, (rand() - 0.5) * 0.4), { up: inside ? 'floor' : 'ground' })
    else settle(lumps[k % 3], new THREE.Matrix4().compose(V(x, foot + size * 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(), rand() * 6, rand())), V(size * 1.3, size * 0.9, size)), { up: inside ? 'floor' : 'ground' })
  }

  const flat = buildCap(caps), thick = flat.attributes.aThick
  for (let i = 0; i < thick.count; i++) thick.setX(i, thick.getX(i) * 2.4) // thin and packed, so it shouldn't glow blue
  return { stone: mergeGeometries(parts), snow: mergeGeometries([flat, snowy.geometry()]), ice: hangIcicles(edges, { seed: 83, gap: 0.16, longest: 0.5 }), colliders, bowl: V(ox - 0.02, deck + 0.17, oz) }
}

// Snow along the top of a drum on its side.
function snowOn(s, middle, turn, long, wide, seed) {
  const start = s.thick.length, box = buildCap([{ at: [0, 0, 0], turn, size: [long, wide], depth: 0.1, seed }]), p = box.attributes.position, d = box.attributes.aDrop, uv = box.attributes.aUv, first = s.positions.length / 3
  const c = Math.cos(turn), k = Math.sin(turn)
  for (let i = 0; i < p.count; i++) {
    // Bent down over the round of the drum.
    const across = p.getX(i) * k + p.getZ(i) * c, sag = 0.5 - Math.sqrt(Math.max(0, 0.25 - across * across))
    s.positions.push(p.getX(i) + middle.x, p.getY(i) + middle.y - sag, p.getZ(i) + middle.z)
    s.drops.push(d.getX(i), d.getY(i), d.getZ(i)); s.uvs.push(uv.getX(i), uv.getY(i)); s.thick.push(box.attributes.aThick.getX(i) * 2.4)
  }
  for (const i of box.index.array) s.index.push(first + i)
  return start
}
