import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// What a keeper can wear or carry. Each is one mesh hung from a joint of the robot, wearing the robot's own paint. The
// colour's alpha is how worn it is, as in build-character.mjs. Positions are from the joint.
export function part(g, hex, { at = [0, 0, 0], turn = [0, 0, 0], wear = 0 } = {}) {
  const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), n = q.attributes.position.count
  q.deleteAttribute('uv')
  q.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b, wear]).flat(), 4))
  return q.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)))
}

// A hard hat: domed to the robot's own skull, ribbed over the top, with a brim that comes out over the visor. His
// antenna comes up through it. The skull's size and place are from build-character.mjs.
function helmet() {
  const X = 0.505, Y = 0.42, Z = 0.46, UP = 0.3, hex = '#ffc31f', p = [], index = [], rows = 16, around = 64
  // Up the outside, over the rim, and back up the inside, so it has a real edge.
  const line = [...Array.from({ length: rows }, (_, i) => [0.13 + (i / (rows - 1)) * 1.02, 0]), [1.15, -0.018], ...Array.from({ length: 4 }, (_, i) => [1.12 - i * 0.12, -0.022])]
  line.forEach(([t, inset]) => {
    for (let k = 0; k <= around; k++) {
      const a = (k / around) * Math.PI * 2, front = Math.max(0, Math.sin(a)), back = Math.max(0, -Math.sin(a))
      // Low at the back and sides, higher over the face so the visor stays clear.
      const reach = t * (1 - front ** 2 * 0.16 + back * 0.07), rib = 0.022 * Math.exp(-((Math.cos(a) * Math.sin(reach) * 7.5) ** 2)) * (t < 1.02 ? 1 : 0)
      const r = 1 + rib + inset, flare = Math.max(0, t - 1) * (0.2 + front ** 1.5 * 1.0)
      p.push(Math.cos(a) * X * r * (Math.sin(reach) + flare * 0.45), UP + Math.cos(reach) * Y * r - flare * 0.06, Math.sin(a) * Z * r * (Math.sin(reach) + flare))
    }
  })
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < around; k++) { const a = i * (around + 1) + k, b = a + around + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(index)
  g.computeVertexNormals()
  const badge = new RoundedBoxGeometry(0.15, 0.1, 0.03, 3, 0.012)
  return mergeGeometries([part(g, hex, { wear: 0.22 }), part(badge, '#f4f6fa', { at: [0, UP + 0.345, 0.335], turn: [-0.62, 0, 0], wear: 0.15 }), part(new THREE.TorusGeometry(0.062, 0.012, 8, 24), '#2c3a58', { at: [0, UP + Y * 0.985, 0], turn: [Math.PI / 2, 0, 0] })])
}

// A clipboard with a ruled sheet and three coloured marks down it. No words: at this size they'd only be a smudge.
function clipboard() {
  const list = [part(new RoundedBoxGeometry(0.27, 0.36, 0.014, 2, 0.006), '#8a5a34', { wear: 0.4 }), part(new RoundedBoxGeometry(0.235, 0.305, 0.006, 1, 0.002), '#f7f4ea', { at: [0, -0.012, 0.0095] }), part(new RoundedBoxGeometry(0.12, 0.045, 0.024, 2, 0.008), '#aab3c2', { at: [0, 0.158, 0.012] }), part(new THREE.TorusGeometry(0.018, 0.005, 6, 14), '#aab3c2', { at: [0, 0.187, 0.012] })]
  ;['#35b765', '#f0a81c', '#e0483a'].forEach((hex, i) => {
    const y = 0.07 - i * 0.08
    list.push(part(new THREE.CylinderGeometry(0.015, 0.015, 0.003, 16), hex, { at: [-0.082, y, 0.0135], turn: [Math.PI / 2, 0, 0] }))
    for (const [k, w] of [[0, 0.12], [1, 0.085 + (i % 2) * 0.025]]) list.push(part(new THREE.BoxGeometry(w, 0.007, 0.0015), '#7b8497', { at: [-0.05 + w / 2, y + 0.01 - k * 0.022, 0.0132] }))
  })
  return mergeGeometries(list)
}

