import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { HOUSE, ROOM } from '../../world/layout'
import { around, H, WINDOWS } from './cabin'
import { Mesher } from './Mesher'
import { BED_LAMP, DESK_LAMP } from './indoors'

// Everything in the cabin's room, as a handful of meshes. Sizes and places are measured from the middle of the floor.
export const IN_X = HOUSE.halfW - 0.25, IN_Z = HOUSE.halfD - 0.25
const WOOD = '#8a5a3c', DARK_WOOD = '#6b4632', CORAL = '#ff7a59', TEAL = '#2fb7a8', CREAM = '#fff1dc', IRON = '#38324a', BRASS = '#c9953f', BLACK = '#26242e'
const BOOKS = [CORAL, TEAL, '#ffc27a', '#c8b6ff', CREAM, '#5b7fa6', '#d9534f']
const V = (x, y, z) => new THREE.Vector3(x, y, z)
// A turned shape. Its profile may run either way: it's put the right way round, so it always faces out.
const lathe = (profile, sides = 24) => {
  const ring = [...profile, [0, profile.at(-1)[1]], [0, profile[0][1]]] // closed along the axis, to tell inside from out
  const area = ring.reduce((sum, [r, y], i) => { const [r2, y2] = ring[(i + 1) % ring.length]; return sum + r * y2 - r2 * y }, 0), line = profile.map(([r, y]) => new THREE.Vector2(r, y))
  return new THREE.LatheGeometry(area > 0 ? line : line.reverse(), sides)
}
const tube = (points, r, sides = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => V(...p))), 20, r, sides)
const shifted = ([x, z], y = 0) => new THREE.Matrix4().setPosition(x, y, z)

// Smooth shapes keep their own normals, which the Mesher would flatten.
class Round {
  constructor() { this.p = []; this.n = []; this.c = [] }
  add(g, hex, at = [0, 0, 0], turn = [0, 0, 0]) {
    const q = (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)), c = new THREE.Color(hex)
    this.p.push(...q.attributes.position.array); this.n.push(...q.attributes.normal.array)
    for (let i = 0; i < q.attributes.position.count; i++) this.c.push(c.r, c.g, c.b)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, list] of [['position', this.p], ['normal', this.n], ['color', this.c]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3))
    return g
  }
}

// The front wall is taken away while you're inside, so the floor and side walls carry on past it, toward the camera. Without
// this, a corner of the view would look out past the end of the room.
function apron() {
  const out = IN_X + 3.2, p = [], n = []
  const piece = (q, normal) => { for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...q[i]); n.push(...normal) } }
  piece([[IN_X, 0, -IN_Z + 0.01], [out, 0, -IN_Z + 0.01], [out, H, -IN_Z + 0.01], [IN_X, H, -IN_Z + 0.01]], [0, 0, 1])
  piece([[out, 0, IN_Z - 0.01], [IN_X, 0, IN_Z - 0.01], [IN_X, H, IN_Z - 0.01], [out, H, IN_Z - 0.01]], [0, 0, -1])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.length / 3 }, () => new THREE.Color(CREAM).toArray()).flat(), 3))
}

// Walls with real openings where the windows are. Each face is cut into pieces around its two holes.
function lining() {
  const p = [], n = [], c = [], piece = (at, normal, hex, x0, x1, y0, y1) => {
    const q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([a, b]) => at(a, b)), k = new THREE.Color(hex)
    for (const i of [0, 1, 2, 0, 2, 3]) { p.push(q[i].x, q[i].y, q[i].z); n.push(...normal); c.push(k.r, k.g, k.b) }
  }
  const holes = (z) => WINDOWS.filter((w) => !w.front).map((w) => ({ ...w, at: V(w.x, w.y, 0).applyMatrix4(w.wall.frame) })).filter((w) => Math.sign(w.at.z) === z).map((w) => ({ x: w.at.x, y: w.y, w: w.w - 0.04, h: w.h - 0.04 }))
  // `around` cuts a strip at each hole, top to bottom, which is all the walls need.
  around(holes(-1), -IN_X, IN_X, 0, H, (x0, x1, y0, y1) => piece((x, y) => V(x, y, -IN_Z + 0.01), [0, 0, 1], CREAM, x0, x1, y0, y1))
  around(holes(1), -IN_X, IN_X, 0, H, (x0, x1, y0, y1) => piece((x, y) => V(-x, y, IN_Z - 0.01), [0, 0, -1], CREAM, -x1, -x0, y0, y1))
  piece((x, y) => V(-IN_X + 0.01, y, -x), [1, 0, 0], '#ffe3bf', -IN_Z, IN_Z, 0, H)
  piece((x, y) => V(x, H - 0.01, y), [0, -1, 0], '#ffe3bf', -IN_X, IN_X, -IN_Z, IN_Z)
  const g = new THREE.BufferGeometry()
  for (const [name, list] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3))
  return g
}

