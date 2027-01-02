import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { isTouchDevice } from '../../../lib/device'
import { mulberry32 } from '../../world/heightfield'
import { HOUSE, PORCH, ROOM } from '../../world/layout'
import { METAL, PLAIN, STONE, WOOD } from '../../world/textures'
import { BARKY, log, mesher, placed, rod, SPLIT, STONES, TAU, V } from '../shapes'
import { around, DOOR_H, DOOR_W, H, WINDOWS } from './cabin'
import { chamfered } from './Mesher'
import { BED_LAMP, DESK_LAMP } from './indoors'
import { LEATHER, PLASTER, TRODDEN } from './roomSkins'
import { bumps } from './snow'

// Everything in the cabin's room, as a handful of meshes. Sizes and places are measured from the middle of the floor. What
// it's made of is in cabin/roomSkins.js, and the shadows it casts are the plates in cabin/indoors.js: move one, move both.
export const IN_X = HOUSE.halfW - 0.25, IN_Z = HOUSE.halfD - 0.25
const FLOOR = 0.07
const LINING = ['#cb9762', '#c08a55', '#d4a26e', '#b67f4c'], BOARDS = ['#a5744a', '#96673f', '#b58257', '#8b5d38', '#ab7a50'], CEILING = ['#b98d63', '#c69b70', '#ae8259'], BEAM = '#6e4c35', TRIM = '#7c573b'
const OAK = ['#8d6040', '#835739', '#966847'], DARK = '#6a4530', PALE = '#c59a6c', LIME = '#ead8b6', IRON = '#5c5550', IRON_PALE = '#736b63', BRASS = '#b98a3e', STEEL = '#9aa1ab'
const GLAZE = '#2a9d92', CORAL = '#d9694b', CLAY = '#b4623f', PAPER = '#f1e8d3', SOIL = '#3a2a1e', SCREEN = '#3c4049', SHELL = '#b9bec7', INK = '#26282f', WAX = '#efe4c8', ASH = '#8f8a86', LEAF = ['#3f7d43', '#4b8c4a', '#356e3c', '#5a9a52']
const COVERS = ['#a8452f', '#2b7f78', '#c08a3c', '#5f5372', '#d8c8a6', '#466585', '#8f3a3a', '#4f6b45', '#7a4f33', '#2f4156']
const SURFACES = [
  ...[...LINING, ...CEILING, ...OAK, BEAM, TRIM, DARK, PALE].map((c) => [c, [WOOD, 0]]), ...BOARDS.map((c) => [c, [WOOD, TRODDEN]]), ...[IRON, IRON_PALE, BRASS, STEEL].map((c) => [c, [METAL, 0]]), [CORAL, [METAL, 0.95]],
  [GLAZE, [PLAIN, 0.85]], [CLAY, [STONE, 0]], [LIME, [PLASTER, 0]], [SHELL, [PLAIN, 0.45]], [SCREEN, [PLAIN, 0.5]], [INK, [PLAIN, 0.35]], ...COVERS.map((c) => [c, [LEATHER, 0]]), ...LEAF.map((c) => [c, [PLAIN, 0.42]]),
]
const surfaceOf = new Map(SURFACES)
const pick = (rand, list) => list[Math.floor(rand() * list.length)]

// A turned shape. Its profile may run either way: it's put the right way round, so it always faces out.
const lathe = (profile, sides = 24) => {
  const ring = [...profile, [0, profile.at(-1)[1]], [0, profile[0][1]]] // closed along the axis, to tell inside from out
  const area = ring.reduce((sum, [r, y], i) => { const [r2, y2] = ring[(i + 1) % ring.length]; return sum + r * y2 - r2 * y }, 0), line = profile.map(([r, y]) => new THREE.Vector2(r, y))
  return new THREE.LatheGeometry(area > 0 ? line : line.reverse(), sides)
}
const tube = (points, r, sides = 8, steps = 20) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), steps, r, sides)

// Round things keep smooth normals, which the Mesher would flatten. They carry the same numbers as its parts do, so both
// kinds end up in one mesh.
class Smooth {
  constructor() { this.piece = []; this.p = []; this.n = []; this.c = []; this.uv = []; this.info = [] }
  add(g, hex, at = [0, 0, 0], turn = [0, 0, 0], { frame, both = false } = {}) {
    const q = g.index ? g.toNonIndexed() : g, m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at), c = new THREE.Color(hex), [surface, paint] = surfaceOf.get(hex) ?? [PLAIN, 0]
    q.applyMatrix4(frame ? frame.clone().multiply(m) : m)
    const P = q.attributes.position, N = q.attributes.normal
    const put = (i, s) => {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i) * s, ny = N.getY(i) * s, nz = N.getZ(i) * s
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b); this.info.push(surface, 0, paint)
      const [u, v] = Math.abs(ny) > 0.7 ? [x, z] : Math.abs(nx) > Math.abs(nz) ? [y, z] : [y, x]
      this.uv.push(u / 0.62, v / 0.62)
    }
    for (let i = 0; i < P.count; i++) put(i, 1)
    if (both) for (let i = 0; i < P.count; i += 3) for (const k of [0, 2, 1]) put(i + k, -1)
  }
}
// What can fade out of the robot's way, or glow when he's near: each has a number that its vertices carry, and a box round it,
// as [x, y, z] corners. 0 is the room itself, which does neither.
export const PIECES = [
  null, [[-2.25, 0, -3.25], [0.25, 1.2, -1.95]], [[-0.95, 0, 2.8], [0.95, 2.42, 3.25]], [[-3.65, 0, 2.3], [-2.0, 1.0, 3.25]], [[-3.75, 0, 0], [-2.85, 1.35, 2]], [[-2.72, 0, 0.78], [-2.28, 0.46, 1.22]], [[-3.75, 0, -3.25], [-2.85, 1.75, -2.35]], [[0.32, 2.9, -0.28], [1.08, 3.55, 0.48]],
  [[-3.6, 0.8, 0.65], [-3.0, 1.25, 1.35]], [[-3.75, 1.3, -2.05], [-3.66, 2.2, -0.95]], [[3.5, 0.8, 1.05], [3.75, 2.0, 1.6]],
]
export const BED = 1, SHELF = 2, STOVE = 3, DESK = 4, STOOL = 5, PLANT = 6, PENDANT = 7, LAPTOP = 8, CERTIFICATE = 9, HOOKS = 10

// The Mesher's parts and the smooth ones, joined.
function joined(m, smooth) {
  const g = m.geometry(), out = new THREE.BufferGeometry()
  for (const [name, flat, round, n] of [['position', g.attributes.position.array, smooth.p, 3], ['normal', g.attributes.normal.array, smooth.n, 3], ['color', g.attributes.color.array, smooth.c, 3], ['aUv', g.attributes.aUv.array, smooth.uv, 2], ['aInfo', g.attributes.aInfo.array, smooth.info, 3]]) {
    const all = new Float32Array(flat.length + round.length)
    all.set(flat); all.set(round, flat.length)
    out.setAttribute(name, new THREE.BufferAttribute(all, n))
  }
  const piece = new Float32Array((m.positions.length + smooth.p.length) / 3)
  m.piece?.forEach((v, i) => { piece[i] = v }); smooth.piece.forEach((v, i) => { piece[m.positions.length / 3 + i] = v })
  out.setAttribute('aPiece', new THREE.BufferAttribute(piece, 1))
  g.dispose()
  return out
}

// Cloth, as sheets with a real thickness. `place(u, v)` gives the middle of the sheet, and `tone(u, v)` its colour.
class Fabric {
  constructor() { this.p = []; this.c = []; this.uv = []; this.kind = []; this.map = []; this.index = []; this.piece = [] }
  sheet(nu, nv, place, { hex = '#ffffff', tone, thick = 0.008, size, coarse = 1, sheer = 0, under, hang }) {
    const start = this.p.length / 3, row = nv + 1, count = (nu + 1) * row, base = new THREE.Color(hex), e = 1e-3
    for (const layer of [0, 1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, q = place(u, v), c = tone ? tone(u, v) : base
      if (layer) {
        if (under) q.copy(under(u, v))
        else { const a = place(Math.min(1, u + e), v).sub(place(Math.max(0, u - e), v)), b = place(u, Math.min(1, v + e)).sub(place(u, Math.max(0, v - e))); q.addScaledVector(a.cross(b).normalize(), -thick) }
      }
      this.p.push(q.x, q.y, q.z); this.c.push(c.r, c.g, c.b); this.uv.push(u * size[0], v * size[1]); this.kind.push(coarse, sheer, hang ? hang(u, v) : 0); this.map.push(u, v)
    }
    const quad = (a, b, c, d) => this.index.push(a, b, c, c, b, d)
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = start + i * row + j; quad(a, a + row, a + 1, a + row + 1); quad(a + count, a + 1 + count, a + row + count, a + row + 1 + count) }
    for (let i = 0; i < nu; i++) { const a = start + i * row, b = a + nv; quad(a + row, a, a + row + count, a + count); quad(b, b + row, b + count, b + row + count) }
    for (let j = 0; j < nv; j++) { const a = start + j, b = a + nu * row; quad(a, a + 1, a + count, a + 1 + count); quad(b + 1, b, b + 1 + count, b + count) }
  }
  // Any ready-made shape, welded so it shades smoothly. Threads are laid flat on whichever way each part faces.
  add(g, hex, at, { coarse = 1, sheer = 0, bend } = {}) {
    for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name)
    const q = mergeVertices(g, 1e-4), P = q.attributes.position, c = new THREE.Color(hex), start = this.p.length / 3
    if (bend) for (let i = 0; i < P.count; i++) { const v = bend(V(P.getX(i), P.getY(i), P.getZ(i))); P.setXYZ(i, v.x, v.y, v.z) }
    q.computeVertexNormals()
    for (let i = 0; i < P.count; i++) {
      const n = q.attributes.normal, [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)], up = Math.abs(n.getY(i)) > 0.6, side = Math.abs(n.getX(i)) > Math.abs(n.getZ(i))
      this.p.push(x + at[0], y + at[1], z + at[2]); this.c.push(c.r, c.g, c.b); this.kind.push(coarse, sheer, 0); this.map.push(0, 0)
      this.uv.push(...(up ? [x, z] : side ? [z, y] : [x, y]))
    }
    for (let i = 0; i < q.index.count; i++) this.index.push(start + q.index.getX(i))
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, list, n] of [['position', this.p, 3], ['color', this.c, 3], ['aUv', this.uv, 2], ['aCloth', this.kind, 3], ['uv', this.map, 2], ['aPiece', Array.from({ length: this.p.length / 3 }, (_, i) => this.piece[i] ?? 0), 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n))
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
}

// ---- Walls, floor and ceiling -----------------------------------------------------------------

