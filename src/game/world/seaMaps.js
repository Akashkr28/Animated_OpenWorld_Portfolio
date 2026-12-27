import * as THREE from 'three'
import { heightAt, mulberry32, nearWalkway, slopeAt, SPAN } from './heightfield'
import { LIP, RIVER, WATERFALL } from './layout'
import { env } from './environment'
import { LAMPS as ALL } from './lamps'
import { campfire } from './campfire'
import { rockGeometries } from '../zones/Yard'

// One repeating picture of the sea's surface, made at start-up so it costs no download. Red and green
// are its normal map, blue its height, and alpha the lacework that foam breaks up into.
const SIZE = 256
function surface() {
  const rand = mulberry32(808), height = new Float32Array(SIZE * SIZE), TAU = Math.PI * 2
  // Whole numbers of waves across the tile, so its edges always meet.
  const ripples = Array.from({ length: 34 }, () => { const f = 3 + rand() ** 1.6 * 20, a = rand() * TAU; return [Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), rand() * TAU] }).filter(([x, y]) => x || y)
  const rows = ripples.map(([fx, fy, phase]) => ({ amp: 1 / Math.hypot(fx, fy) ** 1.15, x: Float32Array.from({ length: SIZE }, (_, i) => (fx * i * TAU) / SIZE + phase), y: Float32Array.from({ length: SIZE }, (_, i) => (fy * i * TAU) / SIZE) }))
  let most = 0
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    let h = 0
    // Rounded troughs and pinched crests, like small wind waves.
    for (const r of rows) h += r.amp * (1 - Math.abs(Math.sin((r.x[i] + r.y[j]) / 2)) * 2) * 0.5 + r.amp * 0.5 * Math.cos(r.x[i] + r.y[j])
    height[j * SIZE + i] = h
    most = Math.max(most, Math.abs(h))
  }
  // Foam is a net of threads round bubbles of clear water, at two sizes.
  const cells = (count) => {
    const points = Array.from({ length: count * count }, () => [rand(), rand()])
    return (u, v) => {
      const x = u * count, y = v * count, ci = Math.floor(x), cj = Math.floor(y)
      let a = 9, b = 9
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const [px, py] = points[(((cj + dj) % count) + count) % count * count + (((ci + di) % count) + count) % count]
        const d = Math.hypot(ci + di + px - x, cj + dj + py - y)
        if (d < a) { b = a; a = d } else if (d < b) b = d
      }
      return 1 - Math.min(1, (b - a) * 2.6)
    }
  }
  const big = cells(7), small = cells(17), data = new Uint8Array(SIZE * SIZE * 4), at = (i, j) => height[((j + SIZE) % SIZE) * SIZE + ((i + SIZE) % SIZE)] / most
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const o = (j * SIZE + i) * 4, u = i / SIZE, v = j / SIZE, h = at(i, j), warp = h * 0.035
    data[o] = Math.min(255, Math.max(0, 128 + (at(i + 1, j) - at(i - 1, j)) * 640))
    data[o + 1] = Math.min(255, Math.max(0, 128 + (at(i, j + 1) - at(i, j - 1)) * 640))
    data[o + 2] = 128 + h * 127
    data[o + 3] = 255 * Math.min(1, big(u + warp, v - warp) * 0.6 + small(u - warp, v + warp) * 0.4)
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

// Boulders standing in the shallows, in loose groups along the beaches.
export const SEA_ROCKS = (() => {
  const rand = mulberry32(616), rocks = []
  for (let k = 0; k < 5200 && rocks.length < 64; k++) {
    const cx = (rand() - 0.5) * 440, cz = (rand() - 0.5) * 440, land = heightAt(cx, cz)
    if (land > -0.2 || land < -0.8) continue
    for (let m = 2 + Math.floor(rand() * 3); m > 0; m--) {
      const x = cx + (rand() - 0.5) * 4.5, z = cz + (rand() - 0.5) * 4.5, y = heightAt(x, z), scale = 0.45 + rand() ** 2 * 0.95
      // Standing on the bottom, with its head out of the water.
      const middle = -scale * (0.06 + rand() * 0.2)
      if (y > -0.05 || y < middle - scale * 0.42 || slopeAt(x, z) > 0.7 || nearWalkway(x, z).gap < 3 || Math.hypot(x - WATERFALL.x, z - WATERFALL.z) < 30) continue
      if (rocks.some((r) => Math.hypot(r.x - x, r.z - z) < (r.scale + scale) * 0.85)) continue
      rocks.push({ x, z, y: middle, scale, rot: rand() * 6, tint: 0.72 + rand() * 0.25, shape: rocks.length % 3 })
    }
  }
  return rocks
})()

