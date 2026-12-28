import * as THREE from 'three'
import { heights, mulberry32, SEG, slopeAt, SPAN, WALKWAYS } from './heightfield'
import { CAMP, covers, fromMill, GROVE, groveStones, homes, HOUSE, landmark, MILL, PATHS, PORCH, RIVER, RUINS, SOCIAL, ZONES } from './layout'
import { env } from './environment'
import { LASTING_GLSL, lastingSnow } from './uniforms'
import { isTouchDevice } from '../../lib/device'

// How deep the snow lies, everywhere on the island. Shaders draw it and the robot rides on it, so
// both read the same two pictures: a repeating one of wind-blown drifts, and a map of the island
// saying where snow may pile up and where it has been cleared.

const TILE = 256
const drift = (() => {
  // Rounded noise that repeats at the edges, stretched across the wind and steeper on the far side.
  const rand = mulberry32(404)
  const layer = (nx, nz) => {
    const grid = Array.from({ length: nx * nz }, rand)
    return (u, v) => {
      const x = u * nx, z = v * nz, i = Math.floor(x), j = Math.floor(z)
      const s = (t) => t * t * t * (t * (t * 6 - 15) + 10), fx = s(x - i), fz = s(z - j)
      const at = (a, b) => grid[(((b % nz) + nz) % nz) * nx + (((a % nx) + nx) % nx)]
      return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz
    }
  }
  const broad = layer(4, 7), mid = layer(9, 15), small = layer(22, 30), bend = layer(5, 5)
  const data = new Uint8Array(TILE * TILE)
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const u = i / TILE, v = j / TILE, w = v + (bend(u, v) - 0.5) * 0.16
    const ridge = 1 - Math.abs(mid(u, w) * 2 - 1)
    data[j * TILE + i] = 255 * Math.min(1, broad(u, w) * 0.5 + ridge * ridge * 0.34 + small(u, w) * 0.16)
  }
  return data
})()

