import * as THREE from 'three'
import { env } from '../../world/environment'
import { MIRROR_GLSL, mirror } from '../../world/mirror'
import { snowMap } from '../../world/textures'
import { world } from '../../world/uniforms'

// The flame and glass inside every lantern, whatever it hangs from. Both work alone or instanced, and
// take their size from the matrix they're placed with. Sizes here are before scaling.
const lit = { value: 1 }
const uniforms = { uLit: lit, uTime: world.uTime, uWind: world.uWind, uSnow: world.uSnow, uNight: world.uNight, ...snowMap, ...mirror }
export function updateFlames() { lit.value = 0.42 + env.dark * 0.58 }

const PLACE = /* glsl */ `
  mat4 placed = modelMatrix;
  #ifdef USE_INSTANCING
    placed = placed * instanceMatrix;
  #endif`

export const flameGeometry = new THREE.BufferGeometry()
flameGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
flameGeometry.setIndex([0, 1, 2, 0, 2, 3])

// Always turned to the visitor, but standing upright.
export const flame = new THREE.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `
    uniform float uTime, uWind, uLit;
    varying vec2 vUvs;
    varying float vSeed;
    void main() {
      ${PLACE}
      vec3 root = (placed * vec4(0.0, -0.1, 0.0, 1.0)).xyz;
      float size = length(placed[1].xyz);
      vSeed = root.x * 3.1 + root.z * 2.3;
      vUvs = position.xy;
      vec2 to = normalize(vec2(cameraPosition.z - root.z, root.x - cameraPosition.x) + 1e-4);
      float tall = 0.19 * size * (0.72 + 0.28 * uLit) * (0.94 + 0.06 * sin(uTime * 9.0 + vSeed) + 0.05 * sin(uTime * 14.3 + vSeed * 2.0));
      vec3 at = root + vec3(to.x, 0.0, to.y) * position.x * 0.052 * size + vec3(0.0, position.y * tall, 0.0);
      at.x += position.y * position.y * size * (sin(uTime * 3.1 + vSeed) * 0.006 + sin(uTime * 7.7 + vSeed) * 0.012 * uWind);
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uLit;
    varying vec2 vUvs;
    varying float vSeed;
    void main() {
      float y = clamp(vUvs.y, 0.0, 1.0), x = abs(vUvs.x + sin(y * 5.0 - uTime * 6.0 + vSeed) * 0.07 * y);
      // A teardrop: widest low down, drawn out to a point.
      float wide = 0.86 * sqrt(clamp(y * 3.6, 0.0, 1.0)) * pow(1.0 - y, 0.75);
      float a = smoothstep(0.0, 0.22, wide - x) * smoothstep(1.0, 0.85, y);
      if (a < 0.01) discard;
      float heart = smoothstep(0.05, 0.6, wide - x) * smoothstep(0.02, 0.3, y);
      vec3 c = mix(vec3(1.0, 0.3, 0.02), vec3(1.0, 0.72, 0.28), heart);
      c = mix(vec3(0.16, 0.24, 0.85), c, smoothstep(0.0, 0.2, y)); // blue where it meets the wick
      gl_FragColor = vec4(c * a * (0.6 + 0.4 * uLit), a * 0.92);
      #include <colorspace_fragment>
    }`,
})

// Six panes. They catch the surroundings at a slant, frost at the corners, and glow round the flame.
export const paneGeometry = panes(6, 0.107, -0.152, 0.172)
export function panes(sides, r, low, high, turn = 0) {
  const p = [], n = [], u = [], index = []
  for (let k = 0; k < sides; k++) {
    const a = turn + (k / sides) * Math.PI * 2 + Math.PI / 6, b = a + (Math.PI * 2) / sides, m = (a + b) / 2, i = k * 4
    for (const [t, y, s, v] of [[a, low, -1, -1], [b, low, 1, -1], [b, high, 1, 1], [a, high, -1, 1]]) { p.push(Math.cos(t) * r, y, Math.sin(t) * r); n.push(Math.cos(m), 0, Math.sin(m)); u.push(s, v) }
    index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(u, 2))
  g.setIndex(index)
  return g
}
// `size` is how many times bigger than a lantern the glazing is, where that isn't in its matrix.
export const paneMaterial = (size = 1, glow = 1) => new THREE.ShaderMaterial({
  uniforms: { ...uniforms, uSize: { value: size }, uGlow: { value: glow } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `
    attribute vec2 aUv;
    uniform float uSize;
    varying vec3 vWorld, vN, vHeart;
    varying vec2 vPane;
    varying float vScale;
    void main() {
      ${PLACE}
      vec4 at = placed * vec4(position, 1.0);
      vWorld = at.xyz;
      vN = mat3(placed) * normal;
      vHeart = (placed * vec4(0.0, -0.01 * uSize, 0.0, 1.0)).xyz;
      vScale = length(placed[1].xyz) * uSize;
      vPane = aUv;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform float uSnow, uLit, uGlow, uNight;
    varying vec3 vWorld, vN, vHeart;
    varying vec2 vPane;
    varying float vScale;
    ${MIRROR_GLSL}
    void main() {
      vec3 eye = normalize(vWorld - cameraPosition), n = normalize(vN);
      if (dot(n, eye) > 0.0) n = -n;
      vec3 grime = texture2D(uSnowMap, (vWorld.xy + vWorld.zz) * 2.1).rgb;
      n = normalize(n + (grime.xyx - 0.5) * 0.08);
      float edge = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, -eye), 0.0, 1.0), 5.0), shine = clamp(edge * 1.5, 0.0, 0.8);
      vec3 c = surroundings(reflect(eye, n), 0.6) * shine;
      // Light scattered in the glass: bright where you look past the flame, gone at the lantern's edge.
      vec3 to = vHeart - cameraPosition;
      float miss = length(cross(eye, to)) / vScale;
      vec3 warm = vec3(1.0, 0.42, 0.08) * uLit * uGlow * (exp(-miss * miss * 190.0) * 0.3 + exp(-miss * miss * 34.0) * 0.2);
      vec2 corner = abs(vPane);
      float frost = smoothstep(0.78, 1.25, corner.x * 0.55 + corner.y * 0.5 - vPane.y * 0.1 + (grime.b - 0.4) * 0.7) * uSnow * 0.5;
      float soot = smoothstep(0.1, 1.0, vPane.y) * 0.18;
      vec3 rime = mix(vec3(0.5, 0.58, 0.72) * (0.25 + 0.75 * (1.0 - uNight)), vec3(0.95, 0.56, 0.24), 0.6 * uLit) * 0.7;
      float a = clamp(shine * 0.6 + frost + soot, 0.0, 0.9);
      gl_FragColor = vec4(c * (1.0 - frost) + rime * frost + warm * (1.0 - soot), a);
      #include <colorspace_fragment>
    }`,
})
export const pane = paneMaterial()