const onWall = (x, z, turn) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
// Each drawn flat: x along it, y up, z out into the room.
const NORTH = { frame: onWall(0, -IN_Z, 0), side: -1 }, SOUTH = { frame: onWall(0, IN_Z, Math.PI), side: 1 }, WEST = { frame: onWall(-IN_X, 0, Math.PI / 2), side: 0 }, EAST = { frame: onWall(IN_X, 0, -Math.PI / 2), side: 0 }
const openings = WINDOWS.filter((w) => !w.front).map((w) => { const at = V(w.x, w.y, 0).applyMatrix4(w.wall.frame), side = Math.sign(at.z); return { side, x: at.x * -side, y: w.y, w: w.w - 0.02, h: w.h - 0.02 } })

const DOORWAY = { x: 0, y: DOOR_H / 2, w: DOOR_W, h: DOOR_H }, front = WINDOWS.filter((w) => w.front).map((w) => ({ x: V(w.x, w.y, 0).applyMatrix4(w.wall.frame).z, y: w.y, w: w.w - 0.02, h: w.h - 0.02 }))

// Boards laid one above another, each a little rounded, with joints that never line up.
function planking(m, rand, x0, x1, y0, y1, holes, ends = 1) {
  for (let y = y0; y < y1 - 0.02;) {
    const tall = y1 - y < 0.3 ? y1 - y : 0.185 + rand() * 0.035, cuts = [x0]
    for (let x = x0 + (0.5 + rand() * 1.9) * ends; x < x1 - 0.5; x += 1.7 + rand() * 1.3) cuts.push(x)
    cuts.push(x1)
    for (let i = 0; i < cuts.length - 1; i++) {
      const hex = pick(rand, LINING), proud = 0.036 + rand() * 0.008
      around(holes, cuts[i], cuts[i + 1], y, y + tall, (xa, xb, ya, yb) => {
        if (xb - xa < 0.03 || yb - ya < 0.02) return
        const c = Math.min(0.014, (yb - ya) * 0.3)
        m.beam([[ya + 0.002, 0], [ya + 0.002, proud - 0.014], [ya + c, proud - 0.002], [(ya + yb) / 2, proud + 0.004], [yb - c, proud - 0.002], [yb - 0.002, proud - 0.014], [yb - 0.002, 0]], (v, o, e) => V(e ? xb - 0.0015 : xa + 0.0015, v, o), hex, 0.08)
      })
    }
    y += tall
  }
}
// A rectangle of plaster, cut round any openings.
const plaster = (m, x0, x1, y0, y1) => m.box([x1 - x0, y1 - y0, 0.02], [(x0 + x1) / 2, (y0 + y1) / 2, 0.01], LIME, { bevel: 0.001, shade: 0 })

const RAIL = 2.86
function walls(m, rand) {
  for (const wall of [NORTH, SOUTH]) m.at(wall.frame, () => {
    const holes = openings.filter((o) => o.side === wall.side), x0 = -IN_X, x1 = IN_X
    planking(m, rand, x0, x1, 0.2, RAIL - 0.05, holes)
    plaster(m, x0, x1, RAIL, H - 0.02)
    m.box([x1 - x0, 0.13, 0.085], [0, RAIL, 0.04], BEAM, { bevel: 0.016, shade: 0.03 })
    m.box([x1 - x0, 0.15, 0.06], [0, FLOOR + 0.075, 0.03], TRIM, { bevel: 0.014, shade: 0.03 }); m.box([x1 - x0, 0.03, 0.03], [0, FLOOR + 0.012, 0.066], TRIM, { bevel: 0.01, shade: 0.03 })
    for (const o of holes) casing(m, o)
  })
  m.at(WEST.frame, () => {
    planking(m, rand, -IN_Z, IN_Z, 0.2, 1.16, [])
    plaster(m, -IN_Z, IN_Z, 1.2, H - 0.02)
    m.box([IN_Z * 2, 0.1, 0.085], [0, 1.2, 0.04], BEAM, { bevel: 0.016, shade: 0.03 }); m.box([IN_Z * 2, 0.13, 0.085], [0, H - 0.17, 0.04], BEAM, { bevel: 0.016, shade: 0.03 })
    m.box([IN_Z * 2, 0.15, 0.06], [0, FLOOR + 0.075, 0.03], TRIM, { bevel: 0.014, shade: 0.03 }); m.box([IN_Z * 2, 0.03, 0.03], [0, FLOOR + 0.012, 0.066], TRIM, { bevel: 0.01, shade: 0.03 })
    // Posts and a pair of braces over the plaster.
    for (const x of [-2.12, 0.42]) m.box([0.15, H - 1.4, 0.075], [x, (H + 1.06) / 2, 0.035], BEAM, { bevel: 0.018, wobble: 0.005, shade: 0.04 })
    for (const [x, lean] of [[-1.72, -0.72], [0.02, 0.72]]) m.box([0.1, 1.05, 0.06], [x, 3.0, 0.028], BEAM, { bevel: 0.016, turn: [0, 0, lean], shade: 0.04 })
  })
  // The front: two windows, and the door between them in a heavy frame.
  m.at(EAST.frame, () => {
    planking(m, rand, -IN_Z, IN_Z, 0.2, RAIL - 0.05, [...front, DOORWAY]); plaster(m, -IN_Z, IN_Z, RAIL, H - 0.02)
    m.box([IN_Z * 2, 0.13, 0.085], [0, RAIL, 0.04], BEAM, { bevel: 0.016, shade: 0.03 })
    for (const q of [-1, 1]) {
      const long = IN_Z - DOOR_W / 2 - 0.1, mid = q * (DOOR_W / 2 + 0.1 + long / 2)
      m.box([long, 0.15, 0.06], [mid, FLOOR + 0.075, 0.03], TRIM, { bevel: 0.014, shade: 0.03 }); m.box([long, 0.03, 0.03], [mid, FLOOR + 0.012, 0.066], TRIM, { bevel: 0.01, shade: 0.03 })
      m.box([0.14, DOOR_H - 0.02, 0.07], [q * (DOOR_W / 2 + 0.05), DOOR_H / 2 + 0.03, 0.055], TRIM, { bevel: 0.018, shade: 0.04 })
    }
    m.box([DOOR_W + 0.4, 0.17, 0.085], [0, DOOR_H + 0.1, 0.062], BEAM, { bevel: 0.022, shade: 0.03 })
    for (const o of front) casing(m, o)
  })
  for (const z of [-1, 1]) for (const x of [-1, 1]) m.box([0.17, H, 0.17], [x * (IN_X - 0.07), H / 2, z * (IN_Z - 0.07)], BEAM, { bevel: 0.026, wobble: 0.006, shade: 0.03 })
  // Boards overhead, carried on joists that rest on two great beams.
  for (let z = -IN_Z; z < IN_Z - 0.02;) {
    const wide = Math.min(0.2 + rand() * 0.06, IN_Z - z), cut = -IN_X + 1.3 + rand() * 4.6
    for (const [a, b] of [[-IN_X, cut], [cut, IN_X]]) m.box([b - a - 0.003, 0.03, wide - 0.004], [(a + b) / 2, H - 0.012 - rand() * 0.004, z + wide / 2], pick(rand, CEILING), { bevel: 0.006, shade: 0.08 })
    z += wide
  }
  for (const x of [-1.6, 1.6]) { m.box([0.21, 0.21, IN_Z * 2], [x, H - 0.13, 0], BEAM, { bevel: 0.03, wobble: 0.008, shade: 0.03 }); for (const z of [-1, 1]) m.box([0.12, 0.52, 0.09], [x, H - 0.4, z * (IN_Z - 0.2)], BEAM, { bevel: 0.02, turn: [z * 0.78, 0, 0], shade: 0.03 }) }
  for (const x of [-2.68, -0.55, 0.55, 2.68]) m.box([0.11, 0.11, IN_Z * 2], [x, H - 0.082, 0], BEAM, { bevel: 0.02, shade: 0.06 })
}
// Boards, head, sill and apron round a window, standing well proud of the wall.
function casing(m, { x, y, w, h }) {
  for (const q of [-1, 1]) { m.box([0.11, h + 0.06, 0.05], [x + q * (w / 2 + 0.045), y, 0.058], TRIM, { bevel: 0.014, shade: 0.04 }); m.box([0.03, h, 0.1], [x + q * (w / 2 - 0.008), y, 0.02], PALE, { bevel: 0.006, shade: 0.04 }) }
  m.box([w, 0.03, 0.1], [x, y + h / 2 - 0.008, 0.02], PALE, { bevel: 0.006, shade: 0.04 })
  m.box([w + 0.3, 0.12, 0.066], [x, y + h / 2 + 0.07, 0.062], TRIM, { bevel: 0.018, shade: 0.04 })
  m.box([w + 0.24, 0.05, 0.24], [x, y - h / 2 - 0.018, 0.022], PALE, { bevel: 0.018, shade: 0.04 })
  m.box([w + 0.2, 0.1, 0.04], [x, y - h / 2 - 0.09, 0.058], TRIM, { bevel: 0.014, shade: 0.04 })
}
// Narrow boards from the back wall toward you, with the joints scattered. What shows between them is the dark below.
function flooring(m, rand, x0, x1) {
  m.box([x1 - x0, 0.02, IN_Z * 2], [(x0 + x1) / 2, FLOOR - 0.022, 0], SOIL, { bevel: 0.001, shade: 0 })
  for (let z = -IN_Z, k = 0; z < IN_Z - 0.01; k++) {
    const wide = Math.min(0.108 + (k % 3) * 0.007, IN_Z - z)
    for (let x = x0 - (x0 < 0 ? rand() * 1.4 : 0); x < x1;) {
      const long = 1.1 + rand() * 1.3, a = Math.max(x, x0), b = Math.min(x + long, x1)
      if (b - a > 0.04) m.box([b - a - 0.0025, 0.022, wide - 0.0032 - rand() * 0.002], [(a + b) / 2, FLOOR - 0.011 - rand() * 0.0016, z + wide / 2], pick(rand, BOARDS), { bevel: 0.0028, shade: 0.1 })
      x += long
    }
    z += wide
  }
}

// ---- Cloth ------------------------------------------------------------------------------------

