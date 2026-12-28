import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { PORCH } from '../../world/layout'
import { CHIMNEY, D, PORCH_ROOF, ROOF, W, WINDOWS } from './cabin'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const lerp = THREE.MathUtils.lerp, smoothstep = THREE.MathUtils.smoothstep

// Smooth random bumps, so no two edges of snow repeat.
export function bumps(seed) {
  const rand = mulberry32(seed), table = Array.from({ length: 256 }, rand)
  const wrap = (v) => ((v % 256) + 256) % 256
  const at = (x, y) => table[wrap(Math.floor(table[wrap(x)] * 256) + y * 37)]
  return (x, y = 0) => {
    const i = Math.floor(x), j = Math.floor(y), u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1)
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v)
  }
}
// Falls away to nothing at both ends with a rounded shoulder.
export const rounded = (t, power = 6) => Math.sqrt(Math.max(0, 1 - Math.abs(t) ** power))
// Spreads grid lines toward the edges, where the curve needs them.
export const toEdges = (t) => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.7)

// Every vertex remembers how far the snow lifted it, so winter can build it up and melt it away.
export class Snow {
  positions = []; drops = []; uvs = []; thick = []; index = []; floor = 0; frame = new THREE.Matrix4()

  push(top, base, uv = [top.x, top.z]) {
    this.uvs.push(...uv)
    const p = top.clone().applyMatrix4(this.frame), d = base.clone().applyMatrix4(this.frame)
    this.positions.push(p.x, p.y, p.z)
    this.drops.push(p.x - d.x, p.y - d.y, p.z - d.z)
    this.thick.push(Math.max(0, p.distanceTo(d) - this.floor)) // how deep the snow is, without the part sunk into the house
    return this.positions.length / 3 - 1
  }

  // `place(u, v)` returns [top, base], and metres along the surface each way if it isn't level. Triangles are turned to face the way the snow rises.
  grid(nu, nv, place) {
    const start = this.positions.length / 3
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) this.push(...place(i / nu, j / nv))
    const mid = place(0.5, 0.5), n = place(0.5 + 0.5 / nu, 0.5)[0].sub(mid[0]).cross(place(0.5, 0.5 + 0.5 / nv)[0].sub(mid[0]))
    const flip = n.dot(mid[0].clone().sub(mid[1])) < 0
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = start + i * (nv + 1) + j, b = a + nv + 1
      this.index.push(...(flip ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]))
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('aDrop', new THREE.Float32BufferAttribute(this.drops, 3))
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('aThick', new THREE.Float32BufferAttribute(this.thick, 1))
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
}

// One blanket over the ridge. Its lower edge wanders, leaving the last rows of shingles showing.
export function roofSnow(s, shape, { depth, seat, seed, bare, columns }) {
  const n = bumps(seed), { x0, x1, length, sin, cos, at } = shape
  s.floor = 0.09
  s.grid(columns, 84, (u, v) => {
    const across = toEdges(u * 2 - 1), x = lerp(x0, x1, across / 2 + 0.5), w = v * 2 - 1, side = w < 0 ? -1 : 1, down = Math.abs(toEdges(w))
    // Big scallops where it has let go, then a ragged bite on top of them.
    const wander = n(x * 0.8 + side * 9, 3) * 0.74 + n(x * 2.3 + side * 5, 8) * 0.18 + n(x * 6.5 + side * 3, 12) * 0.08
    const edge = length * (1 - bare * (0.35 + wander * 1.3))
    const d = down * edge, tilt = smoothstep(d, 0, 0.55)
    const up = V(0, lerp(1, cos, tilt), side * lerp(0, sin, tilt)).normalize()
    const base = at(x, d, 0, side).addScaledVector(up, seat)
    // Rounded lumps with no direction to them. Anything stretched downhill reads as folded cloth.
    const lumps = 0.6 + n(x * 0.7 + 20, d * 0.75 + side * 4) * 0.4 + n(x * 1.9 + d * 0.8, d * 1.8 - x * 0.7 + side * 7) * 0.26 + n(x * 2.7 - d * 1.2, d * 2.6 + x * 1.1 + side * 6) * 0.16
    // The rim curls over in the last hand's width only, so its shape doesn't run up the roof as pleats.
    const shoulder = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (edge - d) / 0.2) ** 2.4))
    // It has slid a little, so it's deepest near the lower edge.
    const thick = depth * lumps * shoulder * rounded(across, 22) * lerp(0.92, 1.18, d / length)
    return [base.clone().addScaledVector(up, thick), base.clone().addScaledVector(up, -0.09), [x, side * d]]
  })
}

