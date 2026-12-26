import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { PLAIN, SHAKE, WOOD } from '../../world/textures'

const PLANKS = 13 // separate planks in the wood texture
const along = new THREE.Vector3(), sideways = new THREE.Vector3(), normal = new THREE.Vector3(), rel = new THREE.Vector3()

const a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3(), out = new THREE.Vector3()

// Collects many small faceted parts into one mesh. Every part is convex, so faces are turned
// outward automatically, and boxes come with chamfered edges.
export class Mesher {
  constructor(seed = 1) {
    this.positions = []
    this.colors = []
    this.rims = []
    this.rim = 0 // set while building roof edges, which catch the moonlight
    this.uvs = []
    this.info = [] // surface, worn edge, painted
    this.surfaceOf = () => [PLAIN, 0]
    this.wear = 0
    this.texture = null
    this.rand = mulberry32(seed)
    this.pick = mulberry32(seed + 1000) // texture choices, kept apart so they don't disturb the shapes
    this.frame = new THREE.Matrix4()
  }

  // Runs `build` with everything placed relative to `matrix`, e.g. on the face of a wall.
  at(matrix, build) {
    const outer = this.frame
    this.frame = outer.clone().multiply(matrix)
    build(this)
    this.frame = outer
    return this
  }

  vary(hex, amount) {
    const color = new THREE.Color(hex)
    const k = 1 + (this.rand() - 0.5) * 2 * amount
    return color.multiplyScalar(k)
  }

  // Starts a new part. Its texture runs along `grain`, and starts somewhere new on every part, so no
  // two boards look alike. `width` is how wide the part is across the grain.
  begin(hex, origin, grain, width) {
    const [surface, paint] = this.surfaceOf(hex)
    this.texture = {
      surface, paint, origin: origin.clone(), grain: grain.clone().normalize(), width: Math.max(width, 0.05),
      slide: this.pick(), shift: this.pick(), plank: Math.floor(this.pick() * PLANKS),
    }
  }

  uvAt(p, t) {
    rel.subVectors(p, t.origin)
    const u = rel.dot(along), v = rel.dot(sideways)
    if (t.surface !== WOOD) return [u / 0.62 + t.slide, v / 0.62 + t.shift]
    // One whole plank of the texture per board, with a touch of stretch on wide ones.
    const wide = Math.max(t.width, 0.12)
    return [u / (1.8 * Math.min(wide / 0.138, 1.7)) + t.slide, (t.plank + 0.5 + THREE.MathUtils.clamp(v / wide, -0.47, 0.47)) / PLANKS]
  }

  tri(p, q, r, color) {
    const t = this.texture
    if (t) {
      normal.crossVectors(sideways.subVectors(q, p), along.subVectors(r, p)).normalize()
      along.copy(t.grain)
      // Cut ends show no long grain, so they take any direction across it.
      if (Math.abs(normal.dot(along)) > 0.8) along.set(normal.y, normal.z, normal.x).addScaledVector(normal, -normal.dot(along)).normalize()
      sideways.crossVectors(normal, along).normalize()
    }
    for (const v of [p, q, r]) {
      a.copy(v).applyMatrix4(this.frame)
      this.positions.push(a.x, a.y, a.z)
      this.colors.push(color.r, color.g, color.b)
      this.rims.push(this.rim)
      this.uvs.push(...(t ? this.uvAt(v, t) : [0, 0]))
      this.info.push(t ? t.surface : PLAIN, this.wearAt ? this.wearAt(v) : t?.surface === SHAKE ? 0 : this.wear, // on shakes, wear means a chipped lower end
        t ? t.paint : 0)
    }
  }

  // A flat face turned away from `inside`.
  face(points, inside, color) {
    a.subVectors(points[1], points[0])
    b.subVectors(points[2], points[0])
    out.crossVectors(a, b)
    mid.copy(points[0]).sub(inside)
    const flip = out.dot(mid) < 0
    for (let i = 1; i < points.length - 1; i++) {
      if (flip) this.tri(points[0], points[i + 1], points[i], color)
      else this.tri(points[0], points[i], points[i + 1], color)
    }
  }