const RED = '#c4573f'
// A rod on brackets, rings along it, and a pair of curtains gathered from them.
function drapes(smooth, cloth, { x, side }, k) {
  const z = side * IN_Z, into = -side, at = z + into * 0.205, world = x * -side, n = bumps(700 + k), fine = isTouchDevice() ? [30, 7] : [54, 12]
  smooth.add(new THREE.CylinderGeometry(0.0145, 0.0145, 1.82, 14), IRON, [world, 2.66, at], [0, 0, Math.PI / 2])
  for (const q of [-1, 1]) {
    smooth.add(lathe([[0.001, 0.07], [0.014, 0.062], [0.027, 0.038], [0.014, 0.014], [0.02, 0.006], [0.02, 0]], 16), BRASS, [world + q * 0.91, 2.66, at], [0, 0, -q * Math.PI / 2])
    smooth.add(tube([[world + q * 0.84, 2.6, z + into * 0.03], [world + q * 0.84, 2.6, z + into * 0.14], [world + q * 0.84, 2.645, at]], 0.009), IRON); smooth.add(lathe([[0.001, 0.012], [0.028, 0.01], [0.03, 0]], 16), IRON, [world + q * 0.84, 2.6, z + into * 0.04], [into * Math.PI / 2, 0, 0])
    const middle = world + q * 0.655, folds = 5.5
    for (let i = 0; i < 6; i++) smooth.add(new THREE.TorusGeometry(0.021, 0.0035, 6, 18), BRASS, [middle + (i / 5 - 0.5) * 0.29, 2.652, at], [0, Math.PI / 2 + 0.2, 0])
    const long = 1.46 + q * 0.012, place = (u, v) => {
      const a = (u - 0.5), gathered = 1 - v, deep = 0.026 + v * 0.018 + n(u * 3 + q, v * 1.5) * 0.012, ripple = Math.sin((u * folds + n(u * 2 + q * 5, v * 1.2 + 4) * 0.35 + 0.12 * q) * TAU)
      // Hooked up to the rings at the top, then falling in folds that loosen on the way down.
      const hook = Math.exp(-v * 26) * 0.012 * (1 - Math.cos(u * 5 * TAU))
      return V(middle + a * (0.3 + v * 0.07 + gathered * 0.0) + ripple * 0.012 * v + q * v * 0.012, 2.628 - hook - v * long + n(u * 4, 9) * 0.012 * v, at + into * (ripple * deep + (n(u * 5, v * 3 + q * 2) - 0.5) * 0.014))
    }
    const hem = new THREE.Color(RED).multiplyScalar(0.8), plain = new THREE.Color(RED)
    cloth.sheet(...fine, place, { tone: (_, v) => (v > 0.94 || v < 0.04 ? hem : plain), thick: 0.006, size: [0.95, long], coarse: 0.55, sheer: 0.1, hang: (_, v) => v })
  }
}

const rug = { x: 0.7, z: 0.1, r: 1.66 }
function buildRug(cloth) {
  const mat = new Fabric(), n = bumps(811), ring = isTouchDevice() ? [20, 72] : [30, 120]
  // One corner has been kicked up into a wrinkle that nobody has smoothed out.
  const rise = (x, z) => { const along = (x - 1.05) * 0.5 + (z - 0.72) * 0.866, over = (x - 1.05) * 0.866 - (z - 0.72) * 0.5; return 0.042 * Math.exp(-((over / 0.052) ** 2)) * Math.exp(-((along / 0.36) ** 4)) }
  const place = (u, v) => {
    const a = u * TAU, r = Math.sin(v * Math.PI / 2) * rug.r * (1 + (n(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5) - 0.5) * 0.012), x = Math.cos(a) * r, z = Math.sin(a) * r
    return V(rug.x + x, FLOOR + 0.022 * Math.min(1, (rug.r * 1.004 - r) / 0.03 + 0.25) + rise(x, z) + n(x * 1.4 + 9, z * 1.4 + 9) * 0.005, rug.z + z)
  }
  mat.sheet(ring[1], ring[0], place, { size: [TAU * 1.1, rug.r], thick: -0.014, coarse: 1.9 })
  const g = mat.geometry(), P = g.attributes.position, N = g.attributes.normal, row = ring[0] + 1, uv = g.attributes.uv, weave = g.attributes.aUv
  for (let i = 0; i < P.count; i++) { const x = P.getX(i) - rug.x, z = P.getZ(i) - rug.z; uv.setXY(i, x / rug.r / 2.02 + 0.5, z / rug.r / 2.02 + 0.5); weave.setXY(i, x, z) }
  // Where the round closes, both edges face the same way, so the join can't be seen.
  for (const layer of [0, (ring[1] + 1) * row]) for (let j = 0; j < row; j++) { const a = layer + j, b = a + ring[1] * row, q = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, q.x, q.y, q.z); N.setXYZ(b, q.x, q.y, q.z) }
  // A fringe of knotted threads all the way round, none lying quite straight.
  const rand = mulberry32(812), many = isTouchDevice() ? 120 : 250, pale = new THREE.Color('#e3d3ae')
  for (let k = 0; k < many; k++) {
    const a = ((k + rand() * 0.5) / many) * TAU, long = 0.075 + rand() * 0.035, lean = (rand() - 0.5) * 0.7, out = V(Math.cos(a), 0, Math.sin(a)), across = V(-out.z, 0, out.x), from = out.clone().multiplyScalar(rug.r - 0.012)
    cloth.sheet(3, 1, (u, v) => from.clone().addScaledVector(out, u * long).addScaledVector(across, lean * u * u * long + (v - 0.5) * (0.012 + u * 0.007)).add(V(rug.x, FLOOR + 0.014 - u * 0.009 + Math.sin(u * 3) * 0.003, rug.z)), { tone: () => pale, thick: 0.006, size: [0.1, 0.02], coarse: 0.3 })
  }
  return g
}

function bed(m, smooth, cloth, rand) {
  const [bx, bz] = ROOM.bed, n = bumps(821), at = placed(bx, 0, bz)
  m.at(at, () => {
    for (const [x, tall] of [[-1.15, 1.07], [1.15, 0.66]]) {
      for (const z of [-1, 1]) { m.beam(chamfered(-0.05, 0.05, -0.05, 0.05, 0.014), (u, v, e) => V(x + u, e ? tall : 0.02, z * 0.57 + v), OAK[0], 0.05); smooth.add(lathe([[0.001, 0.07], [0.022, 0.066], [0.036, 0.044], [0.024, 0.016], [0.04, 0.008], [0.04, 0]], 20), OAK[0], [x, tall, z * 0.57], [0, 0, 0], { frame: at }) }
      const low = x < 0 ? 0.42 : 0.2, high = tall - 0.09
      for (let k = 0; k < 7; k++) m.box([0.035, high - low - (k % 2) * 0.006, 0.146], [x, (high + low) / 2, (k - 3) * 0.15], pick(rand, OAK), { bevel: 0.01, shade: 0.09 })
      m.box([0.075, 0.1, 1.05], [x, high, 0], OAK[1], { bevel: 0.022, shade: 0.03 }); m.box([0.06, 0.09, 1.05], [x, low, 0], OAK[1], { bevel: 0.018, shade: 0.03 })
    }
    for (const z of [-1, 1]) m.box([2.2, 0.2, 0.05], [0, 0.27, z * 0.565], OAK[2], { bevel: 0.016, shade: 0.04 })
    for (let k = 0; k < 9; k++) m.box([0.1, 0.022, 1.08], [-0.98 + k * 0.245, 0.345, 0], PALE, { bevel: 0.006, shade: 0.1 })
  })
  const top = 0.565
  // The mattress sinks a little where it's slept on, and its sheet is tucked in loosely.
  const sag = (x, z) => -0.018 * Math.exp(-(((x + 0.35) / 0.55) ** 2 + (z / 0.3) ** 2)) + (n(x * 3.1 + 4, z * 3.4 + 7) - 0.5) * 0.014
  cloth.add(new RoundedBoxGeometry(2.17, 0.21, 1.09, 10, 0.07), '#efe6d2', [bx, top - 0.105, bz], { coarse: 0.5, bend: (p) => (p.y > 0.03 ? p.add(V(0, sag(p.x, p.z), 0)) : p) })
  // A pillow: two puffed sheets sewn round the edge, pinched at the corners, with the hollow a head has left.
  const pw = 0.44, pd = 0.76, puff = (u, v) => { const a = 1 - Math.abs(u * 2 - 1) ** 3.2, b = 1 - Math.abs(v * 2 - 1) ** 3.6; return Math.sqrt(Math.max(0, a * b)) }, pil = (s) => (u, v) => {
    const a = u * 2 - 1, b = v * 2 - 1, pinch = 1 - 0.07 * (1 - Math.abs(a) ** 2) * Math.abs(b) ** 6 - 0.07 * (1 - Math.abs(b) ** 2) * Math.abs(a) ** 6, h = puff(u, v), dent = s > 0 ? 0.066 * Math.exp(-((a / 0.5) ** 2 + ((b - 0.08) / 0.42) ** 2)) : 0
    return V(bx - 0.82 + (a * pw * pinch) / 2, top + 0.055 + s * h * (s > 0 ? 0.1 : 0.05) - dent + (n(u * 4 + 20, v * 6 + s * 9) - 0.5) * 0.02 * h * s + Math.sin(a * 2.4) * 0.008, bz + (b * pd * pinch) / 2)
  }
  cloth.sheet(22, 30, (u, v) => pil(1)(1 - u, v), { hex: '#f6f0e2', size: [pw, pd], coarse: 0.42, under: (u, v) => pil(-1)(1 - u, v) })
  // A wool blanket over the foot of the bed, hanging down both sides, and turned back on itself at the top.
  const x0 = -0.36, x1 = 1.07, half = 0.555, drop = 0.27, arc = half * 2 + drop * 2, stripe = [new THREE.Color('#b8473a'), new THREE.Color('#ead9b4'), new THREE.Color('#2b7f78')]
  // Long soft creases, where the wool has been pulled and pushed about.
  const ridge = (a, b) => (1 - Math.abs(2 * n(a, b) - 1)) ** 4
  const drape = (x, s, lift = 0) => {
    const d = (s - 0.5) * arc, z = Math.min(half, Math.abs(d)), down = Math.max(0, Math.abs(d) - half), q = Math.sign(d) || 1, round = Math.min(1, down / 0.07), crease = (n(x * 2.6 + 40, d * 2.2 + 12) - 0.5) * 0.034 + ridge(x * 2.3 + d * 1.6 + 7, d * 2.1 - x * 0.9 + 3) * 0.027 + ridge(x * 4.3 - d * 2.6 + 31, d * 3.1 + x * 1.7) * 0.014
    const hang = Math.min(1, down / 0.16), wave = Math.sin(x * 17 + n(x * 2, q * 3) * 4) * 0.016 * hang
    return V(bx + x + (n(d * 3, x * 2 + 30) - 0.5) * 0.015, top + 0.022 + lift + (crease + sag(x, d)) * (1 - hang * 0.8) - down * 0.94 - round * 0.012 + (down > 0 ? (n(x * 3, q * 5) - 0.5) * 0.03 * hang : 0), bz + q * (z + 0.012 + Math.sin(round * Math.PI / 2) * 0.05 + wave + lift * round))
  }
  const fine = isTouchDevice() ? [26, 30] : [46, 52], band = (x) => (x > 0.9 ? 0 : x > 0.84 ? 1 : x > 0.72 ? 0 : x > 0.69 ? 1 : 0)
  cloth.sheet(...fine, (u, v) => drape(x0 + u * (x1 - x0), 1 - v), { tone: (u) => stripe[band(u)], thick: 0.016, size: [x1 - x0, arc], coarse: 1.25 })
  cloth.sheet(16, fine[1], (u, v) => { const t = u * 1.12, turn = t < 0.12 ? t / 0.12 : 1, x = t < 0.12 ? x0 - Math.sin(turn * Math.PI) * 0.018 : x0 + (t - 0.12) * 0.27; return drape(x, 1 - v, (1 - Math.cos(turn * Math.PI)) * 0.015) }, { tone: (u) => (u > 0.9 ? stripe[2] : stripe[1]), thick: 0.014, size: [0.3, arc], coarse: 1.25 })
}