// And in the river: a jumble round the foot of the falls, then scattered down both banks and midstream.
// `level` is the height of the water each one stands in.
export const RIVER_ROCKS = (() => {
  const rand = mulberry32(929), rocks = [], foot = LIP[1]
  const add = (i, side, scale, sink) => {
    const p = RIVER[i], q = RIVER[Math.min(i + 1, RIVER.length - 1)], b = RIVER[i - 1], l = Math.hypot(q.x - b.x, q.z - b.z) || 1, off = side * p.w, t = rand() * 0.9
    const x = p.x + (q.x - p.x) * t - ((q.z - b.z) / l) * off, z = p.z + (q.z - p.z) * t + ((q.x - b.x) / l) * off, level = p.y + (q.y - p.y) * t
    if (nearWalkway(x, z).gap < 1.4 || rocks.some((r) => Math.hypot(r.x - x, r.z - z) < (r.scale + scale) * 0.72)) return
    rocks.push({ x, z, y: level - scale * sink, level, scale, rot: rand() * 6, tint: 0.74 + rand() * 0.24, shape: rocks.length % 3 })
  }
  // The pool: big ones to the sides, clear water in the middle.
  for (const [i, side, scale] of [[0, 1.12, 1.7], [0, -1.15, 1.9], [2, 1.05, 1.35], [3, -1.02, 1.5], [5, 0.92, 1.0], [6, -0.86, 0.85], [8, 1.0, 1.4], [9, -1.05, 1.25], [4, 0.55, 0.6], [7, -0.5, 0.55], [11, 0.78, 0.8], [12, -0.8, 1.0], [13, 1.05, 1.1]]) add(foot + i, side, scale, 0.05 + rand() * 0.12)
  for (let i = foot + 14; i < RIVER.length - 22; i++) {
    for (const hand of [-1, 1]) {
      if (rand() < 0.62) add(i, hand * (0.88 + rand() * 0.2), 0.32 + rand() ** 2 * 0.75, 0.02 + rand() * 0.16)
      if (rand() < 0.3) add(i, hand * (0.95 + rand() * 0.16), 0.22 + rand() * 0.25, 0.05)
    }
    if (rand() < 0.2) add(i, (rand() - 0.5) * 1.2, 0.3 + rand() * 0.45, 0.14 + rand() * 0.2)
  }
  return rocks
})()
const STANDING = [...SEA_ROCKS, ...RIVER_ROCKS]

