import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { canvasMap } from '../../world/textures'
import { world } from '../../world/uniforms'
import { timber } from '../cabin/materials'
import { IRON, KNOB, mesher, POLE, rod, rope, STONES, V } from '../shapes'

const WIDE = 1.9, TALL = 1.05, HOIST = 4.2, THICK = 0.009

// The cloth, as a sheet with two faces and a rim. x runs from the pole, 0, to the free end, 1.
function sheet() {
  const nx = 34, ny = 14, positions = [], sides = [], index = [], row = ny + 1, count = (nx + 1) * row
  for (const side of [1, -1]) for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { positions.push(i / nx, j / ny - 0.5, 0); sides.push(side) }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const a = i * row + j, b = a + row
    index.push(a, b, a + 1, a + 1, b, b + 1, a + count, a + 1 + count, b + count, a + 1 + count, b + 1 + count, b + count)
  }
  const rim = (a, b) => index.push(a, a + count, b, b, a + count, b + count)
  for (let i = 0; i < nx; i++) { rim(i * row, (i + 1) * row); rim((i + 1) * row + ny, i * row + ny) }
  for (let j = 0; j < ny; j++) { rim(j + 1, j); rim(nx * row + j, nx * row + j + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3))
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 1))
  g.setIndex(index)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WIDE + 0.6) // wherever the wind takes it
  return g
}

// Swings to face down the wind, hangs lower as it drops, and carries travelling folds that grow
// toward the free end. The pole edge stays put.
const BLOW = /* glsl */ `
  uniform float uTime, uWind, uFlap;
  uniform vec2 uWindDir;
  attribute float aSide;
  varying vec2 vCloth;
  vec3 blow(float s, float v) {
    float lift = 0.2 + 0.8 * smoothstep(0.05, 0.75, uWind);
    float folds = sin(s * 6.4 - uFlap + v * 1.3) * 0.62 + sin(s * 11.0 - uFlap * 1.37 - v * 2.6) * 0.27 + sin(s * 17.0 - uFlap * 1.9 + v * 5.0) * 0.11;
    vec3 dir = vec3(uWindDir.x, 0.0, uWindDir.y), side = vec3(-dir.z, 0.0, dir.x);
    // Slack cloth gathers into upright pleats against the pole.
    float reach = mix(0.36, 0.96, lift), sway = folds * pow(s, 0.8) * mix(0.16, 0.2, lift) + sin(s * 21.0 + v * 2.0) * 0.05 * (1.0 - lift) * s;
    float drop = s * s * mix(1.05, 0.16, lift) + s * (0.5 - v) * 0.1 * (1.0 - lift);
    return dir * (0.05 + s * reach * ${WIDE.toFixed(2)}) + side * sway + vec3(0.0, v * ${TALL.toFixed(2)} * (1.0 - 0.08 * s * lift) - drop, 0.0);
  }
`
const PLACE = /* glsl */ `
  vec3 here = blow(position.x, position.y);
  vec3 clothN = normalize(cross(blow(position.x + 0.02, position.y) - here, blow(position.x, position.y + 0.03) - here)) * aSide;
  vCloth = position.xy;`
function clothMaterials(color, stripe) {
  // `uFlap` is how far its folds have travelled. A gust then quickens them without throwing them about.
  const blowing = { uTime: world.uTime, uWind: { value: 0.2 }, uFlap: { value: 0 }, uWindDir: world.uWindDir }
  const cloth = new THREE.MeshStandardMaterial({ roughness: 0.93 })
  cloth.customProgramCacheKey = () => 'flag'
  // A swallow-tail cut from the free end.
  const TAIL = 'if (vCloth.x > 1.0 - 0.24 * (1.0 - abs(vCloth.y) * 2.0)) discard;'
  cloth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, blowing, canvasMap, { uField: { value: new THREE.Color(color) }, uStripe: { value: new THREE.Color(stripe) } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${BLOW}`)
      .replace('#include <beginnormal_vertex>', `${PLACE}\nvec3 objectNormal = clothN;`)
      .replace('#include <begin_vertex>', `vec3 transformed = here + clothN * ${(THICK / 2).toFixed(4)};`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCanvas;\nuniform vec3 uField, uStripe;\nvarying vec2 vCloth;\nvec3 thread;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${TAIL}
        vec2 metres = vCloth * vec2(${WIDE.toFixed(2)}, ${TALL.toFixed(2)});
        thread = texture2D(uCanvas, metres / 0.34).rgb;
        float edge = min(min(metres.x, ${WIDE.toFixed(2)} - metres.x), ${(TALL / 2).toFixed(3)} - abs(metres.y)), band = smoothstep(0.128, 0.122, abs(metres.y));
        diffuseColor.rgb = mix(uField, uStripe, band) * (0.7 + thread.b * 0.6);
        // Canvas at the pole, a doubled hem all round, and its stitches.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.54, 0.4) * (0.7 + thread.b * 0.6), smoothstep(0.075, 0.07, metres.x));
        float hem = smoothstep(0.04, 0.034, edge), dash = smoothstep(0.36, 0.3, abs(fract((metres.x + metres.y) * 38.0) - 0.5));
        diffuseColor.rgb *= 1.0 - hem * 0.17;
        diffuseColor.rgb = mix(diffuseColor.rgb, uStripe, smoothstep(0.005, 0.003, abs(edge - 0.028)) * dash * 0.55);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3((thread.rg - 0.5) * 0.7, 0.0));')
      // Thin enough for some light to come through from behind.
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * reflectedLight.indirectDiffuse * 0.25;\n#include <opaque_fragment>')
  }
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.customProgramCacheKey = () => 'flag-depth'
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, blowing)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${BLOW}`).replace('#include <begin_vertex>', `${PLACE}\nvec3 transformed = here;`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCloth;').replace('#include <map_fragment>', TAIL)
  }
  return { cloth, depth, blowing }
}

