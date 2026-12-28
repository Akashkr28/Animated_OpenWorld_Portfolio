import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import SharedShader from './SharedShader'
import { SKY_GLSL, world } from './uniforms'

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  ${SKY_GLSL}
  uniform float uTime;
  uniform vec2 uWindDir;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // The same, running once round the whole horizon and meeting itself, with "many" bumps on the way.
  float round_(float turn, float many, float seed) {
    float x = turn * many, i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(hash(vec2(mod(i, many), seed)), hash(vec2(mod(i + 1.0, many), seed)), f);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += noise(p) * a; p = p * 2.03 + 7.1; a *= 0.5; }
    return v;
  }

  void main() {
    vec3 dir = normalize(vDir);
    vec3 col = skyGradient(dir);

    // Stars, twinkling and hidden by cloud.
    vec3 g = floor(dir * 170.0);
    float pick = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    // Round points around each cell's middle. Lighting whole cells drew them as jagged slivers.
    vec3 centre = normalize(g + 0.5) * 170.0;
    float star = step(0.996, pick) * smoothstep(0.42, 0.1, length(dir * 170.0 - centre)) * (0.45 + 0.9 * fract(pick * 9173.0));
    float twinkle = 0.65 + 0.35 * sin(uTime * 3.0 + g.x * 2.0 + g.y);
    col += star * twinkle * uNight * smoothstep(0.02, 0.2, dir.y) * (1.0 - uCloud);

    float sun = max(dot(dir, uSunDir), 0.0);
    float sunVis = smoothstep(-0.06, 0.02, uSunDir.y) * (1.0 - uCloud * 0.9);
    col += uSunColor * (pow(sun, 900.0) * 1.3 + pow(sun, 24.0) * 0.28) * sunVis;

    float moon = max(dot(dir, uMoonDir), 0.0);
    float moonDisc = smoothstep(0.99955, 0.9997, moon);
    float craters = 0.82 + 0.18 * noise(dir.xy * 90.0);
    col += vec3(0.92, 0.94, 1.0) * (moonDisc * craters + pow(moon, 260.0) * 0.16) * uNight * (1.0 - uCloud * 0.85);

    // Heaped clouds on a level sheet overhead, drifting with the wind. Their edges are crisp in fair
    // weather and melt together as it closes in. Each is lit from the sun's side and grey beneath.
    if (dir.y > 0.015) {
      vec2 p = dir.xz / (dir.y + 0.16) * 1.05 + uWindDir * uTime * 0.01, toSun = normalize(mix(uSunDir, uMoonDir, uNight).xz + 1e-4);
      float body = fbm(p), fine = noise(p * 8.7 + 3.0) * 0.5 + noise(p * 19.0) * 0.3 + noise(p * 43.0) * 0.2, puff = body + (fine - 0.5) * 0.15;
      float start = mix(0.6, 0.22, uCloud), edge = mix(0.012, 0.22, uCloud);
      float density = smoothstep(start, start + edge, puff) * smoothstep(0.015, 0.11, dir.y);
      if (density > 0.0) {
        float ahead = fbm(p + toSun * 0.13), sunny = clamp(0.62 + (puff - ahead) * 3.4, 0.0, 1.0), thick = smoothstep(start, start + 0.24, body);
        vec3 lit = mix(vec3(1.0), uSunColor, 0.3 + 0.5 * smoothstep(0.32, 0.12, uSunDir.y));
        vec3 under = mix(uHorizon * 0.5 + vec3(0.33, 0.37, 0.42), uHorizon, 0.25);
        vec3 cloud = mix(under, lit * 1.04, sunny * (1.0 - thick * 0.38));
        cloud = mix(cloud, mix(uTop, uHorizon, 0.7) * (0.8 + sunny * 0.45), uNight * 0.94);
        cloud *= 1.0 - uCloud * 0.42 * (1.0 - uNight);
        col = mix(col, cloud, density * 0.96);
      }
    }
    // Other islands, very far off: two faint ranks of worn hills with wide gaps of open sea between.
    // They carry on down below the horizon, sinking into the haze, so from high up nobody sees where they end.
    if (dir.y < 0.1) {
      float turn = atan(dir.z, dir.x) / 6.2831853 + 0.5;
      for (int k = 0; k < 2; k++) {
        float f = float(k);
        float isle = smoothstep(0.6, 0.86, round_(turn, 14.0 + f * 10.0, 3.0 + f * 9.0));
        float ridge = isle * (0.35 + 0.65 * round_(turn, 58.0 + f * 41.0, 7.0 + f)) * (0.8 + 0.2 * round_(turn, 245.0 + f * 171.0, 1.0)) * (0.078 - f * 0.02);
        float land = smoothstep(0.0012, -0.0012, dir.y - ridge) * smoothstep(0.0, 0.012, ridge);
        vec3 tone = mix(uHorizon * mix(0.5, 0.22, uNight), uHorizon, 0.15 + f * 0.3);
        // The haze lies thickest at their feet.
        tone = mix(uHorizon, tone, smoothstep(-0.004, 0.05, dir.y));
        col = mix(col, tone, land * (0.95 - f * 0.2) * smoothstep(-0.03, 0.012, dir.y));
      }
    }
    col += vec3(0.75, 0.8, 1.0) * uFlash * 0.45;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export default function Sky() {
  const mesh = useRef()
  const uniforms = useMemo(() => ({
    uTop: world.uTop, uHorizon: world.uHorizon, uSunColor: world.uSunColor, uSunDir: world.uSunDir, uMoonDir: world.uMoonDir,
    uNight: world.uNight, uCloud: world.uCloud, uFlash: world.uFlash, uTime: world.uTime, uWindDir: world.uWindDir,
  }), [])
  useFrame(({ camera }) => mesh.current.position.copy(camera.position))
  return (
    <mesh ref={mesh} scale={1300} frustumCulled={false} renderOrder={-2}>
      <sphereGeometry args={[1, 32, 20]} />
      <SharedShader side={THREE.BackSide} depthWrite={false} fog={false} vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms} />
    </mesh>
  )
}
