import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import SharedShader from './SharedShader'
import { SKY_GLSL, world } from './uniforms'
import { seaRoughness, WASH_GLSL, WAVES_FRAGMENT, WAVES_VERTEX } from './waves'
import { LAMPS_GLSL, ROCKS_GLSL, seaUniforms, updateSeaLamps } from './seaMaps'
import { coverUniforms, LAND_GLSL } from './snowCover'
import { decksGLSL } from '../zones/bridges/frame'
import { BOAT_GLSL, boatCut } from '../zones/bridges/boatCut'
import { player } from '../player/playerState'

const vertexShader = /* glsl */ `
  uniform float uTime, uSea;
  uniform vec2 uCenter;
  varying vec3 vWorld;
  varying vec2 vRest;
  ${LAND_GLSL}
  ${WASH_GLSL}
  ${WAVES_VERTEX}
  void main() {
    vec2 p = position.xz + uCenter;
    float depth = -landAt(p), dist = length(position.xz), open = calm(depth);
    // The grid coarsens with distance. Waves smaller than it can show are left to the shading.
    vec3 o = waves(p, uSea * mix(0.03, 1.0, open) * (1.0 - smoothstep(260.0, 620.0, dist)), uTime, 0.8 + dist * 0.022);
    o.y += washAt(p, uTime) * (1.0 - open) * (1.0 - smoothstep(90.0, 200.0, dist));
    vRest = p;
    vWorld = vec3(p.x, 0.0, p.y) + o;
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  ${SKY_GLSL}
  uniform float uTime, uSea, uRain, uFogNear, uFogFar;
  uniform sampler2D uSeaMap;
  varying vec3 vWorld;
  varying vec2 vRest;
  ${LAND_GLSL}
  ${WASH_GLSL}
  ${WAVES_FRAGMENT}
  ${ROCKS_GLSL}
  ${LAMPS_GLSL}

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  ${decksGLSL(['pier', 'isle'])}
  ${BOAT_GLSL}

  // Expanding raindrop rings, one per grid cell.
  vec2 rainRings(vec2 p) {
    vec2 cell = floor(p * 0.8);
    float seed = hash(cell), life = fract(uTime * 1.1 + seed);
    vec2 d = p - (cell + 0.2 + 0.6 * vec2(seed, hash(cell + 3.0))) / 0.8;
    float r = length(d), ring = sin((r - life * 1.1) * 26.0) * smoothstep(0.26, 0.0, abs(r - life * 1.1)) * (1.0 - life);
    return r > 0.001 ? d / r * ring * 0.4 : vec2(0.0);
  }

  // A trail of light under the moon or sun: as wide as the sea is rough, stretched toward you, and
  // made of the separate ripples that happen to be tilted the right way.
  float trail(vec3 r, vec3 light, float glint, float spread) {
    vec2 a = normalize(r.xz + 1e-4), b = normalize(light.xz + 1e-4);
    float side = a.x * b.y - a.y * b.x, front = step(0.0, dot(a, b)), rise = r.y - light.y;
    float path = exp(-(side * side) / (spread * spread)) * exp(-rise * rise * (rise < 0.0 ? 1.1 : 5.0)) * front;
    return path * (smoothstep(1.0 - path * 0.62, 1.12 - path * 0.5, glint) * 1.5 + path * path * 0.045);
  }

  void main() {
    vec2 p = vWorld.xz;
    float hull = outsideBoat(p);
    if (hull < 0.0) discard; // no sea inside the boat
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 view = toCam / dist;
    float pixel = dist * 0.0015 / max(view.y, 0.06), near = 1.0 - smoothstep(40.0, 260.0, dist);

    float land = landAt(p), depth = max(vWorld.y - land, 0.0), still = max(-land, 0.0), open = calm(still);

    // Two sheets of ripples sliding over one another in different directions and at different sizes,
    // on top of the slopes of the waves themselves.
    vec4 r1 = texture2D(uSeaMap, p / 11.0 + uTime * vec2(0.017, 0.011));
    vec4 r2 = texture2D(uSeaMap, mat2(0.8, -0.6, 0.6, 0.8) * p / 4.1 + uTime * vec2(-0.021, 0.027));
    vec3 wave = waveSlope(vRest, uSea * mix(0.03, 1.0, open), uTime, pixel);
    vec2 ripple = ((r1.rg - 0.502) * 0.5 + (r2.rg - 0.502) * 0.42) * (0.3 + uSea * 0.55) * mix(0.55, 1.0, open);
    if (uRain > 0.02) ripple += rainRings(p) * uRain * (1.0 - smoothstep(10.0, 70.0, dist));
    vec2 slope = wave.xy + ripple;
    // Far off, ripples blur into a rougher but flatter mirror.
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 calmer = normalize(vec3(-slope.x * 0.45, 1.0, -slope.y * 0.45));

    // Clear teal over sand, through blue-green, to a dark blue that holds almost no light.
    float daylight = 0.3 + 0.7 * (1.0 - uNight);
    float offshore = still + smoothstep(170.0, 330.0, length(p)) * 6.0;
    vec3 body = mix(vec3(0.13, 0.52, 0.48), vec3(0.018, 0.2, 0.27), smoothstep(0.0, 1.5, depth + ripple.x * 0.4));
    body = mix(body, vec3(0.005, 0.052, 0.135), smoothstep(1.0, 3.1, offshore));
    // Light comes through the thin tops of the waves.
    body += vec3(0.02, 0.2, 0.18) * smoothstep(0.02, 0.5, vWorld.y) * open * (0.4 + 0.6 * max(dot(-view.xz, uSunDir.xz), 0.0));
    float caustic = pow(1.0 - abs(texture2D(uSeaMap, p / 3.3 + uTime * vec2(0.03, -0.02)).b + texture2D(uSeaMap, p.yx / 2.7 - uTime * vec2(0.026, 0.017)).b - 1.0), 9.0);
    body += vec3(0.27, 0.33, 0.24) * caustic * exp(-depth * 1.8) * near * (1.0 - uNight);
    body *= daylight * (1.0 - uCloud * 0.4);

    // Moonlight and skylight on the wave faces, so the swell still has shape at night.
    float lit = dot(n, normalize(mix(uSunDir, uMoonDir, uNight) + vec3(0.0, 0.25, 0.0)));
    float back = dot(slope, normalize(vWorld.xz - cameraPosition.xz));
    body *= clamp(0.62 + 0.7 * smoothstep(0.1, 1.0, lit) + back * 1.1, 0.35, 1.9);

    // Straight down you see into it. At a slant it turns to a mirror of the sky.
    float facing = max(dot(view, calmer), 0.0), fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0) * mix(0.62, 0.9, near);
    vec3 refl = reflect(-view, calmer);
    refl.y = abs(refl.y);
    vec3 col = mix(body, skyGradient(refl), fresnel);

    // Lace: the pattern all foam breaks into. Two sizes at odd angles, bent by the ripples, so no
    // patch of it ever repeats.
    vec2 bend = ripple * 1.4;
    float lace = texture2D(uSeaMap, (p + bend) / 5.3 + uTime * 0.004).a * 0.55 + texture2D(uSeaMap, mat2(0.6, 0.8, -0.8, 0.6) * (p - bend) / 2.05 - uTime * 0.006).a * 0.45;
    float drift = noise(p * 0.16 + uTime * 0.03) * 0.6 + noise(p * 0.47 - uTime * 0.05) * 0.4;

    // Where foam may lie, from 0 to 1. The lace then decides how much of it really shows.
    float froth = 0.0, timber = 0.0;
    decks(vWorld, refl, uTime, froth, timber);
    if (hull < 1.5) {
      timber = max(timber, (1.0 - smoothstep(0.0, 0.55, hull)) * 0.85);
      froth += (1.0 - smoothstep(0.0, 0.2, hull)) * 0.85;
    }
    float rock = fromRock(p);
    if (rock < 2.0) {
      // A thin torn collar, thrown out wider in a few places as each wave breaks against the stone.
      float lobe = smoothstep(0.42, 0.72, noise(p * 0.95 + 3.0) * 0.6 + noise(p * 2.3 - uTime * 0.12) * 0.4), surge = 0.5 + 0.5 * sin(uTime * 0.9 + p.x * 0.7 + p.y * 0.5);
      froth += (1.0 - smoothstep(0.0, 0.13 + lobe * (0.18 + 0.42 * surge), rock)) * (0.68 + 0.27 * lobe) * smoothstep(-0.3, -0.1, rock);
      froth += smoothstep(0.7, 0.95, sin((rock - uTime * 0.16) * 6.0 + drift * 5.0)) * exp(-rock * 1.6) * 0.5 * lobe;
    }
    // Crests that fold over, only when it's blowing hard enough, trailing a little down their backs.
    float fold = wave.z / max(uSea, 0.3);
    froth += smoothstep(0.17, 0.34, fold + (drift - 0.5) * 0.2) * smoothstep(0.58, 1.0, uSea) * smoothstep(0.3, 0.7, open) * 0.8;

    // The wash. Its edge is a thin bright line, broken into tongues, with torn lace sliding out behind.
    float tongues = noise(p * 0.55 + 7.0) * 0.55 + noise(p * 1.5) * 0.3 + noise(p * 4.1) * 0.15;
    // The ground is flat between its corners, so left alone the sea would stop in a ruled line. It's
    // eaten back unevenly instead, and runs up the sand in tongues.
    float film = depth - smoothstep(0.25, 0.8, tongues) * 0.13 * (1.0 - smoothstep(0.3, 0.8, still));
    float edge = film + (lace - 0.5) * 0.05 + (noise(p * 1.1 - 4.0) - 0.5) * 0.09, going = washAt(p, uTime) - washAt(p, uTime - 0.35);
    float beach = 1.0 - smoothstep(0.55, 1.3, still);
    if (beach > 0.0) {
      froth += (1.0 - smoothstep(0.012, 0.05, edge)) * (0.75 + 0.25 * smoothstep(-0.01, 0.02, going)) * smoothstep(0.34, 0.56, drift);
      froth += exp(-edge * 11.0) * (going > 0.0 ? 0.42 : 0.56) * smoothstep(0.3, 0.62, drift);
      // Small breakers rolling in: here and there, never a line along the whole shore.
      float roll = sin(still * 6.5 + uTime * 0.72 + drift * 4.0 + sin(p.x * 0.071 + p.y * 0.043) * 1.9);
      froth += smoothstep(0.9, 1.0, roll) * smoothstep(0.52, 0.68, drift) * smoothstep(0.1, 0.28, still) * beach * 0.72;
    }
    froth = clamp(froth, 0.0, 1.0);

    col = mix(col, mix(vec3(0.045), vec3(0.006, 0.011, 0.026), uNight) + body * mix(0.25, 0.08, uNight), timber * max(fresnel, mix(0.55, 0.85, uNight) * near));
    // How well this ripple is placed to flash.
    float glint = r1.b * 0.42 + r2.b * 0.58, far = smoothstep(30.0, 220.0, dist), shut = 1.0 - timber;
    glint = mix(glint, noise(vec2(p.x * 0.23, p.y * 0.23) + uTime * vec2(0.5, 0.35)) * 0.5 + noise(p * 0.61 - uTime * 0.6) * 0.5, far * 0.8) + (wave.x + wave.y) * 0.5;
    col += vec3(0.72, 0.82, 1.0) * trail(refl, uMoonDir, glint, 0.1 + uSea * 0.09) * uNight * (1.0 - uCloud * 0.85) * shut * 0.85;
    col += uSunColor * trail(refl, uSunDir, glint, 0.1 + uSea * 0.09) * smoothstep(-0.03, 0.05, uSunDir.y) * (1.0 - uCloud * 0.92) * shut;
    col += lampShine(vWorld, reflect(-view, normalize(vec3(-slope.x * 0.7, 1.0, -slope.y * 0.7))), smoothstep(0.42, 0.72, glint)) * mix(1.0, 0.65, timber);
    col += vec3(0.5, 0.55, 0.7) * uFlash * 0.3;

    // Thicker where there's more of it, and see-through at its torn edges.
    float foam = froth * smoothstep(1.02 - froth, 1.3 - froth * 0.95, lace + 0.12) * mix(1.0, 0.5, smoothstep(60.0, 220.0, dist));
    vec3 white = vec3(0.8, 0.88, 0.91) * (daylight * (1.0 - uCloud * 0.3)) + vec3(0.1, 0.13, 0.2) * uNight * (1.0 - uCloud * 0.5);
    col = mix(col, white, foam * 0.9);

    col = mix(col, uHorizon, smoothstep(uFogNear, uFogFar, dist));
    // The last centimetres are only a film over the sand.
    float wet = smoothstep(0.0, 0.022, film);
    float alpha = wet * (0.2 + 0.8 * (1.0 - exp(-depth * 2.1)));
    gl_FragColor = vec4(col, clamp(max(alpha + fresnel * 0.45 * wet, foam * 0.92 * wet), 0.0, 1.0));
    #include <colorspace_fragment>
  }
`