// A driver's peaked cap: a band that follows the skull, a soft crown standing up at the front, and a short glossy peak.
function cap() {
  const X = 0.505, Y = 0.42, Z = 0.46, UP = 0.3, around = 64, teal = '#0e3b3c'
  const grid = (rows, at) => {
    const p = [], index = []
    for (let i = 0; i < rows; i++) for (let k = 0; k <= around; k++) p.push(...at(i, (k / around) * Math.PI * 2))
    for (let i = 0; i < rows - 1; i++) for (let k = 0; k < around; k++) { const a = i * (around + 1) + k, b = a + around + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(index)
    g.computeVertexNormals()
    return g
  }
  // Each ring is [how far out from the band, how far above its lower edge], and all of them tip up toward his face.
  const ring = ([out, up], a) => { const low = 0.455 + Math.sin(a) * 0.085, skull = Math.sqrt(1 - ((low - UP) / Y) ** 2), r = skull * (1 + out) + 0.035; return [Math.cos(a) * X * r, low + up * (1 + Math.max(0, Math.sin(a)) * 0.35), Math.sin(a) * Z * r] }
  const crown = [[-1.02, 0.262], [-0.7, 0.268], [-0.35, 0.264], [-0.05, 0.25], [0.1, 0.225], [0.155, 0.19], [0.14, 0.155], [0.07, 0.125], [0.02, 0.112]]
  const band = [[0.02, 0.116], [0.035, 0.108], [0.035, 0.012], [0.02, 0], [-0.03, 0.002], [-0.03, 0.05]]
  // The peak spans the front third, over the top, round its edge and back underneath.
  const peak = grid(7, (i, a) => { const t = [0, 0.4, 0.8, 1, 1, 0.8, 0][i], b = Math.PI / 2 + (a / Math.PI - 1) * 1.02, wide = Math.cos((a / Math.PI - 1) * Math.PI / 2) ** 0.55, [x, y, z] = ring([0.03, 0.016], b), far = t * wide * 0.17; return [x + Math.cos(b) * far * 0.6, y - far * 0.36 - (i > 3 ? 0.016 : 0), z + Math.sin(b) * far] })
  const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => new THREE.Vector3(...ring([0.055, 0.03], Math.PI / 2 + (i / 23 - 0.5) * 2.2)))), 48, 0.0085, 6)
  const [bx, by, bz] = ring([0.07, 0.15], Math.PI / 2)
  return mergeGeometries([
    part(grid(crown.length, (i, a) => ring(crown[i], a)), teal, { wear: 0.05 }), part(grid(band.length, (i, a) => ring(band[i], a)), '#e8852b', { wear: 0.12 }), part(peak, '#1d2527', { wear: 0.1 }), part(cord, '#e9c46a'),
    part(new RoundedBoxGeometry(0.1, 0.075, 0.022, 3, 0.01), '#e9c46a', { at: [bx, by, bz], turn: [-0.2, 0, 0], wear: 0.2 }), part(new THREE.TorusGeometry(0.06, 0.012, 8, 24), '#2c3a58', { at: [0, 0.725, 0], turn: [Math.PI / 2, 0, 0] }),
  ])
}

// A scarf wound once round his neck and knotted to one side, with two ends hanging down his chest.
function scarf() {
  const teal = '#12706c', deep = '#0e5a58', list = [], loop = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * (0.235 + Math.sin(a * 3) * 0.006), 0.14 + Math.sin(a * 2 + 0.6) * 0.012 - Math.max(0, Math.sin(a)) * 0.03, Math.sin(a) * (0.235 + Math.cos(a * 5) * 0.005)) }), true)
  // Folds run along it, so its cross-section is a soft star that turns as it goes round.
  const tube = new THREE.TubeGeometry(loop, 110, 0.062, 18, true), p = tube.attributes.position, n = tube.attributes.normal, uv = tube.attributes.uv
  for (let i = 0; i < p.count; i++) { const by = Math.sin(uv.getY(i) * Math.PI * 10 + uv.getX(i) * Math.PI * 4) * 0.008; p.setXYZ(i, p.getX(i) + n.getX(i) * by, p.getY(i) + n.getY(i) * by * 0.8, p.getZ(i) + n.getZ(i) * by) }
  tube.computeVertexNormals()
  list.push(part(tube, teal), part(new THREE.SphereGeometry(1, 20, 14).scale(0.072, 0.066, 0.058), deep, { at: [0.115, 0.095, 0.262], turn: [0, 0.4, 0.5] }))
  for (const [x0, long, lean, hex] of [[0.1, 0.36, -0.1, teal], [0.15, 0.27, 0.16, deep]]) {
    const wide = 0.108, g = new RoundedBoxGeometry(wide, long, 0.024, 4, 0.01), q = g.attributes.position
    // It lies against his chest, which swells out and falls away again.
    for (let i = 0; i < q.count; i++) { const down = long / 2 - q.getY(i), x = q.getX(i), f = Math.sin((x / wide) * 9 + down * 7) * 0.007; q.setXYZ(i, x0 + x * (0.72 + down * 0.9) + lean * down, 0.09 - down, q.getZ(i) + 0.262 + Math.sin(Math.min(1, down / 0.36) * 2.1) * 0.102 + f) }
    g.computeVertexNormals()
    list.push(part(g, hex))
    for (let k = 0; k < 7; k++) { const x = (k / 6 - 0.5) * wide * 0.92 * (0.72 + long * 0.9); list.push(part(new THREE.CylinderGeometry(0.0065, 0.004, 0.05, 6), '#e8852b', { at: [x0 + x + lean * long, 0.09 - long - 0.02, 0.262 + Math.sin(Math.min(1, long / 0.36) * 2.1) * 0.102] })) }
    list.push(part(new RoundedBoxGeometry(wide * (0.74 + long * 0.88), 0.024, 0.03, 2, 0.008), '#e8852b', { at: [x0 + lean * (long - 0.045), 0.09 - long + 0.045, 0.264 + Math.sin(Math.min(1, (long - 0.045) / 0.36) * 2.1) * 0.102] }))
  }
  return mergeGeometries(list)
}

export const KIT = {
  cap: { joint: 'head', build: cap },
  scarf: { joint: 'root', build: scarf },
  helmet: { joint: 'head', build: helmet },
  // In his left hand, tipped up to be read. `arm` is how far that arm comes forward to hold it.
  clipboard: { joint: 'armL', build: clipboard, at: [0.05, -0.47, 0.13], turn: [0.95, -0.42, 0.1], arm: [-0.95, 0, -0.12] },
}