const MAP = isTouchDevice() ? 1024 : 2048
const map = (() => {
  // Red: how much snow may lie here. Green: how far the ground has been cleared.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = MAP
  const c = canvas.getContext('2d', { willReadFrequently: true })
  const px = MAP / SPAN, at = (v) => (v + SPAN / 2) * px
  c.fillStyle = 'rgb(255,0,0)'
  c.fillRect(0, 0, MAP, MAP)
  c.lineCap = c.lineJoin = 'round'
  const line = (points, width) => {
    c.lineWidth = width * 2 * px
    c.beginPath()
    points.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](at(p.x), at(p.z)))
    c.stroke()
  }
  const STEPS = 9
  // Wide and white to narrow and dark, so every edge is a slope.
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = c.fillStyle = `rgb(${255 * (1 - t * 0.9)},${255 * t * 0.42},0)`
    PATHS.forEach((p) => line(p.points, p.width + 1 - t * 1.5))
    for (const [zone, r] of [[ZONES.spawn, 11.4], [ZONES.projects, 13.4], [ZONES.contact, 9.6], [SOCIAL, SOCIAL.radius + 0.6]]) {
      c.beginPath(); c.arc(at(zone.x), at(zone.z), (r + 0.8 - t * 1.6) * px, 0, 7); c.fill()
    }
  }
  // Someone has shovelled from the lane to the porch, more or less.
  const door = PATHS[0].points.filter((p) => p.x < -20)
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = `rgb(${255 * (1 - t * 0.97)},${255 * (0.35 + t * 0.65)},0)`
    line(door, 1.45 - t * 0.75)
  }
  // The miller's own way from the path to the door.
  const walk = MILL.walk.map(([x, z]) => { const [a, b] = fromMill(x, z); return { x: a, z: b } })
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = `rgb(${255 * (1 - t * 0.75)},${255 * t * 0.7},0)`
    line(walk, 1.25 - t * 0.8)
  }
  // The wind scours a hollow round the fallen stone and the broken one, so snow never buries them.
  for (const s of groveStones) if (s.i === GROVE.fallen || s.i === GROVE.broken) for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS, a = s.a + (s.i === GROVE.fallen ? 0.45 : 1.25), from = s.i === GROVE.fallen ? -1.1 : 0, to = s.i === GROVE.fallen ? 1.1 : 1.3
    c.strokeStyle = `rgb(${255 * (1 - t * 0.86)},0,0)`
    line([from, to].map((d) => ({ x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d })), 1.75 - t * 1.0)
  }
  // Everyone who gets to the top walks round the cairn.
  const top = landmark('summit')
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = `rgb(${255 * (1 - t * 0.5)},${255 * t * 0.36},0)`
    line(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2, r = 2.5 + Math.sin(a * 3 + 1) * 0.35; return { x: top.x + Math.cos(a) * r, z: top.z + Math.sin(a) * r } }), 1.15 - t * 0.55)
  }
  // Snow never lies inside the village's buildings or under what's parked there, and thins toward them.
  for (let k = 1; k <= STEPS; k++) for (const h of homes) for (const [x, z, w, d] of covers(h.plan)) {
    const t = k / STEPS, out = x || z ? 0.5 - t * 0.6 : 1.9 - t * 1.75
    c.save()
    c.translate(at(h.x), at(h.z)); c.rotate(-h.turn)
    c.fillStyle = `rgb(${255 * (1 - t)},0,0)`
    c.beginPath(); c.roundRect((x - w - out) * px, (z - d - out) * px, (w + out) * 2 * px, (d + out) * 2 * px, Math.max(0, out) * px); c.fill()
    c.restore()
  }
  // The temple stands in the wind off the sea, so its floor only holds a thin, patchy cover.
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS, out = 3.2 - t * 2.3
    c.fillStyle = `rgb(${255 * (1 - t * 0.81)},0,0)`
    c.beginPath()
    c.roundRect(at(RUINS.x + RUINS.x0 - out), at(RUINS.z + RUINS.z0 - out), (RUINS.x1 - RUINS.x0 + out * 2) * px, (RUINS.z1 - RUINS.z0 + out * 2 + 0.4) * px, (out + 0.3) * px)
    c.fill()
  }
  // Bridges and piers stay clear, with the snow ramping away on every side of the deck.
  c.lineCap = 'butt'
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = `rgb(${255 * (1 - t)},${255 * t * 0.5},0)`
    for (const { a, b, width } of WALKWAYS) {
      const l = Math.hypot(b.x - a.x, b.z - a.z), e = (2.6 - t * 1.6) / l, dx = (b.x - a.x) * e, dz = (b.z - a.z) * e
      line([{ x: a.x - dx, z: a.z - dz }, { x: b.x + dx, z: b.z + dz }], width + 1.7 - t * 1.2)
    }
    // The campfire has melted an uneven ring, and the way to the tent is trodden down.
    c.fillStyle = c.strokeStyle = `rgb(${255 * (1 - t)},${255 * t},0)`
    c.beginPath()
    for (let a = 0; a <= 40; a++) {
      const angle = (a / 40) * Math.PI * 2, r = 2.5 - t * 1.0 + Math.sin(angle * 3 + 1) * 0.14 + Math.sin(angle * 5) * 0.09
      c.lineTo(at(CAMP.x + Math.cos(angle) * r), at(CAMP.z + Math.sin(angle) * r))
    }
    c.fill()
    const { tent, seat, wood } = CAMP, tx = CAMP.x + tent.x, tz = CAMP.z + tent.z, [fx, fz] = tent.face
    line([{ x: CAMP.x + tent.x * 0.4, z: CAMP.z + tent.z * 0.4 }, { x: tx, z: tz }], 0.95 - t * 0.55)
    // Kicked about, but not clear, beside the log and the woodpile.
    c.fillStyle = `rgb(${255 * (1 - t * 0.72)},${255 * t * 0.3},0)`
    for (const [spot, r] of [[seat, 1.25], [wood, 0.95]]) { c.beginPath(); c.arc(at(CAMP.x + spot.x), at(CAMP.z + spot.z), (r + 0.35 - t * 0.6) * px, 0, 7); c.fill() }
    c.strokeStyle = `rgb(${255 * (1 - t)},${255 * t * 0.3},0)`
    line([{ x: tx - fx * (tent.half + 0.55 - t * 0.5), z: tz - fz * (tent.half + 0.55 - t * 0.5) }, { x: tx + fx * (tent.half + 0.5 - t * 0.4), z: tz + fz * (tent.half + 0.5 - t * 0.4) }], tent.wide + 0.72 - t * 0.55)
  }
  c.lineCap = 'round'
  // Down to nothing at the river, over a few metres. A sudden edge showed the mesh as a row of notches.
  c.globalCompositeOperation = 'darken'
  for (let k = 1; k <= STEPS; k++) {
    const t = k / STEPS
    c.strokeStyle = `rgb(${255 * (1 - t)},0,0)`
    RIVER.forEach((p, i) => i && line([RIVER[i - 1], p], p.w + 5.4 - t * 3.8))
  }
  c.globalCompositeOperation = 'source-over'
  const image = c.getImageData(0, 0, MAP, MAP).data, data = new Uint8Array(MAP * MAP * 2)
  for (let i = 0; i < MAP * MAP; i++) { data[i * 2] = image[i * 4]; data[i * 2 + 1] = image[i * 4 + 1] }
  return data
})()

