import { heightAt } from './heightfield'
import { env } from './environment'
import { world } from './uniforms'

// The sea's waves, from a long swell down to chop, as [heading, steepness, length in metres]. Their
// headings are fixed: tied to the wind, the whole sea would slide sideways whenever the wind turned.
// The water's shader and anything that floats both use these, so a boat sits on the wave you can see.
const WAVES = [[0.55, 0.1, 33], [-0.2, 0.115, 18.5], [1.3, 0.1, 10.7], [0.15, 0.09, 6.3], [2.2, 0.065, 3.9], [-1.1, 0.06, 2.6]]
  .map(([a, steep, long]) => { const k = (Math.PI * 2) / long; return { x: Math.cos(a), z: Math.sin(a), k, amp: steep / k, steep, speed: Math.sqrt(9.8 * k), long } })
const n = (v) => v.toFixed(4)
const each = (line) => WAVES.map(line).join('\n    ')

// Even a storm's highest crest passes just under the pier's deck.
export const seaRoughness = () => 0.45 + env.wind * 0.68

// Waves flatten out in the shallows, where the wash takes over.
const CALM = [0.15, 3.4]
// How far the sea has run up or drawn back at some spot on the shore, in metres of height. It rushes
// in and slides out more slowly, and neighbouring stretches of beach are out of step.
const step = (x, z) => Math.sin(x * 0.071 + z * 0.043) * 1.9 + Math.sin(z * 0.097 - x * 0.031) * 1.4
function wash(x, z, t) {
  const p = step(x, z), a = t * 0.72 + p
  return 0.03 + (Math.sin(a) + 0.32 * Math.sin(2 * a + 0.7)) * 0.1 + Math.sin(t * 0.31 + p * 1.7) * 0.04
}
export const WASH_GLSL = /* glsl */ `
  float washAt(vec2 p, float t) {
    float s = sin(p.x * 0.071 + p.y * 0.043) * 1.9 + sin(p.y * 0.097 - p.x * 0.031) * 1.4, a = t * 0.72 + s;
    return 0.03 + (sin(a) + 0.32 * sin(2.0 * a + 0.7)) * 0.1 + sin(t * 0.31 + s * 1.7) * 0.04;
  }
  float calm(float depth) { return smoothstep(${n(CALM[0])}, ${n(CALM[1])}, depth); }
`
// For the vertex shader: moves each point in a circle, which makes sharp crests and wide troughs.
export const WAVES_VERTEX = /* glsl */ `
  vec3 waves(vec2 p, float amp, float t, float cell) {
    vec3 o = vec3(0.0);
    float f, a;
    ${each((w) => `f = ${n(w.k)} * dot(vec2(${n(w.x)}, ${n(w.z)}), p) - ${n(w.speed)} * t; a = ${n(w.amp)} * amp * (1.0 - smoothstep(${n(w.long * 0.16)}, ${n(w.long * 0.32)}, cell)); o += vec3(${n(w.x)} * a * cos(f), a * sin(f), ${n(w.z)} * a * cos(f));`)}
    return o;
  }
`
// For the fragment shader: the slope at a point, and in z how hard the surface is folding over on
// itself, which is what breaks into foam. Waves too fine for a pixel are left out.
export const WAVES_FRAGMENT = /* glsl */ `
  vec3 waveSlope(vec2 p, float amp, float t, float pixel) {
    vec3 s = vec3(0.0);
    float f, a;
    ${each((w) => `f = ${n(w.k)} * dot(vec2(${n(w.x)}, ${n(w.z)}), p) - ${n(w.speed)} * t; a = ${n(w.steep)} * amp * (1.0 - smoothstep(${n(w.long * 0.12)}, ${n(w.long * 0.4)}, pixel)); s += vec3(vec2(${n(w.x)}, ${n(w.z)}) * a * cos(f), a * sin(f));`)}
    return s;
  }
`

export function waveHeight(x, z) {
  const t = world.uTime.value, depth = Math.min(4, -heightAt(x, z)), c = Math.min(1, Math.max(0, (depth - CALM[0]) / (CALM[1] - CALM[0]))), open = c * c * (3 - 2 * c)
  const amp = seaRoughness() * (0.03 + 0.97 * open)
  return WAVES.reduce((y, w) => y + w.amp * amp * Math.sin(w.k * (w.x * x + w.z * z) - w.speed * t), 0) + wash(x, z, t) * (1 - open)
}
