import * as THREE from 'three'
import { isTouchDevice } from '../../lib/device'
import { SPAN } from './heightfield'
import { CAMP, FLOORS, GROVE, PATHS, RUINS } from './layout'
import { BRIM, rainUniforms, RIPPLES_GLSL } from './rain'
import { groundMaps } from './textures'
import { world } from './uniforms'

// The ground in every season but winter: lawn, clover, bare soil, dirt paths, paved floors and the
// beach. Nothing is painted. Each patch of ground works out what it's made of from where it is, and the
// layers meet by height, so grass stands over the edge of a path and pebbles sit up out of the sand.

// How far each spot is inside the edge of the nearest path, and from its middle line, in metres. Then which
// way that path runs, as the cosine and sine of twice its angle, so both directions along it read alike.
const MAP = 1024, IN = 3.5, RANGE = 6, MIDDLE = 4
const pathMap = (() => {
  const edge = new Float32Array(MAP * MAP).fill(-IN), middle = new Float32Array(MAP * MAP).fill(MIDDLE), way = new Float32Array(MAP * MAP * 2), px = MAP / SPAN, at = (v) => (v + SPAN / 2) * px - 0.5
  for (const { points, width } of PATHS) for (let k = 1; k < points.length; k++) {
    const ax = at(points[k - 1].x), az = at(points[k - 1].z), bx = at(points[k].x), bz = at(points[k].z), dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, reach = (width + IN) * px
    for (let j = Math.max(0, Math.floor(Math.min(az, bz) - reach)); j <= Math.min(MAP - 1, Math.max(az, bz) + reach); j++) for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - reach)); i <= Math.min(MAP - 1, Math.max(ax, bx) + reach); i++) {
      const t = Math.min(1, Math.max(0, ((i - ax) * dx + (j - az) * dz) / l)), d = Math.hypot(ax + dx * t - i, az + dz * t - j) / px, o = j * MAP + i
      if (width - d > edge[o]) edge[o] = width - d
      if (d < middle[o]) { middle[o] = d; way[o * 2] = (dx * dx - dz * dz) / l; way[o * 2 + 1] = (2 * dx * dz) / l }
    }
  }
  const data = new Uint16Array(MAP * MAP * 4), half = THREE.DataUtils.toHalfFloat
  for (let o = 0; o < MAP * MAP; o++) [edge[o], middle[o], way[o * 2], way[o * 2 + 1]].forEach((v, k) => { data[o * 4 + k] = half(v) })
  const t = new THREE.DataTexture(data, MAP, MAP, THREE.RGBAFormat, THREE.HalfFloatType)
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
})()
export const groundUniforms = { uSummer: world.uSummer, uTop: world.uTop, uHorizon: world.uHorizon, uPaths: { value: pathMap }, ...groundMaps, ...rainUniforms }

const f = (v) => v.toFixed(3)
const LAYERS = { grass: [0, 1.7], clover: [1, 1.25], soil: [2, 2.3], path: [3, 2.2], sand: [4, 3.1], shell: [5, 1.9] }