// ---- Furniture --------------------------------------------------------------------------------

function book(m, rand, frame, { wide, tall, deep }) {
  const hex = pick(rand, COVERS), board = 0.0045, gold = rand() < 0.5 ? BRASS : WAX
  m.at(frame, () => {
    for (const q of [-1, 1]) m.box([board, tall, deep], [q * (wide / 2 - board / 2), tall / 2, 0], hex, { bevel: 0.0018, shade: 0.03 })
    m.box([wide - board * 2 - 0.002, tall - 0.014, deep - 0.012], [0, tall / 2, 0.004], PAPER, { bevel: 0.002, shade: 0.05 })
    // The spine, rounded from being opened, with raised bands and a label.
    m.beam([[-wide / 2, 0], [-wide * 0.32, -0.0075], [0, -0.011], [wide * 0.32, -0.0075], [wide / 2, 0]], (u, v, e) => V(u, e ? tall : 0, -deep / 2 + v), hex, 0.03)
    if (wide > 0.03) for (const t of rand() < 0.5 ? [0.16, 0.8] : [0.84]) m.box([wide * 0.8, 0.006, 0.004], [0, tall * t, -deep / 2 - 0.0105], gold, { bevel: 0.0015, shade: 0 })
    if (wide > 0.042 && rand() < 0.45) m.box([wide * 0.62, tall * 0.2, 0.003], [0, tall * 0.56, -deep / 2 - 0.0108], rand() < 0.5 ? PAPER : DARK, { bevel: 0.001, shade: 0.05 })
  })
}
// Seen from the room its front is at -z.
function bookshelf(m, smooth, rand) {
  const at = placed(...[ROOM.shelf[0], 0, ROOM.shelf[1]]), levels = [0.165, 0.69, 1.22, 1.75], clear = 0.47
  m.at(at, () => {
    for (let k = 0; k < 9; k++) m.box([0.196, 2.2, 0.018], [(k - 4) * 0.198, 1.24, 0.165], pick(rand, OAK), { bevel: 0.004, shade: 0.1 })
    for (const x of [-0.885, 0.885]) m.box([0.05, 2.28, 0.35], [x, 1.21, 0], OAK[0], { bevel: 0.012, shade: 0.03 })
    for (const y of [...levels, 2.28]) m.box([1.73, 0.036, 0.335], [0, y - 0.018, 0.0], OAK[1], { bevel: 0.01, shade: 0.05 })
    m.box([1.9, 0.055, 0.4], [0, 2.36, -0.005], OAK[2], { bevel: 0.018, shade: 0.03 }); m.box([1.84, 0.05, 0.37], [0, 2.315, -0.002], OAK[0], { bevel: 0.016, shade: 0.03 }); m.box([1.8, 0.1, 0.34], [0, FLOOR + 0.04, 0.005], OAK[0], { bevel: 0.014, shade: 0.03 })
  })
  const put = (x, y, z = 0, turn = 0, lean = 0) => at.clone().multiply(placed(x, y, z, turn, lean))
  // Each shelf has its own gap, kept for something to look at.
  const gaps = [[0.34, 0.74], [-0.72, -0.32], [0.05, 0.42], [-0.2, 0.22]]
  levels.forEach((y, row) => {
    for (let x = -0.845; x < 0.82;) {
      const [a, b] = gaps[row], wide = 0.022 + rand() ** 1.5 * 0.05, tall = Math.min(clear - 0.03, 0.235 + rand() * 0.17), deep = 0.17 + rand() * 0.075
      if (x + wide > a && x < b) { x = b + 0.004; continue }
      if (x + wide > 0.855) break
      const last = x + wide + 0.05 > a && x < a, lean = last ? -0.16 - rand() * 0.08 : rand() < 0.12 ? -0.05 : 0
      // A leaning book turns about its lower corner, and takes up more of the shelf for it.
      const room = lean ? Math.sin(-lean) * tall + 0.004 : 0
      if (last && x + wide + room > b) { x = b + 0.004; continue }
      book(m, rand, put(x + wide / 2 + (last ? 0 : room * 0.5), y, -0.055 + deep / 2 - 0.085 + rand() * 0.016, 0, last ? -lean * -1 : lean), { wide, tall, deep })
      x += wide + 0.0015 + (last ? 0 : room * 0.6)
    }
  })
  // A globe on a brass stand.
  const g = put(0.56, levels[0], -0.03)
  smooth.add(lathe([[0.001, 0.022], [0.03, 0.02], [0.058, 0.008], [0.06, 0]], 22), DARK, [0, 0, 0], [0, 0, 0], { frame: g }); smooth.add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10), BRASS, [0, 0.05, 0], [0, 0, 0], { frame: g })
  smooth.add(new THREE.SphereGeometry(0.092, 26, 18), GLAZE, [0, 0.185, 0], [0, 0, 0.4], { frame: g }); smooth.add(new THREE.TorusGeometry(0.104, 0.005, 8, 34, Math.PI * 1.15), BRASS, [0, 0.185, 0], [0, 0, -2.05], { frame: g })
  for (const [a, b, s] of [[0.4, 0.5, 1], [1.9, 0.1, 0.8], [3.5, 0.45, 0.9], [4.6, -0.35, 0.8], [5.6, 0.1, 0.6]]) smooth.add(new THREE.SphereGeometry(0.0932, 10, 8, a, 0.65 * s, Math.PI / 2 - b - 0.3, 0.55 * s), PALE, [0, 0.185, 0], [0, 0, 0.4], { frame: g })
  // A clay vase with dry twigs.
  const v = put(-0.52, levels[1], -0.03)
  smooth.add(lathe([[0.03, 0.17], [0.034, 0.18], [0.041, 0.176], [0.032, 0.15], [0.03, 0.135], [0.062, 0.085], [0.066, 0.055], [0.045, 0.01], [0.04, 0], [0.001, 0]], 26), CLAY, [0, 0, 0], [0, 0, 0], { frame: v })
  m.at(v, () => { for (let k = 0; k < 6; k++) { const a = k * 1.1, l = 0.16 + (k % 3) * 0.035; rod(m, V(Math.cos(a) * 0.01, 0.12, Math.sin(a) * 0.01), V(Math.cos(a) * 0.055, 0.17 + l, Math.sin(a) * 0.035), 0.0032, 0.0018, BARKY, { sides: 5 }); for (let i = 0; i < 4; i++) m.add(new THREE.IcosahedronGeometry(0.009, 0), pick(rand, [WAX, PALE, CORAL]), { at: [Math.cos(a) * (0.03 + i * 0.008), 0.2 + l * (0.25 + i * 0.2), Math.sin(a) * (0.02 + i * 0.005)] }) } })
  // Three books lying down with a stub of candle on them.
  for (let k = 0; k < 3; k++) book(m, rand, put(0.235 - k * 0.006, levels[2] + 0.018 + k * 0.037, -0.03, 0.06 - k * 0.07).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)).multiply(new THREE.Matrix4().setPosition(0, -0.14 + k * 0.008, 0)), { wide: 0.034, tall: 0.28 - k * 0.022, deep: 0.2 - k * 0.012 })
  const c = put(0.25, levels[2] + 0.112, -0.03)
  smooth.add(lathe([[0.001, 0.008], [0.045, 0.008], [0.052, 0.016], [0.056, 0.014], [0.046, 0], [0.001, 0]], 24), BRASS, [0, 0, 0], [0, 0, 0], { frame: c }); smooth.add(lathe([[0.001, 0.088], [0.014, 0.085], [0.02, 0.09], [0.021, 0.08], [0.021, 0.004]], 18), WAX, [0, 0, 0], [0, 0, 0], { frame: c }); smooth.add(new THREE.CylinderGeometry(0.0015, 0.0015, 0.016, 5), INK, [0, 0.094, 0], [0.2, 0, 0], { frame: c })
  // And a little boat, whittled from a stick.
  const b = put(0.0, levels[3], -0.03, 0.25)
  m.at(b, () => {
    for (const q of [-1, 1]) m.box([0.022, 0.03, 0.07], [q * 0.06, 0.015, 0], DARK, { bevel: 0.005 })
    m.beam([[-0.14, 0.085], [0.15, 0.09], [0.1, 0.034], [-0.1, 0.03]], (x, y, e) => V(x, y, (e ? 1 : -1) * (0.034 - Math.max(0, x - 0.06) * 0.28)), PALE, 0.03); rod(m, V(0.01, 0.08, 0), V(0.012, 0.37, 0), 0.0045, 0.003, DARK, { sides: 7 })
    m.beam([[0.024, 0.115], [0.118, 0.12], [0.024, 0.34]], (x, y, e) => V(x, y, e * 0.005 + Math.sin((x - 0.02) * 24) * 0.008), PAPER, 0.02); m.beam([[0.0, 0.13], [-0.088, 0.13], [0.0, 0.31]], (x, y, e) => V(x, y, e * 0.005 - Math.sin(x * 24) * 0.006), PAPER, 0.02)
  })
}

