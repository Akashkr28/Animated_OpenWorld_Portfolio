import * as THREE from 'three'
import { WALKWAYS } from '../../world/heightfield'

// Every bridge and pier in its own frame: x runs along the deck from its first end, z across it, and
// heights are the island's own. The water's shader uses the same numbers for foam and reflections.
export const POST_OUT = 0.07 // how far outside the deck's edge the posts stand
export const RAIL = 0.86, RAIL_LOW = 0.46, SAG = 0.13

export const frames = WALKWAYS.map((w) => {
  const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, length = Math.hypot(dx, dz), bays = Math.max(2, Math.round(length / 2.55))
  return {
    ...w, length, bays, spacing: length / bays, dir: [dx / length, dz / length],
    matrix: new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(w.a.x, 0, w.a.z),
    top: (x) => w.ya + (w.yb - w.ya) * (x / length) + w.arch * Math.sin((Math.PI * x) / length),
    // A point on the island for a point on the deck.
    at: (x, z) => [w.a.x + (dx * x - dz * z) / length, w.a.z + (dz * x + dx * z) / length],
  }
})
export const frameOf = (id) => frames.find((f) => f.id === id)

const n = (v) => v.toFixed(4)

// For water shaders: foam round each post, and what the surface mirrors of the timber above it.
// Rather than drawing the bridge twice, each bit of water follows its own reflected ray to the deck.
export const decksGLSL = (ids) => /* glsl */ `
  void deck(vec2 a, vec2 d, vec4 size, vec3 rise, vec3 p, vec3 r, float t, inout float foam, inout float mirror) {
    vec2 q = p.xz - a, side = vec2(-d.y, d.x);
    float u = dot(q, d), v = dot(q, side), L = size.x, W = size.y, S = size.z;
    if (abs(v) > 26.0 || u < -26.0 || u > L + 26.0) return;
    // Each post parts the water: a broken collar of froth, and rings spreading from it.
    float at = u - S * clamp(floor(u / S + 0.5), 0.0, size.w), away = length(vec2(at, abs(v) - W - ${n(POST_OUT)}));
    if (away < 1.6) {
      // No two posts froth alike, and each surges as a wave goes by.
      float own = fract(sin(floor(u / S + 0.5) * 12.9898 + sign(v) * 4.1) * 43758.5453), surge = 0.5 + 0.5 * sin(t * (0.8 + own * 0.5) + own * 20.0);
      float grit = noise(p.xz * 6.0 + t * 0.4) * 0.6 + noise(p.xz * 15.0 - t * 0.6) * 0.4;
      foam += (1.0 - smoothstep(0.1, 0.27 + surge * 0.27, away + (grit - 0.5) * 0.34)) * (0.68 + own * 0.32);
      // Only arcs of each ring show, drifting round, and each breaks up as it spreads.
      vec2 round_ = vec2(at, abs(v) - W);
      float torn = noise(round_ * 2.3 + floor(u / S + 0.5) * 7.3 + t * 0.11) * 0.65 + noise(p.xz * 7.0 - t * 0.3) * 0.35;
      float ring = sin((away - t * 0.2) * 15.0 + (torn - 0.5) * 5.0);
      foam += smoothstep(0.5, 1.0, ring) * exp(-away * 2.5) * smoothstep(0.45, 0.72, torn) * (0.35 + own * 0.45);
    }
    // Up to the underside of the deck.
    float bend = rise.x + (rise.y - rise.x) * clamp(u / L, 0.0, 1.0) + rise.z * sin(3.14159 * clamp(u / L, 0.0, 1.0)) - 0.3;
    float k = (bend - p.y) / max(r.y, 0.02), hu = u + dot(r.xz, d) * k, hv = v + dot(r.xz, side) * k;
    mirror = max(mirror, step(0.0, hu) * step(hu, L) * (1.0 - smoothstep(W - 0.05, W + 0.1, abs(hv))));
    // Then to the posts, beams and ropes along each edge.
    for (int i = 0; i < 2; i++) {
      float edge = (i == 0 ? 1.0 : -1.0) * (W + ${n(POST_OUT)}), across = dot(r.xz, side);
      if (abs(across) < 0.002) continue;
      float s = (edge - v) / across;
      if (s < 0.0 || s > 60.0) continue;
      float x = u + dot(r.xz, d) * s, y = p.y + r.y * s, soft = 0.02 + s * 0.012;
      if (x < -0.2 || x > L + 0.2) continue;
      float f = clamp(x / L, 0.0, 1.0), high = rise.x + (rise.y - rise.x) * f + rise.z * sin(3.14159 * f), bay = x / S - floor(x / S + 0.5);
      float post = (1.0 - smoothstep(0.09, 0.09 + soft, abs(bay) * S)) * step(y, high + 1.0);
      float beam = smoothstep(high - 0.48 - soft, high - 0.48, y) * (1.0 - smoothstep(high - 0.03, high - 0.03 + soft, y));
      float hang = high + ${n(RAIL)} - ${n(SAG)} * (1.0 - 4.0 * bay * bay), rope_ = (1.0 - smoothstep(0.02, 0.03 + soft, abs(y - hang))) * 0.6;
      mirror = max(mirror, max(post, max(beam, rope_)));
    }
  }
  void decks(vec3 p, vec3 r, float t, inout float foam, inout float mirror) {
    ${frames.filter((f) => ids.includes(f.id)).map((f) => `deck(vec2(${n(f.a.x)}, ${n(f.a.z)}), vec2(${f.dir.map(n)}), vec4(${n(f.length)}, ${n(f.width)}, ${n(f.spacing)}, ${n(f.bays)}), vec3(${n(f.ya)}, ${n(f.yb)}, ${n(f.arch)}), p, r, t, foam, mirror);`).join('\n    ')}
  }
`
