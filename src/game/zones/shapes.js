import * as THREE from 'three'
import { mulberry32 } from '../world/heightfield'
import { BARK, METAL, SHAKE, STONE, WOOD } from '../world/textures'
import { Mesher } from './cabin/Mesher'
import { surfaceOf as cabinSurface } from './cabin/cabin'
import { bumps } from './cabin/snow'

// Shapes shared by everything built outside the cabin: round timber, rope, logs and turned pots.
export const V = (x, y, z) => new THREE.Vector3(x, y, z)
export const TAU = Math.PI * 2
export const ROPE = '#c9b184', BARKY = '#6d5240', SPLIT = '#c39a68', IRON = '#3b3a44', KNOB = '#c98f3d', POLE = '#8a6242'
export const STONES = ['#8d8794', '#9a949f', '#7c7685', '#a39c9f']
const SURFACES = new Map([
  [ROPE, [SHAKE, 0]], [BARKY, [BARK, 0]], [SPLIT, [SHAKE, 0]], [IRON, [METAL, 0]], [POLE, [WOOD, 0]], ...STONES.map((c) => [c, [STONE, 0]]),
])
// A Mesher that knows these colours, the cabin's, and any `extra` ones as [colour, [surface, painted]].
export function mesher(seed, extra = []) {
  const own = new Map(extra), m = new Mesher(seed)
  m.surfaceOf = (hex) => own.get(hex) ?? SURFACES.get(hex) ?? cabinSurface(hex)
  return m
}

// A round stick between two points, tapering from r0 to r1.
const X = V(1, 0, 0), Y = V(0, 1, 0)
export function rod(m, a, b, r0, r1, hex, { sides = 8, shade = 0.06 } = {}) {
  const dir = b.clone().sub(a).normalize(), p = (Math.abs(dir.y) > 0.9 ? X : Y).clone().cross(dir).normalize(), q = dir.clone().cross(p)
  const ring = Array.from({ length: sides }, (_, i) => [Math.cos((i / sides) * TAU), Math.sin((i / sides) * TAU)])
  m.beam(ring, (u, v, end) => (end ? b : a).clone().addScaledVector(p, u * (end ? r1 : r0)).addScaledVector(q, v * (end ? r1 : r0)), hex, shade)
}
// `hex` must be a colour whose surface suits rope.
export function rope(m, a, b, sag, { r = 0.011, parts = 7, hex = ROPE } = {}) {
  const n = parts, at = (t) => a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0))
  for (let i = 0; i < n; i++) rod(m, at(i / n), at((i + 1.04) / n), r, r, hex, { sides: 5, shade: 0.03 })
}
// Turned pots, from a profile of [radius, height] running up the outside.
export const lathe = (profile, sides = 28) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides)

// A log lying along x: lumpy bark, a rounded lip, and growth rings on both sawn ends.
export function log(m, { length, radius, seed, hex = BARKY, sides = 18 }) {
  const n = bumps(seed), rand = mulberry32(seed), steps = Math.max(4, Math.round(length * 5))
  const wide = (x, a) => radius * (0.93 + n(x * 2.2 + 5, Math.cos(a) * 1.6 + 4) * 0.09 + n(x * 6 + 1, Math.sin(a) * 4 + a) * 0.05)
  const point = (i, k, lip = 1) => {
    const x = (i / steps - 0.5) * length, a = ((k % sides) / sides) * TAU
    return V(x, Math.cos(a) * wide(x, a) * lip, Math.sin(a) * wide(x, a) * lip)
  }
  m.begin(hex, V(0, 0, 0), X, radius)
  const color = m.vary(hex, 0.05), around = Math.max(1, Math.round((TAU * radius) / 0.85))
  for (let k = 0; k < sides; k++) {
    const middle = ((k + 0.5) / sides) * TAU
    // Wrapped round the trunk, or every flat of it would show the same strip of bark.
    m.uvAt = (p) => {
      const a = Math.atan2(p.z, p.y), turn = middle + Math.atan2(Math.sin(a - middle), Math.cos(a - middle))
      return [p.x / 0.85 + m.texture.slide, (turn / TAU) * around + m.texture.shift]
    }
    for (let i = 0; i < steps; i++) m.face([point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)], V(((i + 0.5) / steps - 0.5) * length, 0, 0), color)
    for (const [i, s] of [[0, -1], [steps, 1]]) {
      const out = V(s * 0.018, 0, 0)
      m.face([point(i, k), point(i, k + 1), point(i, k + 1, 0.93).add(out), point(i, k, 0.93).add(out)], V(0, 0, 0), color)
    }
  }
  delete m.uvAt
  for (const [i, s] of [[0, -1], [steps, 1]]) {
    m.begin(SPLIT, point(i, 0, 0), Y, radius)
    // Rings are never centred, and one side has dried and cracked.
    const heart = V(0, (rand() - 0.5) * radius * 0.3, (rand() - 0.5) * radius * 0.3), crack = Math.floor(rand() * sides)
    const cuts = [0.93, 0.86, 0.74, 0.66, 0.53, 0.46, 0.33, 0.27, 0.15, 0.09, 0]
    const at = (c, k) => point(i, k, cuts[c]).addScaledVector(heart, 1 - cuts[c]).add(V(s * (0.018 + (c % 2) * 0.002), 0, 0))
    for (let c = 0; c < cuts.length - 1; c++) {
      const tone = new THREE.Color(c % 2 ? '#a97c4c' : '#d3aa74').multiplyScalar(0.82 + 0.2 * (c / cuts.length))
      for (let k = 0; k < sides; k++) m.face([at(c, k), at(c, k + 1), at(c + 1, k + 1), at(c + 1, k)], V(0, 0, 0), k === crack && c < 8 ? new THREE.Color('#33231a') : tone)
    }
  }
}

export const placed = (x, y, z, turn = 0, tilt = 0, roll = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(roll, turn, tilt, 'YXZ')).setPosition(x, y, z)