function stove(m, smooth, rand) {
  const at = placed(ROOM.stove[0], 0, ROOM.stove[1]), plate = (size, pos, hex = IRON, o = {}) => m.box(size, pos, hex, { bevel: 0.012, shade: 0.04, ...o }), turned = (g, hex, pos, turn) => smooth.add(g, hex, pos, turn, { frame: at })
  m.at(at, () => {
    // It stands on flagstones.
    for (const [x, z, w, d] of [[-0.26, -0.25, 0.48, 0.46], [0.235, -0.27, 0.49, 0.42], [-0.225, 0.235, 0.55, 0.48], [0.275, 0.22, 0.41, 0.52]]) m.box([w - 0.008, 0.05, d - 0.008], [x, FLOOR + 0.022, z], pick(rand, STONES), { bevel: 0.012, wobble: 0.006, shade: 0.08 })
    // The firebox: plates with a cavity between them, open at the front.
    plate([0.03, 0.62, 0.56], [-0.265, 0.58, 0]); plate([0.56, 0.62, 0.03], [0, 0.58, -0.265]); plate([0.56, 0.62, 0.03], [0, 0.58, 0.265]); plate([0.56, 0.04, 0.56], [0, 0.29, 0]); plate([0.56, 0.03, 0.56], [0, 0.875, 0])
    plate([0.035, 0.145, 0.56], [0.268, 0.355, 0]); plate([0.035, 0.11, 0.56], [0.268, 0.835, 0]); for (const z of [-1, 1]) plate([0.035, 0.36, 0.1], [0.268, 0.6, z * 0.23])
    // Top and bottom mouldings, and panels cast into the sides.
    plate([0.68, 0.035, 0.68], [0, 0.915, 0], IRON, { bevel: 0.016 }); plate([0.62, 0.03, 0.62], [0, 0.884, 0]); plate([0.63, 0.035, 0.63], [0, 0.275, 0], IRON, { bevel: 0.016 })
    for (const z of [-1, 1]) { plate([0.4, 0.4, 0.014], [0, 0.58, z * 0.284], IRON_PALE); plate([0.3, 0.3, 0.014], [0, 0.58, z * 0.291]) }
    // The door: a heavy frame round the glass, two hinges, and a latch with a coiled handle that stays cool.
    for (const q of [-1, 1]) { plate([0.03, 0.045, 0.43], [0.3, 0.6 + q * 0.178, 0], IRON_PALE); plate([0.03, 0.4, 0.045], [0.3, 0.6, q * 0.192], IRON_PALE); plate([0.03, 0.06, 0.05], [0.298, 0.6 + q * 0.12, 0.235]) }
    for (let k = 0; k < 3; k++) plate([0.012, 0.014, 0.16], [0.289, 0.325 + k * 0.026, 0], INK, { bevel: 0.003 })
    plate([0.02, 0.05, 0.13], [0.292, 0.352, 0], IRON_PALE, { bevel: 0.006 })
  })
  for (const q of [-1, 1]) turned(new THREE.CylinderGeometry(0.012, 0.012, 0.075, 12), IRON, [0.318, 0.6 + q * 0.12, 0.222])
  turned(tube([[0.31, 0.6, -0.2], [0.345, 0.6, -0.2], [0.35, 0.585, -0.205], [0.352, 0.53, -0.21]], 0.007), IRON)
  for (let k = 0; k < 7; k++) turned(new THREE.TorusGeometry(0.0115, 0.0036, 6, 14), BRASS, [0.352, 0.58 - k * 0.0078, -0.2065], [Math.PI / 2, 0, 0])
  // Curved legs, and a row of rivets along every seam.
  for (const x of [-1, 1]) for (const z of [-1, 1]) { turned(tube([[x * 0.22, 0.28, z * 0.22], [x * 0.268, 0.24, z * 0.268], [x * 0.252, 0.17, z * 0.252], [x * 0.275, FLOOR + 0.05, z * 0.275]], 0.024, 10, 14), IRON); turned(lathe([[0.001, 0.022], [0.026, 0.02], [0.038, 0.008], [0.038, 0]], 16), IRON, [x * 0.277, FLOOR + 0.044, z * 0.277]) }
  const rivet = (x, y, z, turn) => turned(new THREE.SphereGeometry(0.0092, 10, 6, 0, TAU, 0, Math.PI / 2), IRON_PALE, [x, y, z], turn)
  for (let k = 0; k < 7; k++) { const t = (k / 6 - 0.5) * 0.48; for (const z of [-1, 1]) for (const y of [0.315, 0.842]) rivet(t, y, z * 0.28, [z * Math.PI / 2, 0, 0]); for (const y of [0.405, 0.862]) rivet(0.285, y, t, [0, 0, -Math.PI / 2]) }
  for (let k = 0; k < 5; k++) for (const z of [-1, 1]) { const y = 0.46 + k * 0.07; for (const x of [-1, 1]) rivet(x * 0.24, y, z * 0.28, [z * Math.PI / 2, 0, 0]); rivet(0.285, y, z * 0.266, [0, 0, -Math.PI / 2]) }
  // The flue, in lengths with a collar at each joint, a damper, and a plate where it goes through the roof.
  turned(new THREE.CylinderGeometry(0.083, 0.083, H - 0.9, 30), IRON, [0, (H + 0.9) / 2, 0]); turned(lathe([[0.084, 0.1], [0.098, 0.085], [0.125, 0.02], [0.13, 0]], 30), IRON, [0, 0.93, 0]); turned(lathe([[0.084, 0.05], [0.16, 0.05], [0.165, 0.02], [0.084, 0]], 30), IRON_PALE, [0, H - 0.08, 0])
  for (const y of [1.6, 2.5]) { turned(lathe([[0.083, 0.055], [0.09, 0.05], [0.09, 0.005], [0.083, 0]], 30), IRON_PALE, [0, y, 0]); for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.3; rivet(Math.cos(a) * 0.089, y + 0.028, Math.sin(a) * 0.089, [0, -a, -Math.PI / 2]) } }
  turned(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 8), IRON_PALE, [0.12, 1.36, 0], [0, 0, Math.PI / 2]); turned(new THREE.TorusGeometry(0.021, 0.0045, 7, 18), BRASS, [0.192, 1.36, 0])
  // Firewood, stacked against the wall within reach: whole logs, split ones, and a fallen one.
  const stack = [-2.28, 2.99], r = 0.052
  ;[5, 4, 3].forEach((n, row) => { for (let k = 0; k < n; k++) {
    const x = stack[0] + (k - (n - 1) / 2) * r * 2.02, y = FLOOR + r + row * r * 1.72, z = stack[1] + (rand() - 0.5) * 0.035, size = r * (0.88 + rand() * 0.2)
    if ((k + row) % 3 === 1) m.at(placed(x, y, z, Math.PI / 2 + (rand() - 0.5) * 0.05, 0, rand() * 6), () => { m.beam([[-size, -size * 0.55], [size, -size * 0.55], [size * 0.2, size * 0.95], [-size * 0.35, size * 0.85]], (u, v, e) => V((e - 0.5) * 0.4, v, u), rand() < 0.5 ? SPLIT : PALE, 0.1) })
    else m.at(placed(x, y, z, Math.PI / 2 + (rand() - 0.5) * 0.06, 0, rand() * 6), () => log(m, { length: 0.4, radius: size, seed: 900 + row * 9 + k, sides: 11 }))
  } })
  m.at(placed(-2.47, FLOOR + 0.047, 2.56, 1.15), () => log(m, { length: 0.34, radius: 0.046, seed: 950, sides: 11 }))
}
// What's inside the stove, measured from the middle of its door. It has a skin of its own, since it's lit by its own fire.
function hearth() {
  const m = mesher(861), heat = [], mark = (h) => { while (heat.length < m.positions.length / 3) heat.push(h) }
  const wall = (size, at, hex) => m.box(size, at, hex, { bevel: 0.004, shade: 0.1 })
  for (let y = 0; y < 5; y++) for (let k = 0; k < 4; k++) wall([0.02, 0.071, 0.115], [-0.235, -0.21 + y * 0.076, (k - 1.5) * 0.12 + (y % 2 ? 0.03 : -0.03)], '#b58a6c')
  for (const z of [-1, 1]) for (let y = 0; y < 5; y++) for (let k = 0; k < 4; k++) wall([0.118, 0.071, 0.02], [-0.18 + k * 0.122 + (y % 2 ? 0.03 : -0.02), -0.21 + y * 0.076, z * 0.24], '#a87e62')
  wall([0.5, 0.02, 0.5], [0, 0.25, 0], '#6e5a50')
  mark(0)
  // Ash, drifted up against the sides and still warm in the middle.
  const n = bumps(862), ash = (x, z) => -0.245 + n(x * 16 + 5, z * 16 + 5) * 0.03 + Math.max(0, Math.hypot(x, z) - 0.1) * 0.13, step = 0.5 / 12
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => { const x = a * step - 0.25, z = b * step - 0.25; return V(x, ash(x, z), z) }); m.begin(ASH, q[0], V(1, 0, 0), 0.3); m.face(q, V(q[0].x, -2, q[0].z), new THREE.Color(ASH)); mark(Math.max(0, 0.75 - Math.hypot(q[0].x, q[0].z) * 5)) }
  for (const [x, y, z, turn, tilt, r, h] of [[-0.02, -0.175, 0.075, 1.5, 0.05, 0.05, 0.95], [-0.05, -0.18, -0.075, 1.72, -0.04, 0.046, 0.8], [0.0, -0.095, 0.0, 1.25, 0.13, 0.043, 1]]) { m.at(placed(x, y, z, turn, tilt), () => log(m, { length: 0.34, radius: r, seed: 870 + Math.round(r * 1000), hex: '#4a3a30', sides: 12 })); mark(h) }
  const g = m.geometry()
  return g.setAttribute('aHeat', new THREE.Float32BufferAttribute(heat, 1))
}

function desk(m, smooth, rand) {
  const [dx, dz] = ROOM.desk, at = placed(dx, 0, dz), turned = (g, hex, pos, turn) => smooth.add(g, hex, pos, turn, { frame: at }), top = 0.81
  m.at(at, () => {
    for (let k = 0; k < 4; k++) m.box([0.204, 0.045, 1.82], [(k - 1.5) * 0.207, top - 0.0225, 0], OAK[k % 3], { bevel: 0.007, shade: 0.06 })
    for (const z of [-1, 1]) m.box([0.85, 0.048, 0.09], [0, top - 0.023, z * 0.955], OAK[1], { bevel: 0.012, shade: 0.03 })
    for (const x of [-0.36, 0.36]) for (const z of [-0.9, 0.9]) m.beam(chamfered(-0.04, 0.04, -0.04, 0.04, 0.01), (u, v, e) => V(x + u * (e ? 0.62 : 1), e ? FLOOR - 0.01 : top - 0.045, z + v * (e ? 0.62 : 1)), DARK, 0.05)
    for (const z of [-0.9, 0.9]) m.box([0.64, 0.11, 0.028], [0, top - 0.1, z], OAK[0], { bevel: 0.008 })
    m.box([0.028, 0.11, 1.72], [-0.36, top - 0.1, 0], OAK[0], { bevel: 0.008 })
    // One wide drawer, left open a finger's width, between two fixed fronts.
    for (const z of [-1, 1]) m.box([0.028, 0.13, 0.5], [0.365, top - 0.11, z * 0.6], OAK[0], { bevel: 0.008 })
    m.box([0.024, 0.118, 0.67], [0.405, top - 0.108, 0], OAK[2], { bevel: 0.01, shade: 0.03 }); for (const z of [-1, 1]) m.box([0.3, 0.09, 0.014], [0.255, top - 0.11, z * 0.318], PALE, { bevel: 0.003 }); m.box([0.3, 0.012, 0.63], [0.255, top - 0.15, 0], PALE, { bevel: 0.003 })
  })
  for (const z of [-0.16, 0.16]) turned(lathe([[0.001, 0.034], [0.014, 0.031], [0.019, 0.022], [0.012, 0.012], [0.008, 0.008], [0.016, 0]], 18), BRASS, [0.417, top - 0.108, z], [0, 0, -Math.PI / 2])
  turned(tube([[-0.19, top + 0.01, -0.22], [-0.26, top + 0.006, -0.235], [-0.34, top + 0.006, -0.19], [-0.425, top + 0.004, -0.23], [-0.45, top - 0.05, -0.235], [-0.43, 0.5, -0.2], [-0.415, 0.3, -0.26], [-0.42, 0.32, -0.3]], 0.0048, 7, 50), INK); m.box([0.022, 0.11, 0.075], [-IN_X + 0.055, 0.35, dz - 0.3], PAPER, { bevel: 0.006 })
  // A notebook lying open-handed beside a closed one, and a pen across it.
  m.at(placed(dx + 0.02, top, dz - 0.72, 0.12), () => {
    for (const [y, w, d, hex, t] of [[0.0125, 0.24, 0.32, COVERS[2], 0], [0.0355, 0.215, 0.29, COVERS[3], 0.16]]) m.at(placed(0, y, 0, t), () => { for (const q of [-1, 1]) m.box([w, 0.004, d], [0, q * 0.0095, 0], hex, { bevel: 0.0015, shade: 0.03 }); m.box([w - 0.01, 0.015, d - 0.012], [0.002, 0, 0], PAPER, { bevel: 0.002, shade: 0.02 }); m.box([0.005, 0.022, d], [-w / 2, 0, 0], hex, { bevel: 0.002 }) })
    m.box([0.004, 0.001, 0.07], [0.03, 0.047, 0.168], CORAL, { bevel: 0.0004 })
    rod(m, V(0.05, 0.0515, -0.09), V(-0.045, 0.0515, 0.045), 0.0046, 0.0046, INK, { sides: 9 }); rod(m, V(-0.045, 0.0515, 0.045), V(-0.0525, 0.0505, 0.0557), 0.0044, 0.0008, BRASS, { sides: 9 }); m.box([0.003, 0.0025, 0.036], [0.037, 0.0575, -0.07], BRASS, { bevel: 0.0008, turn: [0, -0.613, 0] })
  })
  // The mug, glazed, on a cork mat, with something hot in it.
  turned(lathe([[0.001, 0.006], [0.062, 0.006], [0.065, 0.003], [0.065, 0]], 26), PALE, [0.1, top, 0.87]); turned(lathe([[0.001, 0.016], [0.036, 0.016], [0.0415, 0.03], [0.043, 0.098], [0.0455, 0.101], [0.048, 0.098], [0.0475, 0.03], [0.04, 0.007], [0.001, 0.006]], 30), GLAZE, [0.1, top, 0.87]); turned(new THREE.CircleGeometry(0.0425, 24), SOIL, [0.1, top + 0.083, 0.87], [-Math.PI / 2, 0, 0])
  turned(tube([[0.1, top + 0.085, 0.916], [0.1, top + 0.089, 0.943], [0.1, top + 0.062, 0.955], [0.1, top + 0.034, 0.942], [0.1, top + 0.03, 0.914]], 0.0065, 9), GLAZE)
  accounts(m, smooth)
  lamps(m, smooth)
}

