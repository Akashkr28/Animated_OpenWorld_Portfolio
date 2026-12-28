import * as THREE from 'three'
import { heightAt, smoothstep, SPAN, TRAIL_LAMPS } from './heightfield'
import { fromMill, homes, landmark, MILL, PATHS, PLAZA_LAMPS, SOCIAL, socialLamps, TOWER, ZONES } from './layout'
import { env } from './environment'
import { world } from './uniforms'

// Every lantern on the island, and the light they throw. A map of the island remembers which lamp
// lights each spot most, so any material can work out its warm pool from one lookup, however many lamps
// there are. Only the few nearest the visitor also get a real light (see LampLights in Lighting.jsx).
export const POST = { tall: 2.9, arm: 0.47, hook: 2.7, size: 1.35 } // the lantern hangs from an arm on a post
export const HANG = 0.46 // from a lantern's middle up to the ring it hangs by, before scaling
const DROP = HANG * POST.size + 0.05

const nearestOnPath = (x, z) => PATHS.reduce((best, p) => p.points.reduce((b, q) => { const d = Math.hypot(q.x - x, q.z - z); return d < b.d ? { d, x: q.x, z: q.z } : b }, best), { d: 1e9 })
function post(x, z, to, { floor = heightAt(x, z), foot = floor - 0.6, deck = false } = {}) {
  const l = Math.hypot(to.x - x, to.z - z) || 1, dir = [(to.x - x) / l, (to.z - z) / l]
  return { x, z, floor, foot, deck, dir, power: 1, size: POST.size, head: [x + dir[0] * POST.arm, floor + POST.hook - DROP, z + dir[1] * POST.arm] }
}
// Arms reach over the path or deck they light, or toward the middle of the space they stand round.
export const LAMP_POSTS = [
  ...TRAIL_LAMPS.map(({ x, z, foot, floor, deck, over }) => post(x, z, over ?? nearestOnPath(x, z), { floor, foot, deck })),
  ...PLAZA_LAMPS.map(([x, z]) => post(x, z, ZONES.spawn)),
  ...socialLamps.map(([x, z]) => post(x, z, SOCIAL)),
]
const isle = landmark('isle')
export const ISLE_LAMP = { x: isle.x, z: isle.z, dir: [1, 0], power: 2.6, size: 2, head: [isle.x, heightAt(isle.x, isle.z) + 3.86, isle.z] }
// Beside the lighthouse door, on a bracket. Heights and distances are from the middle of its base.
export const DOOR_LAMP = { x: TOWER.x, z: TOWER.z, dir: [0, 1], power: 0.8, size: 1.25, real: 0.45, local: [1.12, 2.3, 3.3] } // `real` dims its real light, being so near a wall
DOOR_LAMP.head = [TOWER.x + DOOR_LAMP.local[0], heightAt(TOWER.x, TOWER.z) + DOOR_LAMP.local[1], TOWER.z + DOOR_LAMP.local[2]]
// Under the windmill's balcony, beside its door. Measured in the mill's own frame.
export const MILL_LAMP = { x: MILL.x, z: MILL.z, dir: [Math.sin(MILL.turn), Math.cos(MILL.turn)], power: 0.8, size: 1.15, real: 0.45, local: [-1.02, 2.24, 3.06] }
{ const [x, z] = fromMill(MILL_LAMP.local[0], MILL_LAMP.local[2]); MILL_LAMP.head = [x, heightAt(MILL.x, MILL.z) + MILL_LAMP.local[1], z] }
// One beside each door in the village.
export const HOME_LAMPS = homes.map((h) => { const [lx, ly, lz] = h.plan.lamp, [x, z] = h.at(lx, lz); return { x, z, dir: [Math.sin(h.turn), Math.cos(h.turn)], power: 0.85, size: 1.05, real: 0.5, own: true, head: [x, heightAt(h.x, h.z) + ly, z] } })
// Headlights of whatever is parked at one, or an open counter: only the light it throws. `bare` means there's no lantern there to drip.
const BEAMS = homes.flatMap((h) => (h.plan.beams ?? []).map(([lx, ly, lz, power = 0.62]) => { const [x, z] = h.at(lx, lz); return { x, z, dir: [0, 1], power, size: 1, real: 0.4, own: true, bare: true, head: [x, heightAt(h.x, h.z) + ly, z] } }))
// The posts come first: zones/lamps/LampPosts.jsx pairs them up by number.
export const LAMPS = [...LAMP_POSTS, ISLE_LAMP, DOOR_LAMP, MILL_LAMP, ...HOME_LAMPS, ...BEAMS]

