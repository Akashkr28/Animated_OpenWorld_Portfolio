import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { snowMap } from '../../world/textures'
import { world } from '../../world/uniforms'
import { across, FALL, foot, LANDS, lip, out, spot, SPLITS, waterAt, wide } from './place'

const n = (v) => v.toFixed(4)
const { uTime, uNight, uCloud, uHorizon, uFogNear, uFogFar, uWindDir, uWind, uMoonDir } = world
const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`
// What falling water and spray look like in this light. Never pure white: it's lit by the sky.
const LIGHT = 'mix(vec3(0.94, 0.98, 1.0), vec3(0.3, 0.38, 0.56), uNight) * (1.0 - uCloud * 0.25)'

// The falling sheets, back to front, as [how far out, width, middle, speed, how torn].
export const SHEETS = [[-0.12, 1.02, 0, 0.82, 0], [0.12, 0.8, -0.35, 1.0, 0.45], [0.3, 0.62, 0.62, 1.17, 0.7], [0.48, 0.86, 0.1, 1.38, 1]]

export function sheetGeometry([forward, width, middle, speed, torn], k) {
  const cols = 16, rows = 64, position = [], fall = [], kind = [], index = []
  // The first rows lie on the river just above, fading in, so there's no line where it goes over.
  for (let j = -4; j <= rows; j++) {
    const h = j < 0 ? 0 : (j / rows) ** 1.25 * (FALL + 0.35)
    for (let i = 0; i <= cols; i++) {
      const e = (i / cols) * 2 - 1, s = middle + e * wide(h) * width * (1 + 0.05 * Math.sin(h * 0.9 + k * 2)), free = Math.min(1, h / 2.5)
      // Bowed out in the middle, and leaving the lip from inside the river above it.
      const [x, z] = spot(s, waterAt(h) + (forward + 0.22 * (1 - e * e)) * free - 0.25 * (1 - free) + Math.min(0, j) * 0.45)
      position.push(x, lip.y + 0.03 - h, z)
      fall.push(s, h + Math.min(0, j) * 0.45, e)
      kind.push(k * 7.3 + 1.7, speed, torn)
    }
  }
  for (let j = 0; j < rows + 4; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aFall', new THREE.Float32BufferAttribute(fall, 3))
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 3))
  g.setIndex(index)
  return g
}

export const sheetMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime, uNight, uCloud, uHorizon, uFogNear, uFogFar, uWind, uWindDir, uMoonDir, uSplits: { value: SPLITS.map((q) => new THREE.Vector3(...q)) } },
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    uniform float uTime, uWind;
    uniform vec2 uWindDir;
    attribute vec3 aFall, aKind;
    varying vec3 vFall, vKind, vWorld;
    void main() {
      vFall = aFall;
      vKind = aKind;
      vec3 p = position;
      float loose = smoothstep(1.0, 9.0, aFall.y) * (0.25 + aKind.z);
      p.xz += vec2(${n(out[0])}, ${n(out[1])}) * sin(aFall.x * 1.7 + aFall.y * 0.8 - uTime * 3.1 + aKind.x) * 0.09 * loose;
      p.xz += uWindDir * uWind * loose * aFall.y * 0.022 * (0.7 + 0.3 * sin(uTime * 1.3 + aFall.y * 0.4));
      vWorld = p;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uNight, uCloud, uFogNear, uFogFar;
    uniform vec3 uHorizon, uMoonDir, uSplits[${SPLITS.length}];
    varying vec3 vFall, vKind, vWorld;
    ${NOISE}
    void main() {
      float s = vFall.x, h = max(vFall.y, 0.0), seed = vKind.x, torn = vKind.z;
      // Counted in time since the lip rather than in metres, so streaks stretch as the water speeds up,
      // and every part of a sheet moves together without ever shearing apart.
      float t = sqrt(h + 0.3) * 1.75 - uTime * vKind.y * 1.35;

      // Rocks in the way: water piles up on top, slides off to both sides, and leaves a dry gap below.
      float gap = 0.0, burst = 0.0, bend = 0.0;
      for (int i = 0; i < ${SPLITS.length}; i++) {
        vec3 r = uSplits[i];
        float own = fract(float(i) * 0.618 + 0.2), dy = h - r.y;
        // Each gap leans its own way, wanders, and closes at its own rate.
        float dx = s - r.x - max(dy, 0.0) * (own - 0.5) * 0.34 - (noise(vec2(h * 0.9 + float(i) * 5.0, 2.0)) - 0.5) * 0.7 * smoothstep(0.0, 1.5, dy);
        float ragged = (noise(vec2(h * 2.3 + float(i) * 9.0, t * 0.9)) - 0.5) * 0.5 + (noise(vec2(h * 6.0 + s * 4.0, t * 1.6)) - 0.5) * 0.3;
        float half_ = r.z * 0.98 * exp(-max(dy, 0.0) * (0.25 + own * 0.35 + torn * 0.3));
        gap = max(gap, (1.0 - smoothstep(half_ - 0.16, half_ + 0.1, abs(dx) + ragged)) * smoothstep(-r.z * 0.35, r.z * 0.15, dy));
        bend += dx * exp(-dx * dx / (r.z * r.z * 1.6)) * 0.6 * smoothstep(-r.z * 1.6, 0.0, dy) * exp(-max(dy, 0.0) * 0.25);
        burst += exp(-pow((dy + r.z * 0.5) * 2.4, 2.0)) * (1.0 - smoothstep(r.z * 0.6, r.z * 1.35, abs(dx)))
          + (1.0 - smoothstep(0.0, 0.22, abs(abs(dx) + ragged - half_ - 0.12))) * smoothstep(-0.3, 0.2, dy) * exp(-max(dy, 0.0) * 0.5) * 0.8;
      }
      s -= bend;

      // Streaks inside streaks. Broad tongues of water carry fine threads down with them.
      float a = noise(vec2(s * 2.1 + seed, t * 0.75)), b = noise(vec2(s * 6.5 + a * 1.6 + seed, t * 1.4)), c = noise(vec2(s * 19.0 + b * 2.0, t * 2.3)), d = noise(vec2(s * 46.0 + seed, t * 3.6));
      float dense = a * 0.36 + b * 0.32 + c * 0.2 + d * 0.12;
      // Holes open between tongues, and more of them the further it falls.
      float hole = noise(vec2(s * 1.15 + seed * 3.0, t * 0.42)) * 0.65 + noise(vec2(s * 3.4 - seed, t * 0.8)) * 0.35;
      float cover = smoothstep(0.26, 0.5, hole + 0.27 - torn * 0.2 - h * 0.0065 * (0.5 + torn));
      // No straight side anywhere: the edge is bitten into by both the rock and the flow.
      float e = abs(vFall.z), hand = vFall.z > 0.0 ? 3.0 : 11.0;
      float edge = 1.0 - smoothstep(0.0, 0.2, e - 0.84 + (noise(vec2(hand + seed, h * 0.75)) - 0.35) * 0.42 + (noise(vec2(hand * 2.0 + s * 3.0, t * 1.5)) - 0.5) * 0.3);
      float glassy = exp(-h * 0.55); // smooth and clear as it bends over the lip
      float alpha = cover * edge * (1.0 - gap) * mix(smoothstep(0.24 + torn * 0.14, 0.52 + torn * 0.14, dense), 0.85, glassy);
      alpha = clamp(alpha * mix(0.96, 0.8, torn) + clamp(burst, 0.0, 1.0) * edge * smoothstep(0.3, 0.6, b * 0.5 + c * 0.5) * 0.8 * (1.0 - gap), 0.0, 1.0);
      alpha *= smoothstep(-1.7, -0.1, vFall.y);
      if (alpha < 0.01) discard;

      float bright = smoothstep(0.34, 0.72, dense) + burst * 0.35 + h * 0.008;
      vec3 water = mix(vec3(0.13, 0.33, 0.48), vec3(0.66, 0.83, 0.95), clamp(bright, 0.0, 1.0));
      water = mix(water, mix(vec3(0.06, 0.24, 0.32), vec3(0.4, 0.62, 0.74), smoothstep(0.45, 0.7, b * 0.6 + c * 0.4)), glassy * 0.85);
      water *= mix(0.72, 1.0, smoothstep(0.1, 0.9, noise(vec2(s * 1.4 + seed, h * 0.35)) + torn * 0.4)); // folds in the sheet
      vec3 col = water * ${LIGHT};
      vec3 eye = normalize(vWorld - cameraPosition);
      col += vec3(0.35, 0.45, 0.62) * pow(max(dot(eye, uMoonDir), 0.0), 3.0) * uNight * 0.35 * bright; // moonlight coming through it
      col = mix(col, uHorizon, smoothstep(uFogNear, uFogFar, distance(vWorld, cameraPosition)));
      gl_FragColor = vec4(col, alpha);
      #include <colorspace_fragment>
    }`,
})