// A soft pillow on a flat ledge. `worn` thins the middle, where people walk.
export function cap(s, { at, size: [w, d], depth, seed, worn = 0 }) {
  const n = bumps(seed)
  s.floor = 0.05
  s.grid(Math.max(8, Math.round(w * 9)), 8, (i, j) => {
    const u = toEdges(i * 2 - 1), v = toEdges(j * 2 - 1)
    const x = at[0] + (u * w * (1 + (n(v * 2 + 5, 2) - 0.5) * 0.14)) / 2, z = at[2] + (v * d * (1 + (n(u * 3 + 9, 6) - 0.5) * 0.22)) / 2
    const lump = 0.55 + n(x * 2.6 + 3, z * 2.6 + 7) * 0.9
    const tread = 1 - worn * (1 - smoothstep(Math.abs(v + (n(u * 2 + 4, 11) - 0.5) * 0.4), 0.3, 0.72))
    return [V(x, at[1] + depth * lump * tread * rounded(u) * rounded(v, 4), z), V(x, at[1] - 0.05, z)]
  })
}

// A bank of snow along a path of [x, z, outward x, outward z] points.
function drift(s, path, { high, wide, seed }) {
  const n = bumps(seed)
  const run = [0]
  for (let i = 1; i < path.length; i++) run.push(run[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]) + Math.hypot(path[i][2] - path[i - 1][2], path[i][3] - path[i - 1][3]) * 0.6)
  const total = run.at(-1)
  s.floor = 0.08
  s.grid(path.length - 1, 16, (u, v) => {
    const i = Math.min(path.length - 1, Math.round(u * (path.length - 1))), [x, z, ox, oz] = path[i], along = run[i]
    // Tapers to nothing at both ends, so a bank never stops in a hard corner.
    const taper = Math.min(0.5, 0.9 / total), t = along / total, ends = smoothstep(t, 0, taper) * smoothstep(1 - t, 0, taper)
    const size = 0.45 + n(along * 0.55, 1) * 0.75 + n(along * 1.7, 4) * 0.25
    const out = v * wide * (0.6 + n(along * 0.8, 9) * 0.8) * (0.12 + ends * 0.88)
    const height = high * size * ends * (1 - v) ** 1.6 * (0.82 + n(along * 2.2, v * 3) * 0.3 + n(along * 5.5, v * 7 + 5) * 0.16) + 0.03 * (1 - v)
    return [V(x + ox * out, height - 0.02 * v, z + oz * out), V(x + ox * out, -0.08, z + oz * out), [along, out + (high * size - height) * 0.7]]
  })
}

function wallPath() {
  const x = W / 2, z = D / 2, path = [], step = 0.28, round = 5
  const line = (x0, z0, x1, z1, ox, oz) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step))
    for (let i = 0; i <= n; i++) path.push([lerp(x0, x1, i / n), lerp(z0, z1, i / n), ox, oz])
  }
  const corner = (cx, cz, from) => {
    for (let i = 1; i < round; i++) {
      const a = from + ((Math.PI / 2) * i) / round
      path.push([cx, cz, Math.cos(a), Math.sin(a)])
    }
  }
  line(x, PORCH.half - 0.1, x, z, 1, 0)
  corner(x, z, 0)
  line(x, z, -x, z, 0, 1)
  corner(-x, z, Math.PI / 2)
  line(-x, z, -x, -z, -1, 0)
  corner(-x, -z, Math.PI)
  line(-x, -z, x, -z, 0, -1)
  corner(x, -z, Math.PI * 1.5)
  line(x, -z, x, -PORCH.half + 0.1, 1, 0)
  return path
}

export function buildSnow() {
  const house = new Snow(), front = new Snow()

  roofSnow(house, ROOF, { depth: 0.36, seat: 0.19, seed: 5, bare: 0.16, columns: 104 })
  roofSnow(front, PORCH_ROOF, { depth: 0.29, seat: 0.145, seed: 9, bare: 0.12, columns: 40 })

  const c = CHIMNEY
  cap(house, { at: [c.x, c.top + 0.06, c.z], size: [c.size + 0.2, c.size + 0.18], depth: 0.17, seed: 13 })
  // Snow banks up where the roof meets the chimney.
  cap(house, { at: [c.x, 5.2, c.z - 0.62], size: [1.15, 0.55], depth: 0.42, seed: 15 })

  WINDOWS.forEach((win, i) => {
    const s = win.front ? front : house, outer = s.frame
    s.frame = win.wall.frame.clone().multiply(new THREE.Matrix4().makeTranslation(win.x, win.y, 0))
    cap(s, { at: [0.02 * (i % 3), -win.h / 2 - 0.005, 0.115], size: [win.w + 0.26 - (i % 2) * 0.1, 0.24], depth: 0.09 + (i % 3) * 0.02, seed: 30 + i })
    cap(s, { at: [0, win.h / 2 + 0.16, 0.1], size: [win.w + 0.3, 0.13], depth: 0.055, seed: 50 + i })
    s.frame = outer
  })

  const x = W / 2
  PORCH.steps.forEach(({ from, to, top, half }, i) => cap(front, { at: [x + (from + to) / 2, top, 0], size: [to - from + 0.03, half * 2 - 0.04], depth: 0.11, seed: 70 + i, worn: 1.35 }))
  // The porch roof keeps the deck mostly clear, so snow only blows in at the sides.
  cap(front, { at: [x + PORCH.reach - 0.42, PORCH.height, PORCH.half - 0.24], size: [0.85, 0.5], depth: 0.13, seed: 75 })
  cap(front, { at: [x + PORCH.reach - 0.3, PORCH.height, -PORCH.half + 0.2], size: [0.6, 0.42], depth: 0.1, seed: 77 })
  cap(front, { at: [x + 0.37, PORCH.height + 0.47, -PORCH.half + 0.44], size: [0.46, 0.32], depth: 0.07, seed: 79 })

  drift(house, wallPath(), { high: 0.62, wide: 1.05, seed: 21 })
  for (const s of [-1, 1]) {
    // One bank wraps the side of the porch and runs down beside the steps.
    const edge = [], z = s * (PORCH.half - 0.02), foot = s * (PORCH.steps[1].half - 0.06), front0 = x + PORCH.reach
    for (let i = 0; i <= 12; i++) edge.push([x - 0.1 + (i / 12) * PORCH.reach, z, 0, s])
    for (let i = 1; i <= 5; i++) {
      const a = (i / 6) * (Math.PI / 2)
      edge.push([front0 - 0.1, z - s * 0.05, Math.sin(a), s * Math.cos(a)])
    }
    for (let i = 0; i <= 5; i++) edge.push([front0 - 0.02, lerp(z - s * 0.1, foot, i / 5), 1, s * 0.12])
    drift(front, edge, { high: 0.4, wide: 0.62, seed: 24 + s })
  }
  return { house: house.geometry(), front: front.geometry() }
}

