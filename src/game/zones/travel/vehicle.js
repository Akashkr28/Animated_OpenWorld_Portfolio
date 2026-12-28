import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { lathe, V } from '../shapes'
import { part } from '../village/kit'

// Cars, drawn from a side view. A body is one smooth skin stretched over cross-sections, with its wheel arches, windows and
// door gaps cut along the way. Lengths run from the back (-) to the front (+) along z, x is across, and the ground is at 0.
// The colour's alpha is how worn the paint is, and 1 means rubber (see `vehicle` in player/paint.js).
const WHITE = '#e2e4e2', GLASS = '#1b262c', BLACK = '#232427', GAP = '#3c3f42', TYRE = '#26262a', SILVER = '#b3b9c0', PLATE = '#f2b632', RED = '#7d1712', LINING = '#4b4a4a', CARPET = '#5d5751'
const { lerp, smoothstep, clamp } = THREE.MathUtils

// Reads a height or width off a list of [along, value], with its corners rounded.
const reader = (keys, soft = 0.07) => {
  const at = (s) => {
    if (s <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) if (s <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], (s - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]))
    return keys.at(-1)[1]
  }
  return (s) => [-1, -0.5, 0, 0.5, 1].reduce((sum, k) => sum + at(s + k * soft), 0) / 5
}

const LOW = [0, 0.35, 0.72, 1], MID = [0.22, 0.45, 0.7, 0.9, 1], HIGH = [0.09, 0.3, 0.52, 0.74, 0.9, 1], OVER = [0.025, 0.07, 0.15, 0.3, 0.5, 0.75, 1]
const WAIST = LOW.length + MID.length - 1, EDGE = WAIST + HIGH.length // the rows of the belt line and the roof's edge

class Skin {
  positions = []; colors = []
  tri(a, b, c, hex, wear) {
    const k = new THREE.Color(hex)
    for (const p of [a, b, c]) {
      // Road dust, thickest along the sills.
      const dust = wear === 1 ? 0 : 0.42 * (1 - smoothstep(p.y, 0.2, 0.62))
      this.positions.push(p.x, p.y, p.z)
      this.colors.push(lerp(k.r, 0.26, dust), lerp(k.g, 0.21, dust), lerp(k.b, 0.16, dust), wear)
    }
  }
  // A four-sided patch, turned to face away from `inside`.
  quad(a, b, c, d, inside, hex, wear = 0.12) {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).add(c.clone().sub(a).cross(d.clone().sub(a))), out = a.clone().add(c).multiplyScalar(0.5).sub(inside)
    const [p, q, r, s] = n.dot(out) < 0 ? [d, c, b, a] : [a, b, c, d]
    if (p.distanceToSquared(q) > 1e-8 && q.distanceToSquared(r) > 1e-8) this.tri(p, q, r, hex, wear)
    if (r.distanceToSquared(s) > 1e-8 && s.distanceToSquared(p) > 1e-8) this.tri(p, r, s, hex, wear)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4))
    g.computeVertexNormals()
    return toCreasedNormals(g, 0.62)
  }
}