const REACH = 8.2, CELLS = 512
function nearestLamp() {
  const data = new Uint16Array(CELLS * CELLS * 4), best = new Float32Array(CELLS * CELLS), cell = SPAN / CELLS, half = THREE.DataUtils.toHalfFloat
  for (const { head: [x, y, z], power } of LAMPS) {
    const far = REACH * Math.sqrt(power), n = Math.ceil(far / cell) + 1, ci = Math.floor((x + SPAN / 2) / cell), cj = Math.floor((z + SPAN / 2) / cell)
    for (let j = Math.max(0, cj - n); j <= Math.min(CELLS - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(CELLS - 1, ci + n); i++) {
      const dx = x - ((i + 0.5) * cell - SPAN / 2), dz = z - ((j + 0.5) * cell - SPAN / 2)
      // Whichever lamp lights the ground here most, by the same sum as the shader below. Going by distance
      // alone, pools on a hillside met in a hard line.
      const gx = x - dx, gz = z - dz, dy = y - heightAt(gx, gz), away = Math.hypot(dx, dy, dz), o = j * CELLS + i
      const nx = (heightAt(gx - 1, gz) - heightAt(gx + 1, gz)) / 2, nz = (heightAt(gx, gz - 1) - heightAt(gx, gz + 1)) / 2
      const facing = Math.max(0, (nx * dx + dy + nz * dz) / (Math.hypot(nx, 1, nz) * away)), roofed = 1 - 0.84 * smoothstep(0.25, 0.8, -dy / away)
      const light = (power * roofed * (0.12 + 0.88 * facing) * (1 - smoothstep(far * 0.55, far, away))) / (1.35 + away * away * 0.62) + 1e-4 / away
      if (light <= best[o]) continue
      best[o] = light
      data.set([half(dx), half(y), half(dz), half(power)], o * 4)
    }
  }
  const t = new THREE.DataTexture(data, CELLS, CELLS, THREE.RGBAFormat, THREE.HalfFloatType)
  t.needsUpdate = true
  return t
}
export const lampUniforms = { uPosts: { value: nearestLamp() }, uPostLight: { value: new THREE.Vector2() }, uGrove: { value: new THREE.Vector4(0, -99, 0, 0) }, uGroveTint: { value: new THREE.Color() } } // brightness, time. Then the grove's crystal: where it is and how bright, and its colour
// The grove's crystal and the temple's altar are 70 m apart and share `uGrove`. Each sets it only this near, fading out in between.
export const GLOW_REACH = [27, 34]
export const flicker = (x, z, t) => 0.95 + Math.sin(t * 8.3 + x * 3.1) * 0.025 + Math.sin(t * 13.1 + z * 2.3) * 0.025
export function updateLamps() { lampUniforms.uPostLight.value.set(env.dark, world.uTime.value) }

export const POSTS_GLSL = /* glsl */ `
  uniform highp sampler2D uPosts;
  uniform vec2 uPostLight;
  // The lamp that lights this spot most, and the way to it. For water, which mirrors its flame.
  bool nearestPost(vec3 at, out vec4 lamp, out vec3 to) {
    lamp = vec4(0.0); to = vec3(0.0);
    vec2 g = (at.xz / ${SPAN.toFixed(1)} + 0.5) * ${CELLS.toFixed(1)}, cell = floor(g);
    if (uPostLight.x < 0.02 || min(cell.x, cell.y) < 0.0 || max(cell.x, cell.y) >= ${CELLS.toFixed(1)}) return false;
    lamp = texelFetch(uPosts, ivec2(cell), 0);
    vec2 middle = (cell + 0.5 - g) * ${(SPAN / CELLS).toFixed(5)};
    to = vec3(lamp.x + middle.x, lamp.y - at.y, lamp.z + middle.y);
    return lamp.w >= 0.1;
  }
  vec3 postLight(vec3 at, vec3 n) {
    if (uPostLight.x < 0.02) return vec3(0.0);
    vec2 g = (at.xz / ${SPAN.toFixed(1)} + 0.5) * ${CELLS.toFixed(1)}, cell = floor(g);
    if (min(cell.x, cell.y) < 0.0 || max(cell.x, cell.y) >= ${CELLS.toFixed(1)}) return vec3(0.0);
    vec4 lamp = texelFetch(uPosts, ivec2(cell), 0);
    if (lamp.w < 0.1) return vec3(0.0);
    vec2 middle = (cell + 0.5 - g) * ${(SPAN / CELLS).toFixed(5)};
    vec3 to = vec3(lamp.x + middle.x, lamp.y - at.y, lamp.z + middle.y);
    float d2 = dot(to, to), d = sqrt(d2), far = ${REACH.toFixed(1)} * sqrt(lamp.w);
    if (d > far) return vec3(0.0);
    vec3 dir = to / max(d, 0.05);
    vec2 stand = at.xz + to.xz; // where the lamp is
    float own = 0.95 + sin(uPostLight.y * 8.3 + stand.x * 3.1) * 0.025 + sin(uPostLight.y * 13.1 + stand.y * 2.3) * 0.025;
    // Its roof keeps light from going up and its base throws a soft shade straight down. The bars
    // between the panes leave faint spokes, blurring as they spread.
    float shade = mix(1.0, 0.16, smoothstep(0.25, 0.8, -dir.y)) * mix(1.0, 0.62, smoothstep(0.9, 0.985, dir.y));
    shade *= 1.0 - 0.3 * pow(0.5 + 0.5 * cos(6.0 * atan(to.z, to.x)), 9.0) * smoothstep(0.3, 1.2, length(to.xz)) * (1.0 - smoothstep(2.5, 6.0, d));
    float power = uPostLight.x * own * lamp.w * 5.0 * shade * (0.12 + 0.88 * max(dot(n, dir), 0.0)) / (1.35 + d2 * 0.62) * (1.0 - smoothstep(far * 0.55, far, d));
    return vec3(1.0, 0.45, 0.11) * power;
  }
  uniform vec4 uGrove;
  uniform vec3 uGroveTint;
  vec3 groveLight(vec3 at, vec3 n) {
    vec3 to = uGrove.xyz - at;
    float d2 = dot(to, to);
    if (d2 > 110.0) return vec3(0.0);
    float d = sqrt(d2);
    return uGroveTint * uGrove.w * (0.2 + 0.8 * max(dot(n, to / d), 0.0)) * 1.7 / (0.9 + d2 * 0.34) * (1.0 - smoothstep(5.5, 10.4, d));
  }
  // Near a lamp your eye settles on its warmth, and moonlight stops looking blue. Without this the two
  // mix to a pale pink on snow.
  vec3 besideLamp(vec3 moonlit, vec3 light) { return moonlit * mix(vec3(1.0), vec3(0.9, 0.7, 0.4), light.r / (light.r + 0.22)); }
`