// Drops thrown up where the water lands, and off the rocks on its way down.
export function sprayPoints() {
  const count = 420, rand = mulberry32(55), from = [], seed = []
  for (let i = 0; i < count; i++) {
    if (i % 5 === 4) {
      const [s, h, r] = SPLITS[(i / 5 | 0) % SPLITS.length], u = (rand() - 0.5) * r * 1.6, [x, z] = spot(s + u, waterAt(h) + 0.35)
      from.push(x, lip.y - h + r * 0.55, z)
      seed.push(rand(), rand(), rand(), 0.4)
    } else {
      const [x, z] = spot((rand() * 2 - 1) * wide(FALL) * 0.95, LANDS + (rand() - 0.3) * 0.9)
      from.push(x, foot.y - 0.1, z)
      seed.push(rand(), rand(), rand(), 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(from, 3))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4))
  return g
}
export const pixels = { value: 600 }
export const sprayMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime, uNight, uCloud, uWind, uWindDir, uPixels: pixels }, transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
    uniform float uTime, uPixels, uWind;
    uniform vec2 uWindDir;
    attribute vec4 aSeed;
    varying float vLife;
    void main() {
      float turn = uTime * (0.95 + aSeed.x * 0.5) + aSeed.y * 9.0, life = fract(turn), again = fract(sin(floor(turn) * 12.9 + aSeed.z * 78.2) * 43758.5);
      float up = (1.6 + again * 3.0) * aSeed.w, age = life * (0.45 + up * 0.17), a = (again - 0.5) * 2.4 + (aSeed.x - 0.5);
      vec2 away = vec2(${n(out[0])}, ${n(out[1])}) * cos(a) + vec2(${n(across[0])}, ${n(across[1])}) * sin(a);
      vec3 p = position + vec3(away.x, 0.0, away.y) * age * (0.8 + aSeed.y * 2.2) * aSeed.w;
      p.y += up * age - 4.9 * age * age;
      p.xz += uWindDir * uWind * age * 1.2;
      vLife = life;
      vec4 at = viewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * at;
      gl_PointSize = clamp((0.018 + aSeed.z * 0.045) * uPixels / max(-at.z, 0.5), 1.0, 14.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uNight, uCloud;
    varying float vLife;
    void main() {
      float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * smoothstep(1.0, 0.6, vLife) * smoothstep(0.0, 0.08, vLife);
      gl_FragColor = vec4(vec3(0.7, 0.85, 0.96) * ${LIGHT}, a * 0.6);
      #include <colorspace_fragment>
    }`,
})

// Mist: broad soft cards that rise off the pool, torn into wisps by a slow noise. Some hang low and
// slide out over the water, others climb the cliff.
export function mistCards() {
  const count = 34, rand = mulberry32(77), root = [], seed = [], corner = [], index = []
  for (let i = 0; i < count; i++) {
    const low = i % 2, [x, z] = spot((rand() * 2 - 1) * (low ? 4.2 : 2.6), LANDS + (low ? 0.4 + rand() * 4.5 : (rand() - 0.4) * 1.6)), q = [rand(), rand(), rand(), low]
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { root.push(x, foot.y - 0.3, z); seed.push(...q); corner.push(...c) }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(root, 3))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4))
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
  g.setIndex(index)
  return g
}
export const mistMaterial = new THREE.ShaderMaterial({
  uniforms: { uTime, uNight, uCloud, uWind, uWindDir, uHorizon, ...snowMap }, transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `
    uniform float uTime, uWind;
    uniform vec2 uWindDir;
    attribute vec4 aSeed;
    attribute vec2 aCorner;
    varying vec2 vUvs;
    varying vec3 vWorld;
    varying float vLife, vSeed;
    void main() {
      float life = fract(uTime * (0.07 + aSeed.x * 0.05) + aSeed.y);
      vec3 p = position;
      if (aSeed.w > 0.5) { p.xz += vec2(${n(out[0])}, ${n(out[1])}) * life * 4.5; p.y += 0.55 + life * 0.9; }
      else { p.y += 0.6 + life * (3.5 + aSeed.z * 4.5); p.xz += vec2(${n(out[0])}, ${n(out[1])}) * life * 1.6; }
      p.xz += uWindDir * life * life * (0.5 + uWind * 5.0);
      float size = (aSeed.w > 0.5 ? 1.5 : 1.15) + life * 2.0 + aSeed.z * 0.6;
      vec3 side = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
      p += (side * aCorner.x + up * aCorner.y * (aSeed.w > 0.5 ? 0.55 : 1.0)) * size;
      vUvs = aCorner;
      vWorld = p;
      vLife = life;
      vSeed = aSeed.z * 7.0 + aSeed.x * 3.0;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform float uTime, uNight, uCloud;
    uniform vec3 uHorizon;
    varying vec2 vUvs;
    varying vec3 vWorld;
    varying float vLife, vSeed;
    void main() {
      float r = length(vUvs), wisp = texture2D(uSnowMap, vUvs * 0.16 + vSeed + vec2(0.0, -uTime * 0.012)).b * 0.6 + texture2D(uSnowMap, vUvs * 0.37 - vSeed + vec2(uTime * 0.01, 0.0)).b * 0.4;
      float a = smoothstep(1.0, 0.15, r + (wisp - 0.45) * 1.1) * smoothstep(0.0, 0.18, vLife) * smoothstep(1.0, 0.45, vLife) * smoothstep(1.0, 0.8, r);
      a *= smoothstep(1.5, 6.0, distance(vWorld, cameraPosition)) * smoothstep(-0.1, 0.7, vWorld.y - ${n(foot.y - 1)});
      gl_FragColor = vec4(mix(vec3(0.72, 0.83, 0.92) * ${LIGHT}, uHorizon, 0.25), a * 0.13);
      #include <colorspace_fragment>
    }`,
})