// Built a piece at a time: it stops at each `yield`, so whoever is asking can let a frame go by.
export function* buildVehicle(plan) {
  const { rear, front, sill, axles, wheel, arch, high, screen, windows = [], doors = [], open, rake = 0, bulge = 0.09, bands = [], shut } = plan
  const top = reader(plan.top), belt = reader(plan.belt), half = reader(plan.half, 0.03), roof = reader(plan.roof), skin = new Skin(), parts = []
  const reach = Math.sqrt(arch ** 2 - (wheel - sill) ** 2)
  const low = (s) => { const c = axles.find((a) => Math.abs(s - a) < reach); return c === undefined ? sill : wheel + Math.sqrt(arch ** 2 - (s - c) ** 2) }
  const leaned = (x, y, s) => V(x, y, s + rake * Math.max(0, y - high) * (1 - smoothstep(s, rear, rear + 1.1)))

  // One side of the body where it's cut across, from the sill up over the shoulder to the middle of the roof.
  const section = (s, k) => {
    const h = half(s), b = belt(s), t = top(s), r = Math.min(roof(s), h - 0.03), crown = Math.min(plan.crown ?? 0.075, (t - b) * 0.6), edge = t - crown, from = k ?? low(s), list = []
    const wide = (y) => { const v = clamp((y - sill) / (b - sill), 0, 1); return h - 0.05 * (1 - v) ** 2 - 0.028 * smoothstep(v, 0.8, 1) - 0.012 * smoothstep(v, 0.62, 0.66) * (1 - smoothstep(v, 0.66, 0.9)) }
    for (const f of LOW) { const y = lerp(from, high, f); list.push([wide(y), y]) }
    for (const f of MID) { const y = lerp(high, b, f); list.push([wide(y), y]) }
    for (const f of HIGH) list.push([lerp(wide(b), r, f ** 1.2), lerp(b, edge, f)])
    for (const f of OVER) list.push([r * (1 - f), edge + (t - edge) * (1 - (1 - f) ** 5)])
    return list.map(([x, y]) => leaned(x, y, s))
  }

  const cuts = new Set([rear, front, ...screen, ...windows.flat(), ...doors.flatMap((d) => [d - 0.006, d + 0.006])])
  for (const c of axles) for (let i = 0; i <= 14; i++) cuts.add(c + Math.cos((i / 14) * Math.PI) * reach)
  for (let s = rear; s < front; s += 0.11) if (![...cuts].some((c) => Math.abs(c - s) < 0.035)) cuts.add(s)
  const stations = [...cuts].sort((a, b) => a - b), rings = stations.map((s) => section(s)), last = rings[0].length - 1
  const within = (s, [a, b]) => s > a && s < b
  // `row` is counted up the section, between one point and the next.
  const paint = (s, row, y) => {
    if (row >= EDGE + 2 && within(s, screen) && row < last + 1) return GLASS
    if (row > WAIST && row < EDGE - 1 && windows.some((w) => within(s, w))) return GLASS
    if (doors.some((d) => Math.abs(s - d) < 0.006) && y > sill + 0.06 && row < EDGE) return GAP
    if (y < sill + 0.07 && row < 1) return BLACK
    return bands.find((b) => row === b.row)?.hex ?? WHITE
  }
  for (let i = 0; i < stations.length - 1; i++) {
    const s = (stations[i] + stations[i + 1]) / 2, a = rings[i], b = rings[i + 1], inside = V(0, 0.75, s)
    for (let k = 0; k < last; k++) {
      const hex = paint(s, k, (a[k].y + a[k + 1].y) / 2)
      for (const q of [1, -1]) { const m = (p) => V(p.x * q, p.y, p.z); skin.quad(m(a[k]), m(a[k + 1]), m(b[k + 1]), m(b[k]), V(k < EDGE ? 0 : m(a[k]).x * 0.6, k < EDGE ? inside.y : 0.4, s), hex, hex === GLASS ? 0 : 0.12) }
    }
    if (i % 6 === 5) yield
  }

  // ---- Closing the ends: each row of the section carried across to the other side, bowed a little.
  const ACROSS = 14
  const close = (ring, dir, bow, rows, hexOf, inset = 0) => {
    const at = (k, j) => { const t = 1 - (2 * j) / ACROSS, p = ring[k]; return V(p.x * t, p.y, p.z + dir * (bow * (1 - t * t) - inset)) }
    for (let k = rows[0]; k < rows[1]; k++) for (let j = 0; j < ACROSS; j++) { const hex = hexOf(k, Math.abs(1 - (2 * (j + 0.5)) / ACROSS), ring[k].y); skin.quad(at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j), V(0, ring[k].y, ring[k].z - dir * 2), hex, hex === GLASS ? 0 : 0.14) }
    return at
  }
  const nose = section(front, sill), tail = section(rear, sill)
  close(nose, 1, bulge, [0, last], (k, t, y) => (y < sill + 0.12 ? BLACK : WHITE))
  const noseAt = (x, y) => { const k = Math.max(1, nose.findIndex((p) => p.y >= y)), w = lerp(nose[k - 1].x, nose[k].x, clamp((y - nose[k - 1].y) / (nose[k].y - nose[k - 1].y || 1), 0, 1)); return front + bulge * (1 - (x / w) ** 2) }
  const row = open ? LOW.length : last // the open boot starts just above the bumper
  close(tail, -1, bulge * 0.6, [0, row], (k, t, y) => (y < sill + 0.12 ? BLACK : shut && k > WAIST && k < EDGE - 1 && t < 0.82 ? GLASS : bands.find((b) => b.row === k)?.hex ?? WHITE))

  let gate = null
  if (open) {
    // ---- The boot: a rubber lip, a lined space, and the hatch swung up out of the way.
    const deep = rear + 1.0, floor = tail[row].y, middle = lerp(floor, tail[last].y, 0.5), inner = tail.map((p) => V(p.x * 0.91, middle + (p.y - middle) * 0.9 - 0.004, p.z + 0.03))
    for (const q of [1, -1]) {
      const m = (p) => V(p.x * q, p.y, p.z), far = (p) => V(p.x * q * 0.97, p.y, deep)
      for (let k = row; k < last; k++) {
        skin.quad(m(tail[k]), m(tail[k + 1]), m(inner[k + 1]), m(inner[k]), V(0, middle, 3), k > row + 1 ? WHITE : BLACK, 0.1)
        const p = m(inner[k]); skin.quad(p, m(inner[k + 1]), far(inner[k + 1]), far(inner[k]), V(p.x * 3, p.y + (p.y - middle) * 3, p.z), LINING, 1)
        skin.quad(far(inner[k]), far(inner[k + 1]), V(0, inner[k + 1].y, deep), V(0, inner[k].y, deep), V(0, middle, deep + 1), '#3f4146', 1)
      }
      const a = m(inner[row]), f = far(inner[row])
      skin.quad(a, V(0, a.y, a.z), V(0, f.y, f.z), f, V(0, -1, a.z), CARPET, 1)
      for (let j = 0; j < ACROSS / 2; j++) { const x = (i) => tail[row].x * q * (1 - (2 * i) / ACROSS), z = (i) => tail[row].z - bulge * 0.6 * (1 - (1 - (2 * i) / ACROSS) ** 2); skin.quad(V(x(j), floor, z(j)), V(x(j + 1), floor, z(j + 1)), V(x(j + 1), a.y, a.z), V(x(j), a.y, a.z), V(0, -1, a.z), BLACK, 0.3) }
      // The back seats, seen from behind.
      parts.push(part(new RoundedBoxGeometry(0.62, 0.5, 0.16, 3, 0.06), '#5b5e64', { at: [q * 0.34, floor + 0.3, deep - 0.1], turn: [0.16, 0, 0], wear: 1 }), part(new RoundedBoxGeometry(0.26, 0.17, 0.1, 3, 0.045), '#5b5e64', { at: [q * 0.34, floor + 0.64, deep - 0.04], wear: 1 }))
    }
    // The hatch, made where it shuts and then turned about its hinge.
    const leaf = new Skin(), hinge = V(0, tail[last].y - 0.01, tail[last].z + 0.02), up = plan.lift ?? -1.52, spin = new THREE.Matrix4().makeRotationX(-up)
    const at = (k, j, back = 0) => { const t = 1 - (2 * j) / ACROSS, p = tail[k]; return V(p.x * t * (0.97 - back), p.y - 0.004 - back * 0.2, p.z - 0.055 * (1 - t * t) + back).sub(hinge).applyMatrix4(spin).add(hinge) }
    const heart = at(WAIST + 2, ACROSS / 2, 0.028)
    for (let k = row; k < last; k++) for (let j = 0; j < ACROSS; j++) {
      const t = Math.abs(1 - (2 * (j + 0.5)) / ACROSS), hex = k > WAIST && k < EDGE - 1 && t < 0.85 ? GLASS : WHITE
      const out = at(k, j).add(at(k, j, 0.05).sub(at(k, j)).multiplyScalar(20)), back = at(k, j).add(at(k, j).sub(at(k, j, 0.05)).multiplyScalar(20))
      leaf.quad(at(k, j), at(k, j + 1), at(k + 1, j + 1), at(k + 1, j), out, hex, hex === GLASS ? 0 : 0.12)
      leaf.quad(at(k, j, 0.05), at(k, j + 1, 0.05), at(k + 1, j + 1, 0.05), at(k + 1, j, 0.05), back, hex === GLASS ? GLASS : '#8d9092', hex === GLASS ? 0 : 0.3)
      if (k === row) leaf.quad(at(k, j), at(k, j + 1), at(k, j + 1, 0.05), at(k, j, 0.05), heart, WHITE, 0.4)
    }
    for (let k = row; k < last; k++) for (const j of [0, ACROSS]) leaf.quad(at(k, j), at(k + 1, j), at(k + 1, j, 0.05), at(k, j, 0.05), heart, WHITE, 0.4)
    parts.push(leaf.geometry())
    gate = { at: (u, w) => { const k = row + clamp(u, 0, 1) * (last - 2 - row), a = Math.floor(k), j = ((1 - w) / 2) * ACROSS; return at(a, j).lerp(at(Math.min(a + 1, last), j), k - a) } }
    // Its gas struts, and a handle that has seen some use.
    const between = (a, b, r, hex) => { const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), d = b.clone().sub(a).normalize(); return part(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)), hex, { at: a.clone().lerp(b, 0.5).toArray() }) }
    for (const j of [1, ACROSS - 1]) { const to = at(WAIST + 2, j, 0.06), from = inner[WAIST + 3], root = V(Math.sign(to.x) * from.x * 0.98, from.y, from.z), mid = root.clone().lerp(to, 0.55); parts.push(between(root, mid, 0.013, BLACK), between(mid, to, 0.007, SILVER)) }
  }

  yield
  // ---- Underneath: wheel wells, and a floor to stop the light coming through.
  for (const c of axles) for (const q of [1, -1]) {
    const inX = half(c) - 0.36, N = 16, from = Math.asin((sill - wheel) / arch), at = (i) => from + (i / N) * (Math.PI - from * 2)
    for (let i = 0; i < N; i++) {
      const p = (a, x) => V(q * x, wheel + Math.sin(a) * arch, c + Math.cos(a) * arch), outX = half(c) - 0.02
      skin.quad(p(at(i), outX), p(at(i + 1), outX), p(at(i + 1), inX), p(at(i), inX), V(q * inX, wheel + Math.sin(at(i)) * 9, c + Math.cos(at(i)) * 9), '#17181a', 1)
      skin.quad(p(at(i), inX), p(at(i + 1), inX), V(q * inX, wheel - 0.05, c), V(q * inX, wheel - 0.05, c), V(0, wheel, c), '#17181a', 1)
    }
  }
  const wide = half(0) - 0.07
  skin.quad(V(-wide, sill + 0.01, rear + 0.05), V(wide, sill + 0.01, rear + 0.05), V(wide, sill + 0.01, front - 0.05), V(-wide, sill + 0.01, front - 0.05), V(0, 2, 0), '#17181a', 1)

  yield
  // ---- Wheels: a tyre with a rounded tread, a dished rim, five spokes and a cap.
  const r = wheel + 0.012, w = plan.tyre ?? 0.2
  for (const [i, c] of axles.entries()) {
    for (const q of [1, -1]) {
      yield
      const spin = i * 0.7 + (q > 0 ? 0.3 : 1.1), x = half(c) - w / 2 - 0.045, on = (g, hex, wear, o = 0) => parts.push(part(g.rotateZ(-Math.PI / 2 * q), hex, { at: [q * (x + o), r - 0.022, c], wear }))
      const R = r, rim = r * 0.66
      on(lathe([[rim, -w / 2], [R - 0.045, -w / 2], [R - 0.012, -w / 2 + 0.02], [R, -w / 2 + 0.05], [R, w / 2 - 0.05], [R - 0.012, w / 2 - 0.02], [R - 0.045, w / 2], [rim + 0.012, w / 2 - 0.004], [rim, w / 2 - 0.02]], 40), TYRE, 1)
      on(lathe([[0.001, w / 2 - 0.09], [rim * 0.9, w / 2 - 0.08], [rim * 0.95, w / 2 - 0.02], [rim + 0.004, w / 2 - 0.012]], 36), '#55595f', 0.2)
      for (let k = 0; k < (plan.spokes ?? 5); k++) { const a = spin + (k / (plan.spokes ?? 5)) * Math.PI * 2, g = new RoundedBoxGeometry(rim * 0.34, 0.03, rim * 0.92, 1, 0.013).translate(0, w / 2 - 0.045, rim * 0.5).rotateY(a); on(g, SILVER, 0.35) }
      on(lathe([[0.001, w / 2 - 0.012], [0.035, w / 2 - 0.014], [0.05, w / 2 - 0.03], [0.055, w / 2 - 0.06]], 20), SILVER, 0.2)
      for (let k = 0; k < 5; k++) { const a = spin + 0.6 + (k / 5) * Math.PI * 2; on(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6).translate(Math.cos(a) * 0.075, w / 2 - 0.03, Math.sin(a) * 0.075), '#6a6e74', 0) }
    }
  }

  yield
  // ---- Everything bolted on: lamps, grille, bumpers, blank plates, handles, mirrors and wipers.
  const block = (x, y, z, r, round = 2) => new RoundedBoxGeometry(x, y, z, round, r), lens = [], tails = [], { lamp } = plan
  for (const q of [1, -1]) {
    const z = noseAt(lamp.x, lamp.y), yaw = q * lamp.yaw
    parts.push(part(new THREE.SphereGeometry(1, 24, 16).scale(lamp.w * 1.14, lamp.h * 1.24, 0.05), '#30353a', { at: [q * lamp.x, lamp.y, z - 0.012], turn: [-0.1, yaw, q * lamp.roll] }))
    lens.push(new THREE.SphereGeometry(1, 24, 16).scale(lamp.w, lamp.h, 0.046).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.1, yaw, q * lamp.roll)).setPosition(q * lamp.x, lamp.y, z + 0.006)))
    parts.push(part(block(0.17, 0.09, 0.05, 0.02), BLACK, { at: [q * (lamp.x - 0.02), sill + 0.16, noseAt(lamp.x, sill + 0.16)], turn: [0, yaw * 0.7, 0] }), part(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 18), '#cfd4d6', { at: [q * (lamp.x - 0.02), sill + 0.16, noseAt(lamp.x, sill + 0.16) + 0.024], turn: [Math.PI / 2, 0, 0] }))
    const { y, h: tall, w: across = 0.09 } = plan.tail
    const k = tail.findIndex((p) => p.y >= y), edge = tail[k]
    parts.push(part(block(across + 0.02, tall + 0.03, 0.12, 0.03), '#3a1512', { at: [q * (edge.x - across * 0.42), y, edge.z + 0.028], turn: [-Math.atan(rake) * 0.5, q * -0.3, 0] }))
    tails.push(block(across, tall, 0.12, 0.03).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.atan(rake) * 0.5, q * -0.3, 0)).setPosition(q * (edge.x - across * 0.42), y, edge.z + 0.018)))
    // Mirrors on a stalk, with real glass behind.
    const { mirror } = plan, mx = half(mirror.z)
    parts.push(part(block(0.13, 0.035, 0.05, 0.015), BLACK, { at: [q * (mx + 0.02), mirror.y - 0.05, mirror.z] }), part(new THREE.SphereGeometry(1, 20, 14).scale(0.1, mirror.h ?? 0.075, 0.06), plan.mirrorHex ?? WHITE, { at: [q * (mx + 0.13), mirror.y, mirror.z], wear: 0.3 }), part(new THREE.SphereGeometry(1, 18, 12).scale(0.082, (mirror.h ?? 0.075) * 0.82, 0.02), '#8fa1ab', { at: [q * (mx + 0.13), mirror.y, mirror.z - 0.048] }))
    for (const z of plan.handles) { const ring = section(z), hy = belt(z) - 0.1, at = ring.find((p) => p.y >= hy); parts.push(part(block(0.035, 0.03, 0.17, 0.012), BLACK, { at: [q * (at.x + 0.012), hy, z] }), part(block(0.012, 0.06, 0.12, 0.005), '#9a9d9e', { at: [q * (at.x + 0.001), hy, z] })) }
    // A rubbing strip along the doors.
    parts.push(part(block(0.02, 0.045, plan.strip[1] - plan.strip[0], 0.009), BLACK, { at: [q * (half(0) - 0.006), high - 0.14, (plan.strip[0] + plan.strip[1]) / 2], wear: 0.5 }))
  }
  yield
  // Grille slats follow the bow of the nose.
  const { grille } = plan
  const across = (y, half_, tall, hex, lift, n = 9) => { for (let i = 0; i < n; i++) { const a = -half_ + (i / n) * half_ * 2, b = -half_ + ((i + 1) / n) * half_ * 2, z0 = noseAt(a, y), z1 = noseAt(b, y), len = Math.hypot(b - a, z1 - z0); parts.push(part(block(len + 0.03, tall, 0.05, Math.min(0.012, tall * 0.4), 1), hex, { at: [(a + b) / 2, y, (z0 + z1) / 2 + lift], turn: [0, -Math.atan2(z1 - z0, b - a), 0], wear: 0.15 })) } }
  across(grille.y, grille.w, grille.h, '#26282b', -0.012)
  for (let k = 0; k < grille.slats; k++) across(grille.y + ((k + 0.5) / grille.slats - 0.5) * grille.h * 0.86, grille.w - 0.03, 0.018, SILVER, 0.004)
  across(sill + 0.17, lamp.x - 0.18, 0.1, '#26282b', -0.012)
  across(sill + 0.035, half(front) - 0.05, 0.05, BLACK, 0.0, 16)
  // Blank plates: yellow, as on any car for hire, with nothing written on them.
  parts.push(part(block(0.42, 0.1, 0.018, 0.006), PLATE, { at: [0, plan.plate, noseAt(0, plan.plate) + 0.022], wear: 0.3 }), part(block(0.45, 0.13, 0.014, 0.006), BLACK, { at: [0, plan.plate, noseAt(0, plan.plate) + 0.012] }))
  const back = tail[0].z - bulge * 0.6
  parts.push(part(block(0.42, 0.1, 0.018, 0.006), PLATE, { at: [0, sill + 0.24, back - 0.016], wear: 0.3 }), part(block(0.45, 0.13, 0.014, 0.006), BLACK, { at: [0, sill + 0.24, back - 0.006] }))
  // Wipers at rest along the foot of the windscreen.
  const over = (s, x) => { const t = top(s), b = belt(s), r = Math.min(roof(s), half(s) - 0.03), crown = Math.min(plan.crown ?? 0.075, (t - b) * 0.6), k = clamp(Math.abs(x) / r, 0, 1); return t - crown * k ** 5 }
  const foot = screen[1] - 0.03
  for (const [a, b] of [[-0.02, -0.56], [0.42, -0.08]]) {
    const p = V(a, over(foot, a) + 0.03, foot), q = V(b, over(foot - 0.1, b) + 0.02, foot - 0.1), d = q.clone().sub(p)
    parts.push(part(new RoundedBoxGeometry(0.016, d.length(), 0.014, 1, 0.005).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())), '#202124', { at: p.lerp(q, 0.5).toArray(), wear: 1 }))
  }

  yield
  const shell = skin.geometry()
  yield
  const body = mergeGeometries([shell, ...parts].map((g) => { const q = g.index ? g.toNonIndexed() : g; for (const name of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(name)) q.deleteAttribute(name); return q }))
  yield
  const bare = (list) => mergeGeometries(list.map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
  return { body, lens: bare(lens), tails: bare(tails), over, roof, top, half, gate, floor: open ? tail[row].y : 0, noseAt }
}

