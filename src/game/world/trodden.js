import { SPAN } from './heightfield'

// Winter on the paths. Snow that people walk on packs down hard and grey, holds their footprints, turns to
// slush in the wheel tracks, and wears through to dirt only along the very middle. The snow sheets and the
// ground beneath both wear this, so wherever one is thin and the other shows, they match.
// Needs `uPaths`, `uSnowMap` and `yardAt` declared before it.
export const TRODDEN_GLSL = /* glsl */ `
  float tHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
  // One boot, toe toward +y: a sole and a heel pressed in, with a low rim of pushed-up snow around them.
  void boot(vec2 q, inout vec2 lean, inout float dent) {
    vec2 a = (q - vec2(0.0, 0.066)) / vec2(0.064, 0.108), b = (q - vec2(0.0, -0.106)) / vec2(0.05, 0.056);
    float da = length(a), db = length(b), waist = clamp(0.5 + (db - da) / 0.9, 0.0, 1.0), d = mix(db, da, waist) - 0.225 * waist * (1.0 - waist) * 2.0; // the arch joins them
    if (d > 1.55) return;
    vec2 away = mix(b / vec2(0.05, 0.056), a / vec2(0.064, 0.108), waist);
    away /= max(length(away), 0.001);
    float floor_ = 1.0 - smoothstep(0.74, 1.06, d);
    float wall = smoothstep(0.66, 0.86, d) * (1.0 - smoothstep(0.96, 1.12, d)), rim = smoothstep(1.02, 1.16, d) * (1.0 - smoothstep(1.25, 1.55, d));
    lean += away * (rim * 0.13 - wall * 0.8) + vec2(0.0, sin(q.y * 205.0) * 0.2 * floor_);
    dent = max(dent, floor_);
  }
  // A left and a right step in each square of a grid, heading one way or the other along the path.
  void strides(vec2 p, float seed, float many, inout vec2 lean, inout float dent) {
    const float grid = 1.2;
    float c = cos(seed * 1.9), s = sin(seed * 1.9);
    mat2 turn = mat2(c, s, -s, c);
    vec2 g = turn * p / grid + seed * 3.7, cell = floor(g);
    if (tHash(cell + seed) > many) return;
    vec2 middle = (cell + 0.5 + (vec2(tHash(cell + 3.1), tHash(cell + 8.7)) - 0.5) * 0.14 - seed * 3.7) * grid * turn;
    vec2 doubled = texture2D(uPaths, middle / ${SPAN.toFixed(1)} + 0.5).ba;
    float angle = length(doubled) > 0.3 ? atan(doubled.y, doubled.x) * 0.5 : tHash(cell + 5.0) * 6.283;
    angle += (tHash(cell + 1.3) > 0.5 ? 3.1416 : 0.0) + (tHash(cell + 2.9) - 0.5) * 0.45;
    vec2 ahead = vec2(cos(angle), sin(angle)), right = vec2(-ahead.y, ahead.x), from = p - middle, q = vec2(dot(from, right), dot(from, ahead)), l = vec2(0.0);
    boot(q - vec2(0.1, 0.31), l, dent);
    boot(q + vec2(0.1, 0.31), l, dent);
    lean += right * l.x + ahead * l.y;
  }
  // Returns how trodden it is here, 0 to 1. Colour, tilt and roughness come back ready to use.
  float trodden(vec2 p, float pixel, out vec3 c, out vec2 lean, out float rough) {
    c = vec3(0.6); lean = vec2(0.0); rough = 0.6;
    vec2 yard = yardAt(p);
    float n1 = texture2D(uSnowMap, p / 3.4).b, n2 = texture2D(uSnowMap, p / 0.95 + 0.3).b, n3 = texture2D(uSnowMap, p.yx / 0.29).b;
    vec4 path = texture2D(uPaths, p / ${SPAN.toFixed(1)} + 0.5);
    float on = smoothstep(-0.2, 0.5, path.x), used = smoothstep(0.06, 0.34, yard.g + (n2 - 0.45) * 0.14);
    // The campfire's ring has melted right through, which is a different thing.
    used *= 1.0 - smoothstep(0.55, 0.8, yard.g) * (1.0 - on);
    if (used < 0.01) return 0.0;
    c = vec3(0.5, 0.545, 0.62) * (0.8 + n1 * 0.28 + n2 * 0.18);
    lean = (texture2D(uSnowMap, p / 0.62).rg - 0.5) * 0.7;

    float near = 1.0 - smoothstep(0.018, 0.05, pixel), dent = 0.0;
    if (near > 0.0) {
      vec2 l = vec2(0.0);
      strides(p, 1.0, 0.72, l, dent);
      strides(p, 2.0, 0.62, l, dent);
      strides(p, 3.0, 0.5, l, dent);
      lean = lean * (1.0 - dent * 0.6) + l * near;
      c *= 1.0 - vec3(0.44, 0.37, 0.25) * dent * near;
    }

    // Wheel tracks: pressed in, with wet grey slush lying along them.
    float across = path.y - 0.68 + (n1 - 0.45) * 0.22, track = exp(-across * across / 0.036) * on;
    vec2 along = length(path.ba) > 0.3 ? vec2(cos(atan(path.a, path.b) * 0.5), sin(atan(path.a, path.b) * 0.5)) : vec2(1.0, 0.0), side = vec2(-along.y, along.x);
    float out_ = sign(texture2D(uPaths, (p + side * 0.35) / ${SPAN.toFixed(1)} + 0.5).g - path.g);
    lean -= side * out_ * across * track * 2.6;
    float slush = smoothstep(0.46, 0.78, track * 0.86 + n2 * 0.42 + n3 * 0.12);
    c = mix(c, vec3(0.2, 0.225, 0.262) * (0.65 + n3 * 0.8), slush * 0.85);
    rough = mix(0.62, 0.2, slush);
    // Dirt, only where every foot falls, fading out through brown slush.
    float worn = (1.0 - smoothstep(0.1, 0.52, path.y + (n1 - 0.45) * 0.34 + (n3 - 0.45) * 0.16)) * on * smoothstep(0.22, 0.5, n1 * 0.55 + n2 * 0.45);
    c = mix(c, vec3(0.3, 0.262, 0.225) * (0.75 + n3 * 0.5), smoothstep(0.05, 0.55, worn) * 0.85);
    c = mix(c, vec3(0.135, 0.1, 0.072) * (0.6 + n3 * 0.9), smoothstep(0.5, 0.95, worn) * 0.85);
    rough = mix(rough, 0.5, worn);
    return used;
  }
`