// Which rock is nearest, everywhere within a few metres of one: where it is from here, and which it is.
const CELLS = 512, ANGLES = 32
function rockMap() {
  const data = new Uint16Array(CELLS * CELLS * 4), best = new Float32Array(CELLS * CELLS).fill(3.2), cell = SPAN / CELLS, half = THREE.DataUtils.toHalfFloat
  STANDING.forEach((r, id) => {
    const ci = Math.floor((r.x + SPAN / 2) / cell), cj = Math.floor((r.z + SPAN / 2) / cell)
    for (let j = cj - 5; j <= cj + 5; j++) for (let i = ci - 5; i <= ci + 5; i++) {
      if (i < 0 || j < 0 || i >= CELLS || j >= CELLS) continue
      const dx = r.x - ((i + 0.5) * cell - SPAN / 2), dz = r.z - ((j + 0.5) * cell - SPAN / 2), d = Math.hypot(dx, dz) - r.scale * 0.9, o = j * CELLS + i
      if (d >= best[o]) continue
      best[o] = d
      data.set([half(dx), half(dz), half(id), half(1)], o * 4)
    }
  })
  const t = new THREE.DataTexture(data, CELLS, CELLS, THREE.RGBAFormat, THREE.HalfFloatType)
  t.needsUpdate = true
  return t
}
// Each rock's real outline where the sea cuts through it, as a distance in every direction, one row a rock.
function rockOutlines() {
  const rows = STANDING.length, data = new Uint16Array(ANGLES * rows), TAU = Math.PI * 2, v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  STANDING.forEach((r, row) => {
    const at = rockGeometries[r.shape].attributes.position, reach = new Float32Array(ANGLES), corner = []
    for (let i = 0; i < at.count; i++) {
      corner[i % 3] = v.fromBufferAttribute(at, i).multiplyScalar(r.scale).applyAxisAngle(up, r.rot).clone().setY(v.y + r.y - 0.08 - (r.level ?? 0))
      if (i % 3 < 2) continue
      for (let k = 0; k < 3; k++) {
        const a = corner[k], b = corner[(k + 1) % 3]
        if (a.y > 0 === b.y > 0) continue
        const m = a.clone().lerp(b, a.y / (a.y - b.y)), n = Math.floor(((Math.atan2(m.z, m.x) / TAU + 1) % 1) * ANGLES)
        reach[n] = Math.max(reach[n], Math.hypot(m.x, m.z))
      }
    }
    for (let n = 0; n < ANGLES; n++) {
      let a = 0, b = 0
      while (a < ANGLES && !reach[(n - a + ANGLES) % ANGLES]) a++
      while (b < ANGLES && !reach[(n + b) % ANGLES]) b++
      const l = reach[(n - a + ANGLES * 2) % ANGLES], q = reach[(n + b) % ANGLES]
      data[row * ANGLES + n] = THREE.DataUtils.toHalfFloat(a + b ? l + ((q - l) * a) / (a + b) : l)
    }
  })
  const t = new THREE.DataTexture(data, ANGLES, rows, THREE.RedFormat, THREE.HalfFloatType)
  t.wrapS = THREE.RepeatWrapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
export const ROCKS_GLSL = /* glsl */ `
  uniform sampler2D uRocks, uOutlines;
  // Metres from the waterline of the nearest boulder. Far away, a large number.
  float fromRock(vec2 p) {
    vec2 g = (p / ${SPAN.toFixed(1)} + 0.5) * ${CELLS.toFixed(1)}, cell = floor(g);
    if (min(cell.x, cell.y) < 0.0 || max(cell.x, cell.y) >= ${CELLS.toFixed(1)}) return 9.0;
    vec4 r = texelFetch(uRocks, ivec2(cell), 0);
    if (r.a < 0.5) return 9.0;
    vec2 away = (g - cell - 0.5) * ${(SPAN / CELLS).toFixed(5)} - r.xy;
    return length(away) - textureLod(uOutlines, vec2(atan(away.y, away.x) / 6.28319, (r.z + 0.5) / ${STANDING.length.toFixed(1)}), 0.0).r;
  }
`

// Lamps close enough to the water to shine in it. The nearest few to the visitor are passed on.
const MOST = 6
const nearWater = ({ x, z }) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => [6, 12].some((r) => heightAt(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r) < 0.05))
const LAMPS = [
  ...ALL.filter((l) => l.deck || nearWater(l) || l.power > 2).map(({ head: [x, y, z], power }) => ({ x, y, z, power })),
  { x: campfire.uCampfire.value.x, y: campfire.uCampfire.value.y + 0.2, z: campfire.uCampfire.value.z, power: 2.2, fire: true },
]
export const seaUniforms = {
  uSeaMap: { value: surface() }, uRocks: { value: rockMap() }, uOutlines: { value: rockOutlines() },
  uLamps: { value: Array.from({ length: MOST }, () => new THREE.Vector4(0, -100, 0, 0)) },
}
let wait = 0
export function updateSeaLamps(at, dt) {
  wait -= dt
  if (wait <= 0) {
    wait = 0.4
    LAMPS.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))
  }
  seaUniforms.uLamps.value.forEach((v, i) => { const l = LAMPS[i]; v.set(l.x, l.y, l.z, l.fire ? campfire.uCampfire.value.w * l.power : env.dark * l.power) })
}
export const LAMPS_GLSL = /* glsl */ `
  uniform vec4 uLamps[${MOST}];
  // Each lamp's image in the water, drawn out toward you and shattered by the ripples, and a faint pool
  // of its light on the surface below. \`glint\` is how much this ripple catches.
  vec3 lampShine(vec3 p, vec3 r, float glint) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${MOST}; i++) {
      vec3 to = uLamps[i].xyz - p;
      float d2 = dot(to, to);
      if (uLamps[i].w < 0.02 || d2 > 5200.0) continue;
      float d = sqrt(d2), ahead = dot(to, r);
      vec3 miss = to - r * ahead;
      // Forgiving up and down, strict from side to side: that's what makes a streak.
      float wide = 0.13 + d * 0.022, tall = 0.5 + d * 0.16, side = length(miss.xz - r.xz * dot(miss.xz, r.xz)), hit = exp(-(side * side) / (wide * wide) - (miss.y * miss.y) / (tall * tall)) * step(0.0, ahead);
      sum += vec3(1.0, 0.56, 0.2) * uLamps[i].w * (hit * (0.12 + glint * 1.5) + 0.028 / (0.35 + d2 * 0.12)) * (1.0 - smoothstep(45.0, 72.0, d));
    }
    return sum;
  }
`