// The laptop: a shell with a keyboard let into it.
function laptop(m, smooth) {
  const at = placed(ROOM.desk[0], 0, ROOM.desk[1]), turned = (g, hex, pos, turn) => smooth.add(g, hex, pos, turn, { frame: at }), top = 0.81
  turned(new RoundedBoxGeometry(0.42, 0.018, 0.62, 3, 0.008), SHELL, [0.02, top + 0.011, 0]); turned(new RoundedBoxGeometry(0.014, 0.4, 0.62, 3, 0.006), SHELL, [-0.246, 1.021, 0], [0, 0, 0.24])
  m.at(at, () => {
    m.box([0.2, 0.002, 0.54], [-0.045, top + 0.0205, 0], SCREEN, { bevel: 0.0008, shade: 0 }); m.box([0.11, 0.002, 0.17], [0.145, top + 0.0205, 0], '#a9aeb8', { bevel: 0.0008, shade: 0 })
    for (let r = 0; r < 5; r++) for (let k = 0; k < 13; k++) if (r < 4 || k < 3 || k > 8 || k === 4) m.add(new THREE.BoxGeometry(0.031, 0.005, r === 4 && k === 4 ? 0.19 : 0.033), INK, { at: [-0.126 + r * 0.0395, top + 0.0235, r === 4 && k === 4 ? -0.01 : (k - 6) * -0.0405], shade: 0.05 })
  })
}

function stool(m) {
  // A dished seat on three splayed legs, with rungs between them.
  const [sx, sz] = ROOM.stool, seat = 0.44, legs = [0.5, 2.6, 4.7].map((a) => [Math.cos(a), Math.sin(a)])
  m.at(placed(sx, 0, sz), () => {
    for (const [x, z] of legs) rod(m, V(x * 0.1, seat - 0.02, z * 0.1), V(x * 0.185, FLOOR - 0.005, z * 0.185), 0.019, 0.0145, OAK[0], { sides: 10 })
    legs.forEach(([x, z], k) => { const [x2, z2] = legs[(k + 1) % 3], y = 0.2 + k * 0.025, r = 0.1 + ((seat - y) / (seat - FLOOR)) * 0.085; rod(m, V(x * r, y, z * r), V(x2 * r, y, z2 * r), 0.0095, 0.0095, PALE, { sides: 8 }) })
    m.add(lathe([[0.001, 0.0], [0.1, 0.004], [0.165, 0.012], [0.176, 0.006], [0.18, -0.008], [0.172, -0.026], [0.15, -0.034], [0.001, -0.034]], 30), OAK[2], { at: [0, seat, 0], shade: 0.02 })
  })
}

function lamps(m, smooth) {
  // A reading lamp on the back corner of the desk: a weighted foot, two arms and a metal shade.
  const [fx, fy, fz] = DESK_LAMP.foot, [lx, ly, lz] = DESK_LAMP.light
  smooth.add(lathe([[0.001, 0.035], [0.05, 0.034], [0.078, 0.022], [0.084, 0.008], [0.084, 0], [0.001, 0]], 30), GLAZE, [fx, fy, fz])
  smooth.add(tube([[fx, fy + 0.03, fz], [fx - 0.05, fy + 0.2, fz], [fx - 0.06, fy + 0.34, fz]], 0.0105), BRASS); smooth.add(tube([[fx - 0.06, fy + 0.34, fz], [fx + 0.03, fy + 0.49, fz + 0.01], [lx - 0.05, ly + 0.11, lz], [lx, ly + 0.07, lz]], 0.0095), BRASS)
  smooth.add(new THREE.SphereGeometry(0.021, 14, 10), BRASS, [fx - 0.06, fy + 0.34, fz]); smooth.add(lathe([[0.001, 0.1], [0.022, 0.1], [0.03, 0.075], [0.105, -0.035], [0.109, -0.04], [0.104, -0.041], [0.026, 0.066], [0.001, 0.07]], 32), GLAZE, [lx, ly, lz])
  // The bedside one, clipped to the headboard.
  const [bx, by, bz] = BED_LAMP.foot, [sx, sy, sz] = BED_LAMP.light
  m.box([0.12, 0.05, 0.06], [bx, by + 0.002, bz], IRON, { bevel: 0.012, shade: 0 }); smooth.add(tube([[bx, by + 0.02, bz], [bx - 0.01, by + 0.12, bz], [bx + 0.06, by + 0.19, bz], [sx, sy - 0.05, sz]], 0.0085), BRASS); smooth.add(lathe([[0.001, -0.02], [0.016, -0.022], [0.019, -0.05], [0.001, -0.055]], 14), BRASS, [sx, sy, sz])
  for (const [r, y] of [[0.0605, 0.083], [0.0985, -0.073]]) smooth.add(new THREE.TorusGeometry(r, 0.0045, 6, 30), CORAL, [sx, sy + y, sz], [Math.PI / 2, 0, 0])
}

function pendant(smooth) {
  // The one over the rug, which stays off.
  smooth.add(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 8), INK, [0.7, H - 0.16, 0.1]); smooth.add(lathe([[0.05, 0.02], [0.055, 0.016], [0.06, 0]], 20), BRASS, [0.7, H - 0.045, 0.1])
  smooth.add(lathe([[0.03, 0.15], [0.034, 0.155], [0.36, -0.15], [0.356, -0.158], [0.03, 0.142], [0.03, 0.15]], 40), CORAL, [0.7, H - 0.42, 0.1]); smooth.add(lathe([[0.001, 0.215], [0.026, 0.21], [0.036, 0.15], [0.036, 0.135], [0.001, 0.135]], 20), BRASS, [0.7, H - 0.42, 0.1])
}

// For the accounting half of the story: a ledger open beside the laptop, and a desk calculator. What's printed on them is
// drawn by `printed`, below.
export const LEDGER = { at: [ROOM.desk[0] + 0.1, 0.8325, ROOM.desk[1] + 0.52], turn: 0.1, page: [0.25, 0.168] }, CALCULATOR = { at: [ROOM.desk[0] + 0.3, 0.81, ROOM.desk[1] + 0.77], turn: -0.22 }, CLOCK = { at: [-IN_X + 0.075, 2.36, 0.94], r: 0.185 }
function accounts(m, smooth) {
  const { at: [x, , z], turn, page: [deep, wide] } = LEDGER
  m.at(placed(x, 0.81, z, turn), () => {
    m.box([deep + 0.022, 0.006, wide * 2 + 0.022], [0, 0.003, 0], '#4f6b45', { bevel: 0.002, shade: 0 }); for (const q of [-1, 1]) for (const k of [-1, 1]) m.box([0.032, 0.0074, 0.032], [k * (deep / 2 - 0.006), 0.0032, q * (wide - 0.006)], '#8f3a3a', { bevel: 0.002, turn: [0, 0.78, 0] })
    // Two thick halves of pages, swelling toward the spine.
    for (const q of [-1, 1]) m.beam([[0.002, 0.006], [wide, 0.006], [wide, 0.0165], [wide * 0.6, 0.0205], [0.02, 0.0205], [0.002, 0.013]], (u, v, e) => V((e - 0.5) * deep, v, q * u), PAPER, 0.01)
    m.box([0.16, 0.0012, 0.009], [0.16, 0.0215, 0.03], '#b04a36', { bevel: 0.0004, turn: [0, 0.1, 0] })
  })
  const { at: [cx, cy, cz], turn: lean } = CALCULATOR
  m.at(placed(cx, cy, cz, lean, 0.07), () => {
    m.box([0.155, 0.016, 0.1], [0, 0.011, 0], SCREEN, { bevel: 0.005, shade: 0 }); m.box([0.034, 0.005, 0.082], [-0.053, 0.0205, 0], INK, { bevel: 0.0015, shade: 0 })
    for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) m.box([0.0145, 0.006, 0.0165], [-0.022 + r * 0.0205, 0.021, (k - 1.5) * -0.0212], k === 3 ? '#d98a3a' : r === 0 ? '#8d949e' : '#dfe2e6', { bevel: 0.002, shade: 0.02 })
  })
}