// Rings get wider away from the centre, so detail stays near the player.
function discGeometry(rings, slices) {
  const positions = [0, 0, 0], indices = []
  for (let i = 1; i <= rings; i++) {
    const r = i * 0.8 + (i / rings) ** 2.6 * 1700
    for (let j = 0; j < slices; j++) {
      const a = (j / slices) * Math.PI * 2
      positions.push(Math.cos(a) * r, 0, Math.sin(a) * r)
    }
  }
  for (let j = 0; j < slices; j++) indices.push(0, 1 + ((j + 1) % slices), 1 + j)
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < slices; j++) {
      const a = 1 + i * slices + j, b = 1 + i * slices + ((j + 1) % slices)
      const c = a + slices, d = b + slices
      indices.push(a, b, c, b, d, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  return g
}

export default function Water({ detail }) {
  const material = useRef()
  const geometry = useMemo(() => discGeometry(detail ? 170 : 90, detail ? 176 : 96), [detail])
  const uniforms = useMemo(() => {
    const { uTop, uHorizon, uSunColor, uSunDir, uMoonDir, uNight, uCloud, uFlash, uTime, uRain, uFogNear, uFogFar } = world
    return {
      uCenter: { value: new THREE.Vector2() }, uSea: { value: 0.5 }, uBoat: boatCut, uLand: coverUniforms.uLand, ...seaUniforms,
      uTop, uHorizon, uSunColor, uSunDir, uMoonDir, uNight, uCloud, uFlash, uTime, uRain, uFogNear, uFogFar,
    }
  }, [])

  useFrame((_, dt) => {
    const u = material.current.uniforms
    // Snapped so the grid never slides against the waves.
    u.uCenter.value.set(Math.round(player.position.x / 8) * 8, Math.round(player.position.z / 8) * 8)
    u.uSea.value = seaRoughness()
    updateSeaLamps(player.position, dt)
  })

  return (
    <mesh geometry={geometry} frustumCulled={false} renderOrder={-1}>
      <SharedShader ref={material} transparent vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms} />
    </mesh>
  )
}