// A curtain in soft folds, closed all round so it has a thickness and an edge.
function curtain(x, y, z, side) {
  const wide = 0.32, tall = 1.5, folds = 26, rows = 8, p = [], index = [], ring = (folds + 1) * 2
  for (let j = 0; j <= rows; j++) {
    const v = j / rows, drop = y + tall / 2 - v * tall, flare = 0.86 + v * 0.18
    for (const back of [0, 1]) for (let i = 0; i <= folds; i++) {
      const u = (back ? folds - i : i) / folds - 0.5, fold = Math.sin(u * 21 + v * 0.7) * (0.016 + v * 0.012)
      p.push(x + u * wide * flare, drop, z + side * (0.08 + fold + (back ? -0.012 : 0.012)))
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < ring; i++) { const a = j * ring + i, b = j * ring + ((i + 1) % ring); index.push(...(side > 0 ? [a, a + ring, b, b, a + ring, b + ring] : [a, b, a + ring, b, b + ring, a + ring])) }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(index)
  g.computeVertexNormals()
  return g
}

export function furnish() {
  const m = new Mesher(5101), round = new Round(), cloth = new Round(), panes = [], glowing = new Round()
  const box = (size, at, hex, turn) => m.box(size, at, hex, { bevel: Math.min(0.014, Math.min(...size) * 0.3), turn, shade: 0.03 })

  // ---- Windows: a frame and sill round each opening, a rod, and a pair of curtains.
  for (const w of WINDOWS) {
    if (w.front) continue
    const at = V(w.x, w.y, 0).applyMatrix4(w.wall.frame), side = -Math.sign(at.z), z = at.z > 0 ? IN_Z : -IN_Z
    for (const q of [-1, 1]) { box([0.09, w.h + 0.14, 0.05], [at.x + q * (w.w / 2 + 0.02), w.y, z + side * 0.025], DARK_WOOD); box([w.w + 0.04, 0.09, 0.05], [at.x, w.y + q * (w.h / 2 + 0.02), z + side * 0.025], DARK_WOOD) }
    box([w.w + 0.24, 0.045, 0.15], [at.x, w.y - w.h / 2 - 0.03, z + side * 0.07], DARK_WOOD)
    round.add(new THREE.CylinderGeometry(0.017, 0.017, 1.74, 10), BRASS, [at.x, 2.62, z + side * 0.11], [0, 0, Math.PI / 2])
    for (const q of [-1, 1]) { round.add(new THREE.SphereGeometry(0.034, 12, 10), BRASS, [at.x + q * 0.88, 2.62, z + side * 0.11]); cloth.add(curtain(at.x + q * 0.64, 1.865, z + side * 0.02, side), CORAL) }
    panes.push({ at: [at.x, w.y, z - side * 0.1], size: [w.w - 0.09, w.h - 0.09], turn: side > 0 ? 0 : Math.PI })
  }
  for (const x of [-1.6, 1.6]) box([0.18, 0.18, IN_Z * 2], [x, H - 0.1, 0], DARK_WOOD)

  // ---- The desk, what's on it, and the stool.
  m.at(shifted(ROOM.desk), () => {
    box([0.85, 0.06, 2], [0, 0.78, 0], WOOD)
    for (const [x, z] of [[-0.36, -0.92], [0.36, -0.92], [-0.36, 0.92], [0.36, 0.92]]) box([0.07, 0.72, 0.07], [x, 0.4, z], DARK_WOOD)
    box([0.42, 0.025, 0.62], [0.02, 0.822, 0], '#c9ced6')
    box([0.02, 0.4, 0.62], [-0.25, 1.021, 0], '#c9ced6', [0, 0, 0.24])
    box([0.3, 0.04, 0.22], [0, 0.83, -0.7], '#ffc27a'); box([0.28, 0.04, 0.2], [0.01, 0.87, -0.69], '#c8b6ff')
  })
  const [dx, dz] = ROOM.desk
  round.add(lathe([[0.001, 0.012], [0.04, 0.012], [0.042, 0.1], [0.05, 0.1], [0.046, 0.004], [0.001, 0]], 22), TEAL, [dx + 0.1, 0.81, dz + 0.72])
  round.add(lathe([[0.001, 0.29], [0.2, 0.29], [0.235, 0.275], [0.24, 0.25], [0.215, 0.23], [0.001, 0.23]], 30), CORAL, [dx + 0.8, 0, dz])
  round.add(lathe([[0.001, 0.19], [0.04, 0.19], [0.045, 0.06], [0.11, 0.035], [0.13, 0.012], [0.13, 0.0]], 24), DARK_WOOD, [dx + 0.8, 0.07, dz])
  // A reading lamp on the back corner of the desk: a weighted foot, two arms and a metal shade.
  const [fx, fy, fz] = DESK_LAMP.foot, [lx, ly, lz] = DESK_LAMP.light
  round.add(lathe([[0.001, 0.035], [0.05, 0.034], [0.078, 0.022], [0.084, 0.008], [0.084, 0]], 26), TEAL, [fx, fy, fz])
  round.add(tube([[fx, fy + 0.03, fz], [fx - 0.05, fy + 0.2, fz], [fx - 0.06, fy + 0.34, fz]], 0.0105), BRASS)
  round.add(tube([[fx - 0.06, fy + 0.34, fz], [fx + 0.03, fy + 0.49, fz + 0.01], [lx - 0.05, ly + 0.11, lz], [lx, ly + 0.07, lz]], 0.0095), BRASS)
  round.add(new THREE.SphereGeometry(0.021, 12, 10), BRASS, [fx - 0.06, fy + 0.34, fz])
  round.add(lathe([[0.001, 0.1], [0.022, 0.1], [0.03, 0.075], [0.105, -0.035], [0.109, -0.04], [0.104, -0.041], [0.026, 0.066], [0.001, 0.07]], 28), TEAL, [lx, ly, lz])
  glowing.add(new THREE.SphereGeometry(0.03, 14, 12), '#ffffff', [lx, ly + 0.014, lz])

  // ---- The bed, with a small cloth-shaded lamp clipped to its headboard.
  m.at(shifted(ROOM.bed), () => {
    box([2.3, 0.26, 1.2], [0, 0.25, 0], WOOD)
    m.box([2.2, 0.2, 1.12], [0, 0.46, 0], CREAM, { bevel: 0.05, shade: 0 }); m.box([1.4, 0.08, 1.16], [0.4, 0.58, 0], CORAL, { bevel: 0.032, shade: 0 }); m.box([0.5, 0.14, 0.8], [-0.8, 0.62, 0], '#ffffff', { bevel: 0.055, shade: 0 })
    box([0.1, 1.05, 1.24], [-1.15, 0.55, 0], DARK_WOOD); box([0.1, 0.65, 1.24], [1.15, 0.35, 0], DARK_WOOD)
  })
  const [bx, by, bz] = BED_LAMP.foot, [sx, sy, sz] = BED_LAMP.light
  m.box([0.14, 0.055, 0.075], [bx, by + 0.004, bz], BLACK, { bevel: 0.014, shade: 0 })
  round.add(tube([[bx, by + 0.02, bz], [bx - 0.01, by + 0.12, bz], [bx + 0.06, by + 0.19, bz], [sx, sy - 0.05, sz]], 0.0085), BRASS)
  round.add(lathe([[0.001, -0.02], [0.016, -0.022], [0.019, -0.05], [0.001, -0.055]], 14), BRASS, [sx, sy, sz])
  const shade = new Round()
  shade.add(lathe([[0.058, 0.085], [0.062, 0.085], [0.1, -0.075], [0.096, -0.075], [0.058, 0.085]], 30), '#fff0d6', [sx, sy, sz])
  for (const [r, y] of [[0.0605, 0.083], [0.0985, -0.073]]) round.add(new THREE.TorusGeometry(r, 0.0045, 6, 30), CORAL, [sx, sy + y, sz], [Math.PI / 2, 0, 0])

  // ---- The bookcase.
  const rand = mulberry32(21)
  m.at(shifted(ROOM.shelf), () => {
    box([1.8, 2.3, 0.04], [0, 1.2, 0.17], DARK_WOOD)
    for (const x of [-0.88, 0.88]) box([0.06, 2.3, 0.38], [x, 1.2, 0], WOOD)
    for (let i = 0; i < 5; i++) box([1.76, 0.05, 0.36], [0, 0.14 + i * 0.53, 0], WOOD)
    for (let row = 0; row < 4; row++) for (let at = -0.8; at < 0.76;) {
      const width = 0.07 + rand() * 0.07, height = 0.3 + rand() * 0.14
      if (rand() > 0.12) m.box([width, height, 0.26], [at + width / 2, 0.17 + row * 0.53 + height / 2, -0.02], BOOKS[Math.floor(rand() * BOOKS.length)], { bevel: 0.008, shade: 0.06 })
      at += width + 0.006
    }
  })

  // ---- The certificate's frame, the stove and the plant.
  const [cx, cz] = ROOM.certificate
  box([0.05, 0.78, 1], [cx, 1.75, cz], DARK_WOOD)
  m.at(shifted(ROOM.stove), () => {
    box([0.95, 0.05, 0.95], [0, 0.09, 0], '#8d8598')
    for (const x of [-0.22, 0.22]) for (const z of [-0.22, 0.22]) box([0.06, 0.18, 0.06], [x, 0.19, z], IRON)
    box([0.56, 0.62, 0.56], [0, 0.58, 0], IRON); box([0.66, 0.05, 0.66], [0, 0.91, 0], IRON); box([0.03, 0.44, 0.44], [0.285, 0.6, 0], '#4a4360')
  })
  round.add(new THREE.CylinderGeometry(0.085, 0.085, H - 0.93, 24), IRON, [ROOM.stove[0], (H + 0.93) / 2, ROOM.stove[1]])
  const [px, pz] = ROOM.plant
  round.add(lathe([[0.001, 0.4], [0.2, 0.4], [0.215, 0.45], [0.245, 0.45], [0.25, 0.4], [0.17, 0.03], [0.001, 0.03]], 26), CORAL, [px, 0, pz])
  m.at(shifted(ROOM.plant), () => { for (const [x, y, z, r] of [[0, 0.75, 0, 0.3], [0.17, 0.62, 0.08, 0.22], [-0.16, 0.65, -0.06, 0.24], [0.02, 0.6, -0.17, 0.2]]) m.add(new THREE.IcosahedronGeometry(r, 2), '#3f9a5a', { at: [x, y, z], shade: 0.1 }) })

  // ---- The hanging lamp over the rug. It's off: after dark the fire and the two small ones do the work.
  round.add(new THREE.CylinderGeometry(0.011, 0.011, 0.34, 8), BLACK, [0.7, H - 0.16, 0.1])
  round.add(lathe([[0.03, 0.15], [0.034, 0.155], [0.36, -0.15], [0.356, -0.158], [0.03, 0.142], [0.03, 0.15]], 36), CORAL, [0.7, H - 0.42, 0.1])
  round.add(new THREE.SphereGeometry(0.08, 18, 14), '#efe6d4', [0.7, H - 0.5, 0.1])
  return { lining: lining(), apron: apron(), solid: m.geometry(), round: round.geometry(), cloth: cloth.geometry(), shade: shade.geometry(), bulb: glowing.geometry(), panes }
}