export const GROUND_GLSL = /* glsl */ `
  uniform highp sampler2DArray uGroundColor, uGroundDetail;
  uniform sampler2D uPaths;
  uniform float uSummer;
  float puddled = 0.0, deep_ = 0.0, film = 0.0; // standing water, and the thin sheen on anything hard that's wet
  float gHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
  float gNoise(vec2 p) {
    vec2 i = floor(p), t = fract(p);
    t = t * t * (3.0 - 2.0 * t);
    return mix(mix(gHash(i), gHash(i + vec2(1, 0)), t.x), mix(gHash(i + vec2(0, 1)), gHash(i + vec2(1, 1)), t.x), t.y);
  }
  // One layer of ground. The same picture is laid twice, shifted by an amount that drifts from place to
  // place, so no repeat can be picked out. \`c\` is colour, \`d\` the lean of the surface and its height.
  void lay(float layer, vec2 p, out vec3 c, out vec3 d) {
    vec2 dx = dFdx(p), dy = dFdy(p);
    ${isTouchDevice() ? `c = textureGrad(uGroundColor, vec3(p, layer), dx, dy).rgb / 0.4;
    d = textureGrad(uGroundDetail, vec3(p, layer), dx, dy).rgb;` : `float k = gNoise(p * 0.43 + layer * 7.0) * 7.0, i = floor(k), t = k - i;
    vec2 a = sin(vec2(3.0, 7.0) * i) * 0.5, b = sin(vec2(3.0, 7.0) * (i + 1.0)) * 0.5;
    vec3 da = textureGrad(uGroundDetail, vec3(p + a, layer), dx, dy).rgb, db = textureGrad(uGroundDetail, vec3(p + b, layer), dx, dy).rgb;
    t = smoothstep(0.25, 0.75, t - 0.35 * (da.b - db.b));
    c = mix(textureGrad(uGroundColor, vec3(p + a, layer), dx, dy).rgb, textureGrad(uGroundColor, vec3(p + b, layer), dx, dy).rgb, t) / 0.4;
    d = mix(da, db, t);`}
  }

  uniform float uPool;
  ${RIPPLES_GLSL}

  // Paving. For the slab under \`q\`: how far in from its edge, the way to that edge, and its middle.
  struct Slab { float edge; vec2 way, middle; float id; };
  Slab ringSlab(vec2 q, float wide) { // fitted round a centre, each ring turned its own way
    Slab s;
    float r = length(q), ring = floor(r / wide), many = ring < 0.5 ? 5.0 : floor(6.283 * (ring + 0.5) * wide / 1.45 + 0.5), turn = gHash(vec2(ring, 3.0));
    float a = (atan(q.y, q.x) / 6.28319 + 1.0) * many + turn * 7.0, cell = floor(a), along = a - cell;
    float side = min(along, 1.0 - along) / many * 6.283 * r, up = r - ring * wide, down = wide - up;
    vec2 out_ = q / max(r, 0.01), round_ = vec2(-out_.y, out_.x);
    s.edge = min(side, min(ring < 0.5 ? 9.0 : up, down));
    s.way = s.edge == side ? round_ * (along < 0.5 ? -1.0 : 1.0) : out_ * (up < down ? -1.0 : 1.0);
    float middle = (cell + 0.5 - turn * 7.0) / many * 6.28319;
    s.middle = vec2(cos(middle), sin(middle)) * (ring + 0.5) * wide;
    s.id = gHash(vec2(mod(cell, many) + 1.0, ring * 13.0 + 5.0));
    return s;
  }
  Slab courseSlab(vec2 q) { // long rows of slabs, every one a different length
    Slab s;
    const float high = 1.05, wide = 1.75;
    q = mat2(0.966, 0.259, -0.259, 0.966) * q;
    float row = floor(q.y / high), x = q.x / wide + gHash(vec2(row, 9.0)) * 5.0, cell = floor(x);
    float a = cell + gHash(vec2(cell, row)) * 0.62, b = cell + 1.0 + gHash(vec2(cell + 1.0, row)) * 0.62;
    if (x < a) { b = a; cell -= 1.0; a = cell + gHash(vec2(cell, row)) * 0.62; }
    float left = (x - a) * wide, right = (b - x) * wide, up = q.y - row * high, down = high - up, side = min(left, right), end = min(up, down);
    s.edge = min(side, end);
    s.way = side < end ? vec2(left < right ? -1.0 : 1.0, 0.0) : vec2(0.0, up < down ? -1.0 : 1.0);
    s.middle = q + vec2((right - left) * 0.5, (down - up) * 0.5);
    s.way = s.way * mat2(0.966, 0.259, -0.259, 0.966);
    s.middle = s.middle * mat2(0.966, 0.259, -0.259, 0.966);
    s.id = gHash(vec2(cell * 3.0 + 1.0, row * 7.0 + 2.0));
    return s;
  }
  Slab flagSlab(vec2 q) { // broken flagstones, no two alike
    Slab s;
    vec2 p = q / 1.5, cell = floor(p), t = fract(p), near = vec2(0.0), to = vec2(0.0);
    float best = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), o = g + vec2(gHash(cell + g + 0.5), gHash(cell + g + 41.5)) * 0.72 + 0.14 - t;
      float d = dot(o, o);
      if (d < best) { best = d; near = g; to = o; }
    }
    s.edge = 9.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = near + vec2(i, j), o = g + vec2(gHash(cell + g + 0.5), gHash(cell + g + 41.5)) * 0.72 + 0.14 - t, d = o - to;
      if (dot(d, d) < 0.0001) continue;
      vec2 way = normalize(d);
      float e = dot((to + o) * 0.5, way) * 1.5;
      if (e < s.edge) { s.edge = e; s.way = way; }
    }
    s.middle = q + to * 1.5;
    s.id = gHash(cell + near + 7.7);
    return s;
  }

  float dry_(float y) { return smoothstep(0.75, 0.95, y); }

  float stonyAt(vec3 at, vec3 n, float road) {
    if (at.y < 2.5) return 0.0;
    float steep = sqrt(max(1.0 - n.y * n.y, 0.0)) / max(n.y, 0.05), n1 = gNoise(at.xz * 0.31 + 20.0), n2 = gNoise(at.xz * 0.93 + 50.0), n3 = gNoise(at.xz * 3.1);
    return max(smoothstep(0.7, 0.86, steep + (n2 - 0.5) * 0.3 + (n3 - 0.5) * 0.12), smoothstep(14.5, 17.0, at.y + (n1 - 0.5) * 7.0 + (n2 - 0.5) * 3.0 + (n3 - 0.5) * 1.4)) * (1.0 - smoothstep(mix(-0.7, 0.0, smoothstep(13.0, 18.0, at.y)), mix(0.2, 0.5, smoothstep(13.0, 18.0, at.y)), road + (n2 - 0.5) * 0.75 + (n3 - 0.5) * 0.45));
  }

  // What the ground is here. \`n\` is the smooth slope, \`lean\` comes back as the surface's own tilt.
  vec3 freshGround(vec3 at, vec3 n, out vec3 lean, out float rough) {
    float n0 = gNoise(at.xz * 0.085), n1 = gNoise(at.xz * 0.31 + 20.0), n2 = gNoise(at.xz * 0.93 + 50.0), n3 = gNoise(at.xz * 3.1), broad = n0 * 0.6 + n1 * 0.4;
    float steep = sqrt(max(1.0 - n.y * n.y, 0.0)) / max(n.y, 0.05);
    vec2 path = texture2D(uPaths, at.xz / ${f(SPAN)} + 0.5).rg;
    float ragged = (n2 - 0.5) * 0.75 + (n3 - 0.5) * 0.45;

    // How much of each belongs here, before they fight it out by height.
    float road = smoothstep(-0.4, 0.4, path.x + ragged);
    vec2 camp = at.xz - vec2(${f(CAMP.x)}, ${f(CAMP.z)});
    road = max(road, 1.0 - smoothstep(1.9, 2.9, length(camp) + ragged));
    // Hollows inland never dip below 0.7 m, so sand stops short of that and only the coast has any.
    float beach = 1.0 - smoothstep(0.4, 0.68, at.y + ((n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.24 + (n3 - 0.5) * 0.14) * (1.0 - smoothstep(0.52, 0.69, at.y)));
    // Bare earth shows in worn patches, on banks, and along the verge of every path.
    float bare = smoothstep(0.7, 0.88, broad + (n2 - 0.5) * 0.34 + (n3 - 0.5) * 0.16 + steep * 0.3) * 0.8 + smoothstep(-1.2, 0.0, path.x + ragged * 1.5) * 0.5;
    // Trodden soil round each standing stone. They're evenly spaced, so turning to the nearest one finds it.
    vec2 grove = at.xz - vec2(${f(GROVE.x)}, ${f(GROVE.z)});
    float ringed = length(grove);
    if (ringed < ${f(GROVE.ring + 3)}) {
      float step_ = ${f((Math.PI * 2) / GROVE.count)}, turn_ = atan(grove.y, grove.x);
      turn_ -= floor(turn_ / step_ + 0.5) * step_;
      float gap_ = length(vec2(cos(turn_), sin(turn_)) * ringed - vec2(${f(GROVE.ring)}, 0.0));
      bare = max(bare, (1.0 - smoothstep(0.55, 1.25, gap_ + ragged * 0.75)) * 1.15);
      bare = max(bare, (1.0 - smoothstep(0.2, 1.5, ringed + ragged * 1.6)) * 0.55);
    }
    // Trodden earth on the temple's bank, with grass creeping back over it.
    vec2 temple = abs(at.xz - vec2(${f(RUINS.x)}, ${f(RUINS.z + (RUINS.z0 + RUINS.z1) / 2)})) - vec2(${f(RUINS.x1)}, ${f((RUINS.z1 - RUINS.z0) / 2)});
    bare = max(bare, (1.0 - smoothstep(-0.1, 1.5, max(temple.x, temple.y) + ragged)) * (0.45 + n2 * 0.55));
    float leafy = smoothstep(0.5, 0.64, gNoise(at.xz * 0.12 + 71.0) * 0.65 + n1 * 0.35);
    // Between the wheel tracks nobody treads, and grass creeps back.
    float crown = (1.0 - smoothstep(0.1, 0.36, path.y + (n3 - 0.5) * 0.3)) * smoothstep(0.42, 0.62, n1 * 0.5 + n2 * 0.5) * 0.8;
    road *= 1.0 - crown * (1.0 - smoothstep(13.0, 18.0, at.y)); // but not up on the bare mountain
    float tide = 1.0 - smoothstep(0.02, 0.13, abs(at.y - 0.27 + (n0 - 0.5) * 0.14 + (n2 - 0.5) * 0.1));
    float shells = beach * max(tide * smoothstep(0.26, 0.5, n1 * 0.5 + n2 * 0.5), smoothstep(0.58, 0.72, n2 * 0.6 + n1 * 0.4) * 0.8);

    vec3 c, d, sum = vec3(0.0), tilt = vec3(0.0);
    float w[6];
    float dry = (1.0 - beach) * (1.0 - road);
    w[0] = dry * (1.0 - clamp(bare, 0.0, 1.0) * 0.8) * (1.0 - leafy * 0.75);
    w[1] = dry * leafy * (1.0 - clamp(bare, 0.0, 1.0));
    w[2] = dry * clamp(bare, 0.0, 1.0) * 0.8;
    w[3] = road * (1.0 - beach * 0.7);
    w[4] = beach * (1.0 - shells * 0.85) * (1.0 - road * 0.3);
    w[5] = shells;

    // Greens drift from patch to patch, deeper in the western woods.
    vec3 green = mix(vec3(0.115, 0.31, 0.062), vec3(0.235, 0.44, 0.085), smoothstep(0.2, 0.8, broad));
    green = mix(green, vec3(0.31, 0.4, 0.1), smoothstep(0.62, 0.9, n1) * 0.35);
    green = mix(green, vec3(0.06, 0.2, 0.065), smoothstep(-55.0, -100.0, at.x) * 0.75);
    green = mix(green, green * vec3(1.42, 1.24, 1.1) + vec3(0.03, 0.035, 0.0), uSpring);
    green = mix(green, green * vec3(0.36, 0.55, 0.44), uSummer);
    float track = exp(-pow((path.y - 0.66 + (n2 - 0.5) * 0.12) / 0.17, 2.0));
    vec3 tones[6];
    tones[0] = green;
    tones[1] = green * vec3(0.72, 0.95, 0.8);
    tones[2] = mix(vec3(0.17, 0.112, 0.066), vec3(0.24, 0.165, 0.098), n1);
    tones[3] = mix(vec3(0.4, 0.285, 0.17), vec3(0.52, 0.385, 0.24), n1) * (1.0 - track * 0.34);
    tones[4] = mix(vec3(0.66, 0.51, 0.32), vec3(0.76, 0.61, 0.4), n1);
    tones[5] = vec3(0.6, 0.5, 0.39);

    // Each keeps its place only where it stands taller than the others.
    vec3 colours[6], details[6];
    float tallest = 0.0;
    for (int i = 0; i < 6; i++) {
      if (w[i] < 0.02) continue;
      float size = i == 0 ? ${f(LAYERS.grass[1])} : i == 1 ? ${f(LAYERS.clover[1])} : i == 2 ? ${f(LAYERS.soil[1])} : i == 3 ? ${f(LAYERS.path[1])} : i == 4 ? ${f(LAYERS.sand[1])} : ${f(LAYERS.shell[1])};
      lay(float(i), at.xz / size, c, d);
      colours[i] = c;
      details[i] = d;
      w[i] += d.b * 0.45 * smoothstep(0.0, 0.25, w[i]);
      tallest = max(tallest, w[i]);
    }
    float total = 0.0;
    rough = 0.0;
    for (int i = 0; i < 6; i++) {
      if (w[i] < 0.02) continue;
      float k = max(w[i] - tallest + 0.2, 0.0);
      sum += colours[i] * tones[i] * mix(0.68, 1.14, details[i].b) * k;
      tilt += vec3(details[i].r - 0.502, 0.0, 0.502 - details[i].g) * (i == 4 ? 1.1 : i == 0 ? 1.25 : 1.6) * k;
      rough += (i == 4 ? 0.8 : i == 3 ? mix(0.92, 0.74, track) : 0.93) * k;
      total += k;
    }
    sum /= total;
    tilt /= total;
    rough /= total;

    // High and steep ground is bare rock, which Terrain.jsx lays over this.
    float stony = stonyAt(at, n, path.x);

    // Rain soaks in and darkens everything, bare earth most of all.
    float soak = uWet * (1.0 - uSnow), hard = clamp(road + bare * dry * 0.8, 0.0, 1.0);
    sum *= mix(vec3(1.0), mix(vec3(0.74, 0.76, 0.76), vec3(0.42, 0.405, 0.4), max(hard, beach)), soak);
    rough = mix(rough, mix(0.6, 0.28, hard), soak);
    film = road * 0.5 + bare * dry * 0.2;
    // Water stands in every dip of a path that's level enough to hold it, most of all in the wheel tracks. It rises
    // while it rains and dries off slowly after. In spring there's always some about.
    float standing = max(uSpring * 0.6, uPool) * (1.0 - uSnow), brim = mix(${f(BRIM[0])}, ${f(BRIM[1])}, standing);
    // Only the path itself holds any. Its edge falls away under the grass, so no puddle runs out across it.
    float bed = smoothstep(-0.12, 0.62, path.x + ragged * 0.45), level_ = (1.0 - smoothstep(0.1, 0.24, steep)) * dry_(at.y) * (1.0 - stony) * step(0.02, standing);
    float dip = gNoise(at.xz * 0.21 + 91.0) * 0.55 + gNoise(at.xz * 0.77 + 13.0) * 0.45 + 0.05 + track * 0.09 - (1.0 - bed) * 0.3;
    float shape_ = dip + (n3 - 0.5) * 0.035 + (gNoise(at.xz * 9.0) - 0.5) * 0.022;
    puddled = smoothstep(brim, brim + 0.022, shape_) * level_;
    deep_ = smoothstep(brim, brim + 0.13, shape_) * level_;
    // Round it the ground is soaked to mud: darkest and shiniest right at the water, and gone a hand's width or two out.
    float shore_ = smoothstep(brim - 0.1, brim + 0.005, shape_) * level_;
    sum *= mix(vec3(1.0), vec3(0.42, 0.385, 0.36), shore_ * (1.0 - 0.35 * puddled));
    tilt *= 1.0 - shore_ * 0.35;
    // Looking down into it: brown and dim, more so where it's deep, with the bottom still showing through.
    sum = mix(sum, sum * mix(0.8, 0.3, deep_) + vec3(0.006, 0.006, 0.005) * deep_, puddled);
    tilt *= 1.0 - puddled;
    rough = mix(mix(rough, 0.3, shore_ * shore_), 0.04, puddled);
    film = max(film, shore_ * 0.8);

    // The paved floors.
    ${FLOORS.map(({ x, z, radius, kind, tone }) => `{
      vec2 q = at.xz - vec2(${f(x)}, ${f(z)});
      if (dot(q, q) < ${f((radius + 1.5) ** 2)}) {
        Slab s = ${kind === 'ring' ? `ringSlab(q, ${f(radius / 8)})` : kind === 'course' ? 'courseSlab(q)' : 'flagSlab(q)'};
        // Whole slabs only: the floor ends where they do, a little uneven, with grass coming in between.
        float laid = ${kind === 'ring' ? `step(length(q), ${f(radius)})` : `step(length(s.middle) + (s.id - 0.5) * 0.9, ${f(radius - 0.35)})`};
        // Knocked and worn along every edge.
        float edge = s.edge - 0.012 + (n3 - 0.5) * 0.035 + (gNoise(at.xz * 11.0) - 0.5) * 0.028 - smoothstep(0.7, 0.85, gNoise(at.xz * 2.4 + 9.0)) * 0.06;
        float stone = smoothstep(0.012, 0.04, edge) * laid;
        float c1 = cos(s.id * 6.3), s1 = sin(s.id * 6.3);
        vec2 uv = mat2(c1, s1, -s1, c1) * q / 1.9 + s.id * 5.0;
        vec3 grain = texture(uSurfColor, vec3(uv, 2.0)).rgb / 0.4, relief = texture(uSurfDetail, vec3(uv, 2.0)).rgb;
        vec3 slab = vec3(${tone.map(f)}) * mix(vec3(1.0), grain, 0.72) * (0.8 + s.id * 0.36) * mix(vec3(1.05, 1.0, 0.92), vec3(0.94, 0.98, 1.06), fract(s.id * 7.3));
        slab *= mix(0.6, 1.0, smoothstep(0.0, 0.13, edge)) * mix(0.88, 1.06, n1); // dirt gathers along the joints
        // Moss starts in the joints and creeps over the slabs in damp corners.
        float damp = smoothstep(0.42, 0.75, gNoise(q * 0.33 + 13.0) * 0.7 + n2 * 0.3);
        float moss = smoothstep(0.55, 0.74, damp * 0.62 + (0.075 - edge) * 3.4 + (n3 - 0.5) * 0.5) * laid;
        vec2 turned = vec2(c1 * (relief.r - 0.502) + s1 * (relief.g - 0.502), 0.0);
        vec3 lean1 = vec3(turned.x, 0.0, 0.502 - relief.g) * 0.7 + vec3(s.way.x, 0.0, s.way.y) * (1.0 - smoothstep(0.0, 0.085, edge)) * 0.75 + vec3(fract(s.id * 13.0) - 0.5, 0.0, fract(s.id * 29.0) - 0.5) * 0.05;
        // Joints: packed soil, with grass and moss rooted in it.
        vec3 joint = mix(vec3(0.13, 0.09, 0.055) * (0.7 + n3 * 0.6), green * 0.5 * (0.5 + n3 * 0.8), smoothstep(0.5, 0.75, n2 * 0.7 + n3 * 0.3));
        vec3 paved = mix(joint, slab, stone);
        paved = mix(paved, mix(vec3(0.075, 0.125, 0.03), vec3(0.15, 0.2, 0.055), n3) * (0.65 + 0.7 * gNoise(at.xz * 23.0)), moss * 0.85);
        float inside = max(laid, step(length(q), ${f(radius - 0.9)}));
        paved *= mix(1.0, 0.52, soak);
        tilt = mix(tilt, lean1 * stone * (1.0 - moss * 0.6), inside);
        float low_ = gNoise(q * 0.42 + 3.0) * 0.6 + gNoise(q * 1.15 + 8.0) * 0.4 + (0.05 - min(edge, 0.05)) * 1.2 + (n3 - 0.5) * 0.03, top_ = mix(0.8, 0.545, uPool * (1.0 - uSnow));
        float pool = smoothstep(top_, top_ + 0.035, low_);
        deep_ = mix(deep_, pool * 0.4, inside);
        paved *= mix(1.0, 0.62, pool);
        sum = mix(sum, paved, inside);
        puddled = mix(puddled, pool, inside);
        film = mix(film, 0.75, inside);
        rough = mix(rough, mix(0.95, mix(0.62, 0.86, relief.b), stone * (1.0 - moss)) * mix(1.0, 0.4, soak), inside);
      }
    }`).join('\n    ')}
    lean = tilt;
    return sum;
  }
`.replaceAll('\\`', '`')