// Loose caps of snow for anything else, each in its own `frame` or simply turned on the spot.
export function buildCap(list) {
  const s = new Snow()
  for (const { frame, turn = 0, ...rest } of list) {
    s.frame = frame ?? new THREE.Matrix4().makeRotationY(turn).setPosition(...rest.at)
    cap(s, frame ? rest : { ...rest, at: [0, 0, 0] })
  }
  return s.geometry()
}

// Snow lying over any curved shape, such as a log or a tent. `place(u, w)`, with u from 0 to 1 along
// it and w from -1 to 1 across, returns { point, up, uv }: a point on the surface, which way the snow
// builds up from it, and metres along the surface each way. `shape(u, w)` can thin it, from 0 to 1.
export function drape(s, { columns, rows, depth, seed, place, shape = () => 1 }) {
  const n = bumps(seed)
  s.floor = 0.03
  s.grid(columns, rows, (i, j) => {
    const a = toEdges(i * 2 - 1), w = toEdges(j * 2 - 1), { point, up, uv } = place(a / 2 + 0.5, w)
    const lumps = 0.55 + n(uv[0] * 2.3 + 3, uv[1] * 2.6 + 7) * 0.55 + n(uv[0] * 5.1, uv[1] * 4.7 + 2) * 0.25
    const thick = depth * lumps * rounded(a, 8) * rounded(w, 5) * shape(a / 2 + 0.5, w)
    return [point.clone().addScaledVector(up, thick), point.clone().addScaledVector(up, -0.03), uv]
  })
}

// Icicles along any edges, in clusters, a few long ones among many short. Each edge is
// { from, to, at, shift }: `at(d)` is the point d metres along, and `shift` keeps edges from matching.
export function hangIcicles(edges, { seed = 1, gap = 0.18, longest = 0.62 } = {}) {
  const s = new Snow(), rand = mulberry32(seed), n = bumps(seed + 1)
  for (const { from, to, at, shift = 0 } of edges) {
    for (let d = from + 0.1; d < to - 0.05; d += gap * (0.5 + rand())) {
      const cluster = n(d * 1.1 + shift, 2)
      if (cluster < 0.34) continue
      const long = (0.07 + rand() ** 2.4 * longest) * (0.45 + cluster), r = 0.016 + long * 0.052
      const top = at(d), start = s.positions.length / 3
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2, p = top.clone().add(V(Math.cos(a) * r, 0, Math.sin(a) * r))
        s.push(p, top)
      }
      s.push(top.clone().add(V((rand() - 0.5) * 0.02, -long, 0)), top)
      for (let k = 0; k < 5; k++) s.index.push(start + k, start + 5, start + ((k + 1) % 5))
    }
  }
  return s.geometry()
}
// A straight edge between two points, for `hangIcicles`.
export const straightEdge = (a, b, shift = 0) => ({ from: 0, to: a.distanceTo(b), shift, at: (d) => a.clone().lerp(b, d / a.distanceTo(b)) })

export function buildIcicles() {
  const eaves = (roof) => [-1, 1].map((side) => ({
    from: roof.x0, to: roof.x1, shift: side * 11, at: (x) => roof.at(x, roof.length, -0.11, side).add(V(0, 0, side * 0.03)),
  }))
  return { house: hangIcicles(eaves(ROOF), { seed: 61, gap: 0.17 }), front: hangIcicles(eaves(PORCH_ROOF), { seed: 67, gap: 0.2 }) }
}