function texture(data, size, format, { type = THREE.UnsignedByteType, filter = THREE.LinearFilter, wrap = THREE.ClampToEdgeWrapping } = {}) {
  const t = new THREE.DataTexture(data, size, size, format, type)
  t.minFilter = t.magFilter = filter
  t.wrapS = t.wrapT = wrap
  t.unpackAlignment = 1
  t.needsUpdate = true
  return { value: t }
}
export const coverUniforms = {
  uLand: texture(heights, SEG + 1, THREE.RedFormat, { type: THREE.FloatType, filter: THREE.NearestFilter }),
  uDrift: texture(drift, TILE, THREE.RedFormat, { wrap: THREE.RepeatWrapping }),
  uYard: texture(map, MAP, THREE.RGFormat),
}

const BROAD = 43, FINE = 12.7 // metres each layer of drifts repeats over
const f = (v) => v.toFixed(3)

export const YARD_GLSL = /* glsl */ `
  uniform sampler2D uYard;
  vec2 yardAt(vec2 p) { return texture2D(uYard, p / ${f(SPAN)} + 0.5).rg; }
`
export const LAND_GLSL = /* glsl */ `
  uniform highp sampler2D uLand;
  // The same triangles as the terrain mesh, so snow never sinks into a slope.
  float landAt(vec2 p) {
    vec2 g = clamp((p / ${f(SPAN)} + 0.5) * ${f(SEG)}, vec2(0.0), vec2(${f(SEG - 0.001)}));
    ivec2 i = ivec2(g);
    vec2 t = fract(g);
    float b = texelFetch(uLand, i + ivec2(1, 0), 0).r, c = texelFetch(uLand, i + ivec2(0, 1), 0).r;
    if (t.x + t.y < 1.0) {
      float a = texelFetch(uLand, i, 0).r;
      return a + (b - a) * t.x + (c - a) * t.y;
    }
    float d = texelFetch(uLand, i + ivec2(1, 1), 0).r;
    return d + (c - d) * (1.0 - t.x) + (b - d) * (1.0 - t.y);
  }
`
// High up the wind strips the snow off some places and heaps it in others, so rock shows between the drifts.
const LOFTY = [23, 32]
export const LOFTY_GLSL = /* glsl */ `
  uniform sampler2D uDrift;
  float loftyDepth(vec2 p) {
    float broad = texture2D(uDrift, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / 19.0).r, fine = texture2D(uDrift, p.yx / 7.3).r;
    float heap = smoothstep(0.28, 0.72, broad * 0.62 + fine * 0.42);
    return heap * heap * 0.62 - 0.03;
  }
`
export const COVER_GLSL = /* glsl */ `
  ${LOFTY_GLSL}
  float lastingAt(float y) { return ${LASTING_GLSL}; }
  ${YARD_GLSL}
  ${LAND_GLSL}
  float coverAt(vec2 p, float land) {
    float room = yardAt(p).r;
    float broad = texture2D(uDrift, vec2(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) / ${f(BROAD)}).r;
    float fine = texture2D(uDrift, p.yx / ${f(FINE)}).r;
    float depth = room * (0.05 + broad * broad * 0.92 + fine * 0.14);
    // Thrown-up snow along the edge of anything that's been cleared.
    float edge = (room - 0.62) / 0.24;
    depth += exp(-edge * edge) * (0.06 + fine * 0.2) * smoothstep(0.0, 0.2, room);
    float lofty = smoothstep(${f(LOFTY[0])}, ${f(LOFTY[1])}, land);
    if (lofty > 0.0) depth = mix(depth, room * loftyDepth(p), lofty);
    // It thins against the cabin's walls, where the banked drifts take over, and stops at the porch.
    vec2 h = abs(p - vec2(${f(HOUSE.x)}, ${f(HOUSE.z)})) - vec2(${f(HOUSE.halfW)}, ${f(HOUSE.halfD)});
    vec2 s = abs(p - vec2(${f(HOUSE.x + HOUSE.halfW + 1.27)}, ${f(HOUSE.z)})) - vec2(1.27, ${f(PORCH.half)});
    depth *= smoothstep(0.0, 1.7, max(h.x, h.y)) * smoothstep(0.0, 0.7, max(s.x, s.y));
    return depth * smoothstep(0.45, 1.25, land);
  }
`

