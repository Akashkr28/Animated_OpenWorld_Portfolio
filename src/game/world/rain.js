import * as THREE from 'three'
import { distToEdge, distToPath, heightAt, slopeAt, smoothstep } from './heightfield'
import { CAMP, FLOORS, HOUSE, PORCH } from './layout'

// What rain does when it lands. How hard it's falling (`env.rain`) sets everything: rings, splashes, drips, how
// wet the island gets and how loud it is. Puddles have a level of their own, because they fill and dry slowly.
export const rainUniforms = {
  uPool: { value: 0 }, // how full the puddles are, 0 to 1
  uHim: { value: new THREE.Vector4(0, -99, 0, 0) }, // where the robot hovers, and how hard his jets push
  uMirrorAt: { value: new THREE.Vector3() }, // where the picture of the surroundings was taken from
}

// Rings spreading on water, as a lean of its surface and nothing else, so they only show in what it mirrors.
// Every square of three grids holds one drop at a time. Where in the square it falls, how big its ring grows, how
// long that takes and whether it falls at all are drawn afresh each time, so nothing ever repeats. `many` is 0 to 1.
export const RIPPLES_GLSL = /* glsl */ `
  vec3 dripHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  vec2 dripRings(vec2 p, float many, float pixel, float t, int grids) {
    vec2 sum = vec2(0.0);
    if (many < 0.01 || pixel > 0.09) return sum;
    for (int k = 0; k < grids; k++) {
      float f = float(k), size = 0.3 + f * 0.047, c = cos(f * 1.1), s = sin(f * 1.1);
      vec2 q = mat2(c, s, -s, c) * p / size + f * 17.3, low = floor(q - 0.5);
      for (int n = 0; n < 4; n++) {
        vec2 id = low + vec2(float(n & 1), float(n >> 1));
        vec3 h = dripHash(vec3(id, f + 3.0));
        float period = 1.0 + h.x * 0.45, clock = t / period + h.y * 31.0;
        vec3 j = dripHash(vec3(id + 7.7, mod(floor(clock), 997.0) + f * 71.0));
        if (j.z > many) continue;
        float age = fract(clock) * period / (0.6 + 0.4 * h.z);
        if (age >= 1.0) continue;
        vec2 d = (q - id - j.xy) * size;
        float l = length(d), grows = 0.068 + 0.062 * fract(j.x * 41.7 + j.y * 13.1), left = 1.0 - age;
        // Two crests a few centimetres apart, opening out quickly and then slowing.
        float off = l - grows * (1.0 - left * left), wide = 0.017 + age * 0.012 + pixel * 0.9;
        sum += mat2(c, -s, s, c) * d / max(l, 0.004) * sin(off * 2.7 / wide) * exp(-off * off / (wide * wide)) * left * smoothstep(0.0, 0.07, age);
      }
    }
    return sum;
  }
  // The robot's jets press rings outward over any water under him.
  uniform vec4 uHim;
  vec2 jetRings(vec2 p, float t) {
    vec2 d = p - uHim.xz;
    float l = length(d);
    if (l > 1.9 || uHim.w < 0.02) return vec2(0.0);
    float turn = atan(d.y, d.x), rough_ = sin(turn * 5.0 + t * 1.7) * 0.03 + sin(turn * 9.0 - t * 2.3) * 0.015;
    return d / max(l, 0.02) * sin((l + rough_) * 42.0 - t * 15.0) * exp(-l * 1.9) * smoothstep(0.03, 0.2, l) * smoothstep(1.9, 1.3, l) * min(uHim.w, 1.5) * 0.75;
  }`

// ---- The same puddles the ground's shader draws, for anything that needs to know from code. ----
// These sums must match `gHash`, `gNoise` and the puddles in ground.js.
const fract = (v) => v - Math.floor(v)
function hash(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.113)
  const d = a * (b + 33.33) + b * (a + 33.33)
  a += d; b += d
  return fract((a + b) * a * 7.31)
}
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, y - j)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
}
// Must match BRIM in ground.js: how high a dip has to be, from 0 to 1, before water stands in it.
export const BRIM = [0.79, 0.645]
const underPorch = (x, z) => x > HOUSE.x + HOUSE.halfW - 0.1 && x < HOUSE.x + HOUSE.halfW + PORCH.reach + 0.25 && Math.abs(z - HOUSE.z) < 2.02
export const dryUnder = (x, z) => underPorch(x, z) || (Math.abs(x - HOUSE.x) < HOUSE.halfW + 0.6 && Math.abs(z - HOUSE.z) < HOUSE.halfD + 0.68)

// What a drop meets on the ground at a spot, as how big a splash it makes, or 0 for none.
export function splashOn(x, z, full) {
  if (dryUnder(x, z)) return 0
  for (const f of FLOORS) if (Math.hypot(x - f.x, z - f.z) < f.radius - 0.3) return 0.9
  if (Math.hypot(x - CAMP.x, z - CAMP.z) < 2.2) return 0.5
  const out = distToEdge(x, z)
  if (out < 0.1) {
    const track = Math.exp(-(((distToPath(x, z) - 0.66) / 0.17) ** 2)), dip = noise(x * 0.21 + 91, z * 0.21 + 91) * 0.55 + noise(x * 0.77 + 13, z * 0.77 + 13) * 0.45 + 0.05 + track * 0.09
    if (dip > BRIM[0] + (BRIM[1] - BRIM[0]) * full + 0.02 && slopeAt(x, z) < 0.18) return 1.15
    return 0.48
  }
  return heightAt(x, z) < 0.7 ? 0.35 : heightAt(x, z) > 16 || slopeAt(x, z) > 0.75 ? 0.7 : 0.16 // sand, bare rock, grass
}