// `foot` is what holds the pole up: bolted to a deck, or wedged with stones in the ground.
function pole(foot) {
  const m = mesher(foot === 'deck' ? 5 : 6)
  rod(m, V(0, -0.55, 0), V(0, 4.86, 0), 0.062, 0.036, POLE, { sides: 10 })
  m.add(new THREE.SphereGeometry(0.06, 14, 10), KNOB, { at: [0, 4.9, 0] })
  rod(m, V(0, 4.83, 0), V(0, 4.87, 0), 0.05, 0.05, IRON, { sides: 10 })
  // The halyard runs up one side and down the other, and ties off on a cleat.
  for (const z of [-0.062, 0.062]) rope(m, V(0.02, 4.74, z), V(0.03, 1.12, z * 1.1), 0.012, { r: 0.0075, parts: 5 })
  rod(m, V(0.05, 1.03, 0), V(0.05, 1.2, 0), 0.012, 0.012, IRON, { sides: 6 })
  rod(m, V(0.05, 1.05, 0), V(0.1, 1.03, 0), 0.011, 0.008, IRON, { sides: 6 })
  for (const y of [HOIST - TALL / 2 + 0.05, HOIST + TALL / 2 - 0.05]) m.add(new THREE.TorusGeometry(0.058, 0.009, 6, 14), IRON, { at: [0, y, 0], turn: [Math.PI / 2, 0, 0] })
  if (foot === 'deck') {
    m.box([0.3, 0.05, 0.3], [0, 0.125, 0], IRON, { bevel: 0.014 })
    for (const a of [0, 1, 2, 3]) { const c = Math.cos((a * Math.PI) / 2), s = Math.sin((a * Math.PI) / 2); rod(m, V(c * 0.13, 0.15, s * 0.13), V(c * 0.055, 0.48, s * 0.055), 0.015, 0.013, IRON, { sides: 6 }) }
    m.add(new THREE.CylinderGeometry(0.078, 0.078, 0.07, 12), IRON, { at: [0, 0.47, 0] })
  } else for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 6.283, w = 0.24 + (k % 3) * 0.05
    m.box([w, 0.3, w * 0.85], [Math.cos(a) * 0.23, 0.02 + (k % 2) * 0.05, Math.sin(a) * 0.23], STONES[k % 4], { bevel: 0.06, wobble: 0.05, turn: [k * 0.13, -a, 0.2] })
  }
  return m.geometry()
}

export default function Flag({ position, color = '#d8604a', stripe = '#efe3cb', foot = 'ground', wind = () => env.wind }) {
  const parts = useMemo(() => ({ cloth: sheet(), pole: pole(foot) }), [foot])
  useEffect(() => () => { parts.cloth.dispose(); parts.pole.dispose() }, [parts])
  const materials = useMemo(() => clothMaterials(color, stripe), [color, stripe])
  useFrame((_, dt) => {
    const { uWind, uFlap } = materials.blowing
    // Cloth takes a moment to answer the wind.
    uWind.value += (wind() - uWind.value) * (1 - Math.exp(-Math.max(0, dt) * 3.5))
    uFlap.value += Math.min(Math.max(0, dt), 0.1) * (2.4 + uWind.value * 6.5)
  })
  return (
    <group position={position}>
      <mesh geometry={parts.pole} material={timber} castShadow receiveShadow />
      <mesh position-y={HOIST} geometry={parts.cloth} material={materials.cloth} customDepthMaterial={materials.depth} castShadow receiveShadow />
    </group>
  )
}