// A round clock in an oak case. Its hands are apart, since they move.
function clock(smooth) {
  const { at, r } = CLOCK, facing = [0, 0, -Math.PI / 2]
  smooth.add(lathe([[0.001, 0.0], [r + 0.03, 0.0], [r + 0.036, 0.018], [r + 0.03, 0.042], [r + 0.012, 0.05], [r, 0.044], [r - 0.004, 0.03], [0.001, 0.03]], 48), DARK, [at[0] - 0.03, at[1], at[2]], facing)
  smooth.add(new THREE.TorusGeometry(r + 0.004, 0.005, 8, 48), BRASS, [at[0] + 0.018, at[1], at[2]], [0, Math.PI / 2, 0])
  smooth.add(lathe([[0.001, 0.008], [0.008, 0.006], [0.01, 0]], 16), BRASS, [at[0] + 0.0135, at[1], at[2]], facing)
}
export function hand(long, wide) {
  const shape = new THREE.Shape([[-wide, -long * 0.18], [wide, -long * 0.18], [wide * 1.2, long * 0.55], [0, long], [-wide * 1.2, long * 0.55]].map(([x, y]) => new THREE.Vector2(x, y)))
  return new THREE.ExtrudeGeometry(shape, { depth: 0.0025, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 1 })
}

// A rail of pegs by the door, with a knitted scarf thrown over one.
function hooks(m, smooth, cloth) {
  const z0 = 1.32, x0 = IN_X - 0.045, y0 = 1.78, n = bumps(891)
  m.box([0.03, 0.12, 0.46], [x0, y0, z0], OAK[1], { bevel: 0.01, shade: 0.02 })
  for (const z of [-0.16, 0, 0.16]) { smooth.add(tube([[x0 - 0.01, y0 - 0.005, z0 + z], [x0 - 0.05, y0 - 0.012, z0 + z], [x0 - 0.085, y0 + 0.012, z0 + z], [x0 - 0.095, y0 + 0.04, z0 + z]], 0.0075, 10), BRASS); smooth.add(new THREE.SphereGeometry(0.0125, 14, 10), BRASS, [x0 - 0.095, y0 + 0.045, z0 + z]); smooth.add(lathe([[0.001, 0.008], [0.019, 0.006], [0.021, 0]], 16), BRASS, [x0 - 0.014, y0 - 0.005, z0 + z], [0, 0, Math.PI / 2]) }
  const teal = new THREE.Color('#1f7f78'), cream = new THREE.Color('#ead9b4'), red = new THREE.Color('#b8473a'), zp = z0 - 0.02, top = y0 + 0.026
  for (const [front_, long, dz] of [[1, 0.86, -0.035], [0, 0.66, 0.05]]) {
    cloth.sheet(12, 34, (u, v) => {
      const d = v * long, over = Math.exp(-d * 24), a = u - 0.5, wide = 0.075 + Math.min(1, d / 0.35) * 0.075, pleat = Math.sin(a * 15 + n(d * 3, front_ * 4) * 3) * 0.012 * (1 - d * 0.4)
      return V(x0 - 0.052 - front_ * 0.034 * (1 - over) + pleat - (1 - front_) * -0.012 + (n(a * 3 + 8, d * 5) - 0.5) * 0.012, top + over * 0.012 - d + a * a * 0.03, zp + dz * Math.min(1, d * 3) + a * wide * 1.15 + (n(d * 4, front_) - 0.5) * 0.02)
    }, { tone: (_, v) => { const d = (1 - v) * long; return d < 0.035 ? cream : d > 0.09 && d < 0.13 ? cream : d > 0.16 && d < 0.18 ? red : d > 0.2 && d < 0.24 ? cream : teal }, thick: 0.011, size: [0.2, long], coarse: 1.7, hang: (_, v) => v * 0.35 })
    for (let k = 0; k < 9; k++) cloth.sheet(1, 3, (u, v) => V(x0 - 0.052 - front_ * 0.034 + Math.sin(k * 2.1) * 0.006, top - long - v * 0.07 + 0.005, zp + dz + ((k - 4) / 8) * 0.165 + (u - 0.5) * 0.009 + v * Math.sin(k * 1.7) * 0.008), { tone: () => cream, thick: 0.006, size: [0.02, 0.07], coarse: 0.4, hang: () => 0.35 })
  }
}

// The inside of the front door, hung from the same hinge as the outside: boards, ledges, a brace and a latch.
export function doorInside() {
  const m = mesher(5104, SURFACES), smooth = new Smooth(), rand = mulberry32(5105), wide = DOOR_W - 0.12, low = PORCH.height + 0.03, high = DOOR_H - 0.075, mid = (low + high) / 2, x = -0.056
  for (let k = 0; k < 7; k++) m.box([0.024, high - low - 0.01, wide / 7 - 0.004], [x, mid, ((k + 0.5) * wide) / 7], pick(rand, LINING), { bevel: 0.006, shade: 0.06 })
  for (const y of [low + 0.28, high - 0.28]) m.box([0.03, 0.15, wide - 0.08], [x - 0.026, y, wide / 2], TRIM, { bevel: 0.01, shade: 0.03 })
  m.beam(chamfered(-0.065, 0.065, -0.014, 0.014, 0.008), (v, o, e) => V(x - 0.026 + o, (e ? high - 0.36 : low + 0.36) + v, e ? wide - 0.16 : 0.16), TRIM, 0.03)
  m.box([0.012, 0.26, 0.075], [x - 0.02, low + 0.98, wide - 0.1], IRON_PALE, { bevel: 0.004 }); smooth.add(tube([[x - 0.02, low + 1.06, wide - 0.1], [x - 0.07, low + 1.05, wide - 0.1], [x - 0.07, low + 0.93, wide - 0.1], [x - 0.02, low + 0.92, wide - 0.1]], 0.009), IRON); m.box([0.014, 0.022, 0.22], [x - 0.034, low + 1.14, wide - 0.1], IRON, { bevel: 0.004 })
  for (const y of [low + 0.28, high - 0.28]) m.box([0.01, 0.05, 0.46], [x - 0.046, y, 0.24], IRON, { bevel: 0.004 })
  return joined(m, smooth)
}

// Everything in the room with something printed on it: the ledger's pages, the calculator's window and the clock's face.
const SHEET = 1024, PRINTS = { ledger: [0, 0, 1024, 690], face: [0, 700, 320, 320], digits: [340, 700, 300, 110] }
export function printed(c, font) {
  c.fillStyle = '#f4ecd6'; c.fillRect(...PRINTS.ledger)
  const rand = mulberry32(893), W = 1024, h = 690
  for (const x0 of [0, W / 2]) {
    const cols = [0.05, 0.19, 0.62, 0.79, 0.96].map((t) => x0 + (t * W) / 2)
    c.fillStyle = 'rgba(120,80,40,.14)'; c.fillRect(x0 ? x0 : x0 + W / 2 - 22, 0, 22, h)
    c.fillStyle = '#3c3a34'; c.font = `700 23px ${font}`; c.textBaseline = 'middle'; c.textAlign = 'left'
    ;['Date', 'Particulars', 'Debit', 'Credit'].forEach((t, i) => c.fillText(t, cols[i] + 7, 52))
    c.lineWidth = 2; for (let y = 78; y < h - 20; y += 30) { c.strokeStyle = 'rgba(70,120,150,.42)'; c.beginPath(); c.moveTo(cols[0], y); c.lineTo(cols[4], y); c.stroke() }
    for (const [i, x] of cols.entries()) { c.strokeStyle = i > 1 ? 'rgba(180,60,50,.6)' : 'rgba(180,60,50,.35)'; c.beginPath(); c.moveTo(x, 30); c.lineTo(x, h - 22); c.stroke() }
    // Entries in a quick hand. They say nothing in particular.
    c.strokeStyle = '#2b3d63'; c.lineWidth = 2.6; c.lineCap = 'round'
    const scrawl = (x, y, long) => { c.beginPath(); c.moveTo(x, y); for (let k = 0; k < long; k += 5) c.lineTo(x + k, y - 3 - rand() * 11 * (k % 10 ? 1 : 0.35)); c.stroke() }
    for (let k = 0; k < (x0 ? 9 : 18); k++) { const y = 103 + k * 30; scrawl(cols[0] + 8, y, 44); scrawl(cols[1] + 10, y, 90 + rand() * 90); const side = rand() < 0.5 ? 2 : 3; scrawl(cols[side] + 16, y, 48) }
  }
  const [fx, fy, s] = PRINTS.face, mx = fx + s / 2, my = fy + s / 2
  c.fillStyle = '#f6efdd'; c.fillRect(fx, fy, s, s)
  c.textAlign = 'center'; c.fillStyle = '#2a2622'; c.font = `800 42px ${font}`
  for (let k = 0; k < 60; k++) { const a = (k / 60) * TAU, big = k % 5 === 0; c.strokeStyle = '#2a2622'; c.lineWidth = big ? 5 : 1.8; c.beginPath(); c.moveTo(mx + Math.sin(a) * s * 0.475, my - Math.cos(a) * s * 0.475); c.lineTo(mx + Math.sin(a) * s * (big ? 0.435 : 0.455), my - Math.cos(a) * s * (big ? 0.435 : 0.455)); c.stroke() }
  for (let k = 1; k <= 12; k++) { const a = (k / 12) * TAU; c.fillText(String(k), mx + Math.sin(a) * s * 0.35, my - Math.cos(a) * s * 0.35 + 3) }
  const [dx, dy, dw, dh] = PRINTS.digits
  c.fillStyle = '#aebd9f'; c.fillRect(dx, dy, dw, dh); c.fillStyle = '#25302a'; c.textAlign = 'right'; c.font = `700 84px ${font}`; c.fillText('0', dx + dw - 22, dy + dh / 2 + 6)
}
function prints() {
  const list = [], add = (name, w, h, matrix, part = [0, 0, 1, 1], bend) => {
    const [x, y, pw, ph] = PRINTS[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv
    for (let i = 0; i < 4; i++) uv.setXY(i, (x + (part[0] + uv.getX(i) * part[2]) * pw) / SHEET, 1 - (y + (1 - uv.getY(i)) * ph) / SHEET)
    list.push(g.applyMatrix4(matrix)); return bend
  }
  const { at, turn, page } = LEDGER, flat = new THREE.Matrix4().makeRotationY(Math.PI / 2).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)), book_ = placed(at[0], at[1], at[2], turn)
  for (const q of [0, 1]) add('ledger', page[1] * 0.585, page[0] * 0.97, book_.clone().multiply(new THREE.Matrix4().setPosition(0, -0.0015, (q ? -1 : 1) * page[1] * 0.305)).multiply(flat), [q * 0.5, 0, 0.5, 1])
  const c = CALCULATOR; add('digits', 0.074, 0.027, placed(...c.at, c.turn, 0.07).multiply(new THREE.Matrix4().setPosition(-0.053, 0.0233, 0)).multiply(flat))
  const face = new THREE.CircleGeometry(CLOCK.r, 48), uv = face.attributes.uv, [fx, fy, s] = PRINTS.face
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (fx + uv.getX(i) * s) / SHEET, 1 - (fy + (1 - uv.getY(i)) * s) / SHEET)
  list.push(face.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(CLOCK.at[0] + 0.002, CLOCK.at[1], CLOCK.at[2])))
  return mergeGeometries(list)
}