  box(size, at, hex, { bevel = 0.025, turn = [0, 0, 0], wobble = 0, shade = 0.08 } = {}) {
    const half = size.map((v) => v / 2)
    const cut = Math.min(bevel, ...half.map((v) => v * 0.8))
    const color = this.vary(hex, shade)
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(...at)
    const nudge = {}
    // Three points per corner, one on each of the faces that meet there.
    const point = (signs, face) => {
      const key = signs.join()
      nudge[key] ??= [0, 1, 2].map(() => (this.rand() - 0.5) * wobble)
      const v = signs.map((s, i) => s * (i === face ? half[i] : half[i] - cut) + nudge[key][i])
      return new THREE.Vector3(...v).applyMatrix4(m)
    }
    const centre = new THREE.Vector3(...at)
    const longest = size.indexOf(Math.max(...size)), sorted = [...size].sort((x, y) => y - x)
    this.begin(hex, centre, new THREE.Vector3().setFromMatrixColumn(m, longest), sorted[1])
    const S = [-1, 1]
    for (let f = 0; f < 3; f++) {
      const u = (f + 1) % 3, w = (f + 2) % 3
      const corner = (sf, su, sw) => { const s = []; s[f] = sf; s[u] = su; s[w] = sw; return s }
      for (const s of S) {
        this.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => point(corner(s, x, y), f)), centre, color)
        this.wear = 1
        for (const t of S) {
          const p = corner(s, t, -1), q = corner(s, t, 1)
          this.face([point(p, f), point(q, f), point(q, u), point(p, u)], centre, color)
        }
        this.wear = 0
      }
    }
    this.wear = 1
    for (const x of S) for (const y of S) for (const z of S) this.face([0, 1, 2].map((f) => point([x, y, z], f)), centre, color)
    this.wear = 0
    return this
  }

  // Stretches a cross-section between two ends. `place(u, v, end)` returns the 3D point.
  // `across` turns the grain to run with the cross-section instead, as on shingles.
  beam(section, place, hex, shade = 0.08, across = false) {
    const color = this.vary(hex, shade)
    const ends = [0, 1].map((end) => section.map(([u, v]) => place(u, v, end)))
    const centre = new THREE.Vector3()
    ends.flat().forEach((p) => centre.add(p))
    centre.multiplyScalar(1 / (section.length * 2))
    const span = ends[0].reduce((far, p) => (p.distanceTo(ends[0][0]) > far.distanceTo(ends[0][0]) ? p : far), ends[0][0])
    this.begin(hex, centre, across ? span.clone().sub(ends[0][0]) : ends[1][0].clone().sub(ends[0][0]), span.distanceTo(ends[0][0]))
    if (across) {
      // How close each point is to the exposed lower end, for chipping it.
      const from = ends[0][0], run = span.clone().sub(from), total = run.lengthSq()
      this.wearAt = (p) => rel.subVectors(p, from).dot(run) / total
    }
    section.forEach((_, i) => {
      const n = (i + 1) % section.length
      this.wear = ends[0][i].distanceTo(ends[0][n]) < 0.03 ? 1 : 0
      this.face([ends[0][i], ends[0][n], ends[1][n], ends[1][i]], centre, color)
    })
    this.wear = 0
    ends.forEach((ring) => this.face(ring, centre, color))
    this.wearAt = null
    return this
  }

  add(geometry, hex, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], shade = 0.08 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale))
    const color = this.vary(hex, shade), p = g.attributes.position
    this.begin(hex, new THREE.Vector3(...at), new THREE.Vector3().setFromMatrixColumn(m, 1), 0.3)
    const v = [0, 1, 2].map(() => new THREE.Vector3())
    for (let i = 0; i < p.count; i += 3) {
      v.forEach((x, k) => x.fromBufferAttribute(p, i + k).applyMatrix4(m))
      this.tri(...v, color)
    }
    return this
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('aRim', new THREE.Float32BufferAttribute(this.rims, 1))
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 3))
    g.computeVertexNormals()
    return g
  }
}

// A rectangle with its corners cut off, for beams.
export const chamfered = (u0, u1, v0, v1, c = 0.02) => [
  [u0 + c, v0], [u1 - c, v0], [u1, v0 + c], [u1, v1 - c], [u1 - c, v1], [u0 + c, v1], [u0, v1 - c], [u0, v0 + c],
]
