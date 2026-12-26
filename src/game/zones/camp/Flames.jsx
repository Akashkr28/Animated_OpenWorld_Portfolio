import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { fire } from '../../world/campfire'
import { world } from '../../world/uniforms'

const uniforms = { uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uHeat: { value: 1 }, uFlicker: { value: 1 }, uPixels: { value: 600 } }

// [x, z, height, width, layer]: broad red tongues behind, orange over them, a yellow heart in front.
const TONGUES = [
  [-0.14, -0.1, 1.35, 0.86, 0], [0.18, -0.05, 1.15, 0.8, 0], [0.02, 0.15, 1.0, 0.8, 0],
  [-0.05, 0.02, 1.12, 0.66, 1], [0.14, 0.08, 0.86, 0.54, 1], [-0.17, 0.1, 0.64, 0.42, 1],
  [0.01, 0.05, 0.66, 0.38, 2], [0.07, -0.02, 0.46, 0.3, 2],
]

function flames() {
  const g = new THREE.BufferGeometry(), position = [], place = [], kind = [], index = []
  TONGUES.forEach(([x, z, h, w, layer], i) => {
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { position.push(u, v, 0); place.push(x, z, h, w); kind.push(layer, i * 3.7) }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aPlace', new THREE.Float32BufferAttribute(place, 4))
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 2))
  g.setIndex(index)
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      uniform float uTime, uWind, uHeat, uFlicker;
      uniform vec2 uWindDir;
      attribute vec4 aPlace;
      attribute vec2 aKind;
      varying vec2 vUvs, vKind;
      void main() {
        vUvs = vec2(position.x * 1.7, position.y);
        vKind = aKind;
        vec3 root = (modelMatrix * vec4(aPlace.x, 0.13, aPlace.y, 1.0)).xyz;
        // Always turned to the visitor, but standing upright.
        vec3 side = normalize(vec3(cameraPosition.z - root.z, 0.0, root.x - cameraPosition.x));
        float tall = aPlace.z * uHeat * (0.82 + 0.2 * uFlicker + 0.1 * sin(uTime * 5.1 + aKind.y));
        vec3 at = root + side * position.x * aPlace.w * 0.85 + vec3(0.0, position.y * tall, 0.0);
        at.xz += uWindDir * position.y * position.y * (0.04 + uWind * 0.42) * tall;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUvs, vKind;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float y = vUvs.y, layer = vKind.x, seed = vKind.y;
        // Rising noise pushes the edges about, more toward the tips, where pieces tear away.
        float slow = noise(vec2(vUvs.x * 1.3 + seed, y * 1.7 - uTime * 1.9)), quick = noise(vec2(vUvs.x * 3.2 - seed, y * 3.6 - uTime * 3.7));
        float x = vUvs.x + (slow - 0.5) * 1.1 * y + (quick - 0.5) * 0.5 * y;
        float body = pow(max(1.0 - y, 0.0), 0.95) * smoothstep(-0.05, 0.16, y) * 0.86;
        float edge = body - abs(x) - (quick - 0.35) * 0.75 * y;
        float a = smoothstep(0.0, 0.2 + y * 0.12, edge) * smoothstep(1.7, 1.3, abs(vUvs.x)) * smoothstep(1.0, 0.86, y);
        if (a < 0.01) discard;
        float hot = clamp(edge * 1.7 + (1.0 - y) * 0.35 - 0.1, 0.0, 1.0);
        vec3 c = layer < 0.5 ? mix(vec3(0.5, 0.03, 0.0), vec3(0.95, 0.2, 0.01), hot)
          : layer < 1.5 ? mix(vec3(0.8, 0.15, 0.015), vec3(1.0, 0.42, 0.03), hot) : mix(vec3(0.95, 0.42, 0.06), vec3(1.0, 0.74, 0.22), hot);
        a *= layer < 0.5 ? 0.78 : 0.9;
        // Mostly adds light, so layers build toward yellow without going white.
        gl_FragColor = vec4(c * a, a * 0.9);
        #include <colorspace_fragment>
      }`,
  })
  return { geometry: g, material: m }
}

const SPARKS = 30
function sparks() {
  const g = new THREE.BufferGeometry(), rand = mulberry32(9)
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: SPARKS * 4 }, rand), 4))
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime, uWind, uHeat, uPixels;
      uniform vec2 uWindDir;
      attribute vec4 aSeed;
      varying float vGlow;
      void main() {
        float turn = uTime * (0.32 + aSeed.x * 0.4) + aSeed.y * 7.0, life = fract(turn), again = fract(sin((floor(turn) + aSeed.z * 91.0) * 12.9898) * 43758.5453);
        vec3 p = vec3(0.0, 0.3 + life * (1.5 + again * 1.9), 0.0);
        float swirl = uTime * (1.4 + aSeed.w) + again * 20.0;
        p.xz += vec2(cos(swirl), sin(swirl * 1.2)) * (0.1 + life * (0.18 + again * 0.4));
        p.xz += uWindDir * life * life * (0.3 + uWind * 3.4);
        // They leave in bursts, and wink out at different heights.
        vGlow = step(again, 0.62) * (1.0 - smoothstep(0.45 + again * 0.4, 1.0, life)) * (0.65 + 0.35 * sin(uTime * 31.0 + aSeed.x * 50.0)) * step(0.5, uHeat);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((0.016 + aSeed.w * 0.016) * uPixels / max(-view.z, 0.5), 1.5, 9.0);
      }`,
    fragmentShader: /* glsl */ `
      varying float vGlow;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vGlow;
        gl_FragColor = vec4(mix(vec3(0.9, 0.2, 0.02), vec3(1.0, 0.62, 0.2), vGlow) * a, a);
        #include <colorspace_fragment>
      }`,
  })
  return { geometry: g, material: m }
}

export default function Flames() {
  const group = useRef()
  const parts = useMemo(() => [flames(), sparks()], [])
  useEffect(() => () => parts.forEach((p) => { p.geometry.dispose(); p.material.dispose() }), [parts])
  useFrame(({ camera, gl }) => {
    uniforms.uHeat.value = fire.heat
    uniforms.uFlicker.value = fire.flicker
    uniforms.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
    group.current.visible = fire.heat > 0.2
  })
  return (
    <group ref={group}>
      <mesh {...parts[0]} frustumCulled={false} renderOrder={3} />
      <points {...parts[1]} frustumCulled={false} renderOrder={4} />
    </group>
  )
}