// An ordinary family car for hire, its boot open. Not any make in particular.
export const CAR = {
  rear: -2.0, front: 2.02, sill: 0.25, high: 0.76, wheel: 0.325, arch: 0.395, axles: [-1.27, 1.27], rake: 0.24, bulge: 0.17,
  top: [[-2.0, 1.53], [-1.6, 1.6], [-0.5, 1.645], [0.2, 1.61], [0.46, 1.53], [1.12, 1.06], [1.3, 1.0], [1.8, 0.9], [1.96, 0.82], [2.02, 0.74]],
  belt: [[-2.0, 1.06], [-1.4, 1.03], [0.9, 0.95], [1.5, 0.9], [2.02, 0.68]], half: [[-2.0, 0.7], [-1.93, 0.775], [-1.8, 0.83], [-1.2, 0.865], [1.2, 0.865], [1.62, 0.84], [1.84, 0.78], [1.95, 0.7], [2.02, 0.6]], roof: [[-2.0, 0.56], [-1.8, 0.62], [-1.2, 0.64], [0.3, 0.64], [0.9, 0.72], [1.2, 0.76], [1.8, 0.68], [2.02, 0.56]],
  screen: [0.4, 1.1], windows: [[-1.82, -1.22], [-1.13, -0.34], [-0.26, 0.6]], doors: [-1.17, -0.3, 0.88], handles: [-1.0, -0.12], strip: [-0.8, 0.78], open: true,
  lamp: { x: 0.49, y: 0.69, w: 0.17, h: 0.062, yaw: 0.62, roll: 0.16 }, tail: { y: 0.98, h: 0.34, w: 0.1 }, grille: { y: 0.64, w: 0.27, h: 0.13, slats: 3 }, plate: 0.47, mirror: { y: 1.02, z: 0.72 },
}
// A tempo traveller: twelve seats, a high roof and a stubby nose, with a teal and orange band down its sides.
export const VAN = {
  rear: -2.62, front: 2.62, sill: 0.32, high: 0.88, wheel: 0.36, arch: 0.44, axles: [-1.45, 1.75], rake: 0.04, bulge: 0.11, crown: 0.13, shut: true, tyre: 0.21, spokes: 7,
  top: [[-2.62, 2.42], [-2.3, 2.5], [0.9, 2.5], [1.25, 2.42], [1.5, 2.2], [2.05, 1.38], [2.2, 1.26], [2.5, 1.14], [2.58, 1.06], [2.62, 1.0]],
  belt: [[-2.62, 1.36], [1.4, 1.34], [2.0, 1.2], [2.62, 0.92]], half: [[-2.62, 0.8], [-2.55, 0.88], [-2.4, 0.935], [-2.2, 0.95], [1.9, 0.95], [2.25, 0.91], [2.46, 0.85], [2.56, 0.77], [2.62, 0.68]], roof: [[-2.62, 0.72], [-2.45, 0.79], [1.0, 0.8], [1.9, 0.82], [2.62, 0.62]],
  screen: [1.36, 2.02], windows: [[-2.44, -1.62], [-1.54, -0.7], [-0.62, 0.22], [0.3, 0.92], [1.02, 1.62]], doors: [0.26, 0.97, 1.76], handles: [0.38, 1.1], strip: [-0.95, 1.2],
  bands: [{ row: LOW.length, hex: '#0f5150' }, { row: LOW.length + 1, hex: '#e8852b' }],
  lamp: { x: 0.55, y: 0.86, w: 0.13, h: 0.092, yaw: 0.42, roll: 0 }, tail: { y: 1.1, h: 0.42, w: 0.1 }, grille: { y: 0.84, w: 0.36, h: 0.2, slats: 4 }, plate: 0.58, mirror: { y: 1.52, z: 1.62, h: 0.13 }, mirrorHex: '#33363a',
}