// A rubber plant: glossy leaves on long stalks, the low ones hanging, the top ones still reaching up.
function plant(m, smooth, rand) {
  const [px, pz] = ROOM.plant, at = placed(px, 0, pz), turned = (g, hex, pos, turn) => smooth.add(g, hex, pos, turn, { frame: at })
  turned(lathe([[0.001, 0.016], [0.2, 0.016], [0.222, 0.034], [0.23, 0.03], [0.205, 0], [0.001, 0]], 32), CLAY, [0, FLOOR, 0])
  turned(lathe([[0.001, 0.3], [0.17, 0.3], [0.172, 0.335], [0.18, 0.372], [0.212, 0.372], [0.216, 0.362], [0.214, 0.315], [0.2, 0.305], [0.145, 0.02], [0.13, 0.012], [0.001, 0.012]], 36), CLAY, [0, FLOOR, 0])
  const n = bumps(881), earth = new THREE.CircleGeometry(0.172, 20, 0, TAU).rotateX(-Math.PI / 2)
  turned(earth, SOIL, [0, FLOOR + 0.335, 0]); m.at(at, () => { for (let k = 0; k < 16; k++) { const a = rand() * TAU, r = Math.sqrt(rand()) * 0.15; m.add(new THREE.IcosahedronGeometry(0.008 + rand() * 0.012, 0), k % 4 ? SOIL : STONES[k % 4], { at: [Math.cos(a) * r, FLOOR + 0.338, Math.sin(a) * r] }) } })
  const leaf = (long, wide, curl) => {
    const nu = 7, half = [-1, -0.55, 0, 0.55, 1], p = [], index = []
    for (let i = 0; i <= nu; i++) for (const s of half) { const t = i / nu, w = wide * Math.sin(Math.PI * Math.min(0.985, t * 0.94 + 0.03) ** 0.78) * (t > 0.97 ? 0.3 : 1); p.push(s * w, Math.abs(s) * w * 0.34 + Math.sin(t * 9 + s * 2) * 0.004 - curl * t * t * long, t * long) }
    for (let i = 0; i < nu; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; index.push(a, a + 5, a + 1, a + 1, a + 5, a + 6) }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(index)
    g.computeVertexNormals()
    return g
  }
  const stems = [[0.02, 0.01, 1.28, 0.1, 0.06, 12], [-0.05, 0.05, 0.92, -0.05, 0.16, 8], [0.05, -0.05, 0.74, 0.19, -0.03, 7]]
  stems.forEach(([x, z, tall, lx, lz, many], s) => {
    const stem = (t) => V(x + lx * t * t + (n(t * 3, s) - 0.5) * 0.05 * t, FLOOR + 0.32 + tall * t, z + lz * t * t + (n(t * 3, s + 5) - 0.5) * 0.05 * t)
    smooth.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, i) => stem(i / 6))), 18, 0.0115 - s * 0.0015, 8), SOIL, [0, 0, 0], [0, 0, 0], { frame: at })
    for (let k = 0; k < many; k++) {
      const t = 0.26 + ((k + 0.5) / many) * 0.74, root = stem(t), up = -0.25 + t * 0.95 + (k === many - 1 ? 0.5 : 0), long = (0.25 + rand() * 0.07) * (1.08 - t * 0.25)
      // They keep out of the walls, and lean toward the light and the room.
      let a = k * 2.39996 + s * 1.7
      const reach = V(Math.sin(a), 0, Math.cos(a)); if (px + root.x + reach.x * 0.36 < -IN_X + 0.08) reach.x = Math.abs(reach.x) * 0.5; if (pz + root.z + reach.z * 0.36 < -IN_Z + 0.08) reach.z = Math.abs(reach.z) * 0.6
      a = Math.atan2(reach.x, reach.z)
      const tip = root.clone().add(V(Math.sin(a) * 0.06, 0.02 + up * 0.03, Math.cos(a) * 0.06))
      smooth.add(tube([root.toArray(), root.clone().lerp(tip, 0.6).add(V(0, 0.01, 0)).toArray(), tip.toArray()], 0.0042, 5, 5), LEAF[3], [0, 0, 0], [0, 0, 0], { frame: at })
      smooth.add(leaf(long, long * (0.24 + rand() * 0.05), 0.24 + rand() * 0.25), pick(rand, LEAF.slice(0, t > 0.85 ? 4 : 3)), tip.toArray(), [0, 0, 0], { frame: at.clone().multiply(new THREE.Matrix4().makeTranslation(...tip.toArray())).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-up * 0.9, a, (rand() - 0.5) * 0.5, 'YXZ'))).multiply(new THREE.Matrix4().makeTranslation(...tip.clone().negate().toArray())), both: true })
    }
  })
}

// Small woven diamonds and bands, drawn flat, for the rug.
export function rugPattern(c, size) {
  const R = size / 2, rand = mulberry32(831), ring = (r, hex) => { c.fillStyle = hex; c.beginPath(); c.arc(R, R, (r / 1.01) * R, 0, TAU); c.fill() }
  const around_ = (r, many, draw) => { for (let k = 0; k < many; k++) { c.save(); c.translate(R, R); c.rotate((k / many) * TAU); c.translate(0, (-r / 1.01) * R); draw(k); c.restore() } }
  ring(1.01, '#1f6f69'); ring(0.955, '#e2d0a6'); ring(0.925, '#2a877f'); ring(0.8, '#d39a4e'); ring(0.785, '#e9dab4'); ring(0.655, '#d39a4e'); ring(0.64, '#2a877f'); ring(0.33, '#e2d0a6'); ring(0.315, '#b04a36'); ring(0.16, '#e9dab4'); ring(0.14, '#1f6f69')
  const s = size / 1024
  around_(0.862, 44, (k) => { c.fillStyle = k % 2 ? '#e2d0a6' : '#d39a4e'; c.beginPath(); c.moveTo(0, -24 * s); c.lineTo(17 * s, 0); c.lineTo(0, 24 * s); c.lineTo(-17 * s, 0); c.fill() })
  around_(0.72, 32, (k) => { c.fillStyle = k % 2 ? '#b04a36' : '#1f6f69'; c.beginPath(); c.moveTo(0, -27 * s); c.lineTo(25 * s, 27 * s); c.lineTo(-25 * s, 27 * s); c.fill() })
  around_(0.485, 12, () => { c.fillStyle = '#e2d0a6'; c.beginPath(); c.moveTo(0, -46 * s); c.lineTo(22 * s, 0); c.lineTo(0, 46 * s); c.lineTo(-22 * s, 0); c.fill(); c.fillStyle = '#b04a36'; c.beginPath(); c.moveTo(0, -22 * s); c.lineTo(10 * s, 0); c.lineTo(0, 22 * s); c.lineTo(-10 * s, 0); c.fill() })
  around_(0.235, 10, () => { c.fillStyle = '#e9dab4'; c.beginPath(); c.arc(0, 0, 9 * s, 0, TAU); c.fill() })
  // Wool is never one even colour: each round of it was dyed and trodden a little differently.
  for (let r = 4; r < R; r += 3 * s) { c.strokeStyle = rand() < 0.5 ? `rgba(30,18,8,${rand() * 0.13})` : `rgba(255,240,210,${rand() * 0.1})`; c.lineWidth = 3 * s; c.beginPath(); c.arc(R, R, r, 0, TAU); c.stroke() }
}

// It stops at every `yield`, so LazyInterior.jsx can build it a little at a time as the visitor walks up to the door.
export function* furnish() {
  // The walls, floor and ceiling are a mesh of their own, drawn after everything that stands in front of them.
  const shell = mesher(5100, SURFACES), m = mesher(5101, SURFACES), smooth = new Smooth(), cloth = new Fabric(), rand = mulberry32(5102)
  m.piece = []
  // Marks everything made since the last call as belonging to one piece.
  const is = (id) => { for (const [list, count] of [[m.piece, m.positions.length / 3], [smooth.piece, smooth.p.length / 3], [cloth.piece, cloth.p.length / 3]]) while (list.length < count) list.push(id) }
  walls(shell, rand); yield
  flooring(shell, rand, -IN_X, IN_X); yield
  for (const [k, o] of openings.entries()) { drapes(smooth, cloth, o, k); yield }
  const carpet = buildRug(cloth); is(0); yield
  bed(m, smooth, cloth, rand); is(BED); yield
  bookshelf(m, smooth, rand); is(SHELF); yield
  stove(m, smooth, rand); is(STOVE); yield
  desk(m, smooth, rand); is(DESK); laptop(m, smooth); is(LAPTOP); stool(m); is(STOOL); yield
  plant(m, smooth, rand); is(PLANT); pendant(smooth); is(PENDANT); yield
  // The certificate's frame: a moulding round a pale mount.
  const [cx, cz] = ROOM.certificate
  for (const q of [-1, 1]) { m.box([0.045, 0.06, 1.0], [cx + 0.012, 1.75 + q * 0.37, cz], DARK, { bevel: 0.014, shade: 0.03 }); m.box([0.045, 0.68, 0.06], [cx + 0.012, 1.75, cz + q * 0.47], DARK, { bevel: 0.014, shade: 0.03 }) }
  m.box([0.012, 0.72, 0.94], [cx + 0.004, 1.75, cz], PAPER, { bevel: 0.002, shade: 0 }); is(CERTIFICATE)
  hooks(m, smooth, cloth); is(HOOKS); clock(smooth); is(0); yield
  // A mat inside the door, where the weather comes in.
  cloth.add(new RoundedBoxGeometry(0.62, 0.022, 1.12, 3, 0.008), '#7d6242', [IN_X - 0.62, FLOOR + 0.011, 0], { coarse: 2.2 }); is(0)

  const [sx, sy, sz] = BED_LAMP.light, shade = new Fabric(), bulb = new THREE.SphereGeometry(0.03, 14, 12).translate(DESK_LAMP.light[0], DESK_LAMP.light[1] + 0.014, DESK_LAMP.light[2])
  shade.sheet(36, 3, (u, v) => { const r = 0.06 + v * 0.039; return V(sx + Math.cos(-u * TAU) * r, sy + 0.085 - v * 0.16, sz + Math.sin(-u * TAU) * r) }, { hex: '#f6e7c8', thick: 0.003, size: [0.6, 0.16], coarse: 0.4 })
  const panes = [...openings.map(({ x, y, w, h, side }) => ({ at: [x * -side, y, side * (IN_Z + 0.1)], size: [w - 0.07, h - 0.07], turn: side < 0 ? 0 : Math.PI })), ...front.map(({ x, y, w, h }) => ({ at: [IN_X + 0.1, y, x], size: [w - 0.07, h - 0.07], turn: -Math.PI / 2 }))]
  const solid = joined(m, smooth); yield
  const walls_ = joined(shell, new Smooth()); yield
  const fabric = cloth.geometry(); yield
  return { solid, shell: walls_, cloth: fabric, carpet, shade: shade.geometry(), bulb, hearth: hearth(), door: doorInside(), prints: prints(), panes, mug: [ROOM.desk[0] + 0.1, 0.895, ROOM.desk[1] + 0.87] }
}