const smooth = THREE.MathUtils.smoothstep
function read(data, size, channels, u, v, repeat) {
  const x = u * size - 0.5, y = v * size - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
  const wrap = (n) => (repeat ? ((n % size) + size) % size : Math.min(size - 1, Math.max(0, n)))
  const at = (a, b) => data[(wrap(b) * size + wrap(a)) * channels] / 255
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
}

// The shader's `coverAt`, for things that stand on the snow. In full winter unless told otherwise.
export function fullCover(x, z, land) {
  const room = read(map, MAP, 2, x / SPAN + 0.5, z / SPAN + 0.5)
  const broad = read(drift, TILE, 1, (x * 0.8 - z * 0.6) / BROAD, (x * 0.6 + z * 0.8) / BROAD, true)
  const fine = read(drift, TILE, 1, z / FINE, x / FINE, true)
  const edge = (room - 0.62) / 0.24
  const low = room * (0.05 + broad * broad * 0.92 + fine * 0.14) + Math.exp(-edge * edge) * (0.06 + fine * 0.2) * smooth(room, 0, 0.2)
  const heap = smooth(read(drift, TILE, 1, (x * 0.8 - z * 0.6) / 19, (x * 0.6 + z * 0.8) / 19, true) * 0.62 + read(drift, TILE, 1, z / 7.3, x / 7.3, true) * 0.42, 0.28, 0.72), lofty = smooth(land, ...LOFTY)
  const depth = low + (room * (heap * heap * 0.62 - 0.03) - low) * lofty
  const h = Math.max(Math.abs(x - HOUSE.x) - HOUSE.halfW, Math.abs(z - HOUSE.z) - HOUSE.halfD)
  const s = Math.max(Math.abs(x - HOUSE.x - HOUSE.halfW - 1.27) - 1.27, Math.abs(z - HOUSE.z) - PORCH.half)
  return depth * smooth(h, 0, 1.7) * smooth(s, 0, 0.7) * smooth(land, 0.45, 1.25)
}
// The same limit is in SnowGround.jsx: snow slides off anything steeper.
export const STEEP = [0.7, 1.05]
export function coverDepth(x, z, land) {
  const amount = Math.max(env.seasonMix.winter, lastingSnow(land))
  return amount > 0.01 ? Math.max(0, fullCover(x, z, land)) * amount * (1 - smooth(slopeAt(x, z), ...STEEP)) : 0
}
