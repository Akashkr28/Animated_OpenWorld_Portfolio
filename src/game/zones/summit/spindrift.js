import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { coverUniforms, LAND_GLSL } from '../../world/snowCover'
import { summitUniforms } from '../../world/summit'
import { snowMap } from '../../world/textures'
import { LASTING_GLSL, world } from '../../world/uniforms'

// Loose snow lifted off the mountain top and carried low over it: long torn veils, and the grains among them.
// Everything rides `uFlow`, so a gust hurries it along without throwing it sideways.
const BOX = 44, uniforms = {
  ...summitUniforms, ...snowMap, uLand: coverUniforms.uLand, uSnow: world.uSnow, uTime: world.uTime, uNight: world.uNight, uWindDir: world.uWindDir, uHorizon: world.uHorizon, uSunColor: world.uSunColor,
  uCenter: { value: new THREE.Vector3() }, uPixels: { value: 600 },
}
export const spindriftUniforms = uniforms
const HEAD = /* glsl */ `
  uniform float uHere, uGust, uSnow, uTime, uPixels;
  uniform vec2 uFlow, uWindDir;
  uniform vec3 uCenter;
  ${LAND_GLSL}
  float loose(float y) { return max(uSnow, ${LASTING_GLSL}) * smoothstep(24.0, 31.0, y) * uHere; }
  vec2 carried(vec2 seed, float speed) { return mod(seed * ${BOX.toFixed(1)} + uFlow * speed - uCenter.xz, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + uCenter.xz; }`

export function veils(count) {
  const rand = mulberry32(1907), corner = [], seed = [], index = []
  for (let i = 0; i < count; i++) {
    const s = [rand(), rand(), rand(), rand()], v = i * 12
    // Six columns each, so a veil can follow the ground it's blowing over.
    for (let k = 0; k < 6; k++) for (const y of [0, 1]) { corner.push(k / 5, y); seed.push(...s) }
    for (let k = 0; k < 5; k++) { const a = v + k * 2; index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((corner.length / 2) * 3), 3))
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4))
  g.setIndex(index)
  return [g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec2 aCorner;
      attribute vec4 aSeed;
      varying vec2 vAt;
      varying float vOwn, vThick;
      void main() {
        vec2 middle = carried(aSeed.xy, 7.0 + aSeed.z * 4.0);
        float long_ = 4.0 + aSeed.w * 6.0, high = 0.45 + aSeed.z * 0.95 + uGust * 0.8;
        vec2 p = middle + uWindDir * (aCorner.x - 0.5) * long_ + vec2(-uWindDir.y, uWindDir.x) * sin(aCorner.x * 3.0 + aSeed.w * 9.0 + uTime) * 0.35;
        float land = landAt(p);
        vec3 at = vec3(p.x, land + 0.04 + aCorner.y * high * (0.5 + aCorner.x * 0.7), p.y);
        // Leans over, so it still shows when you look along the wind.
        at.xz += vec2(-uWindDir.y, uWindDir.x) * aCorner.y * (aSeed.x - 0.5) * 1.6;
        vec2 from = p - uCenter.xz;
        float near = distance(at, cameraPosition);
        vThick = loose(land) * (0.22 + uGust * 0.78) * smoothstep(0.55 - uGust * 0.75, 0.75, aSeed.w * 0.6 + aSeed.y * 0.4 + 0.2) * (1.0 - smoothstep(15.0, 21.0, length(from))) * smoothstep(1.5, 4.5, near);
        // It flies on over an edge and is gone. Following the ground down a cliff would draw it out into streaks.
        vThick *= 1.0 - smoothstep(0.6, 1.6, abs(land - landAt(middle)));
        vAt = aCorner; vOwn = aSeed.x * 17.0 + aSeed.y * 5.0;
        // Every corner stays put, even the unseen ones, or a veil that's half gone would be pulled into a shard.
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSnowMap;
      uniform float uTime, uNight;
      uniform vec3 uHorizon;
      varying vec2 vAt;
      varying float vOwn, vThick;
      void main() {
        float torn = texture2D(uSnowMap, vec2(vAt.x * 0.55 - uTime * 0.35 + vOwn, vAt.y * 0.16 + vOwn * 0.7)).b * 0.6 + texture2D(uSnowMap, vec2(vAt.x * 1.3 - uTime * 0.6, vAt.y * 0.5 + vOwn)).b * 0.4;
        float body = smoothstep(0.0, 0.25, vAt.x) * smoothstep(1.0, 0.5, vAt.x) * (1.0 - vAt.y) * smoothstep(0.0, 0.12, vAt.y);
        float a = smoothstep(0.3, 0.56, torn) * body * vThick * 1.15;
        if (a < 0.006) discard;
        gl_FragColor = vec4(mix(uHorizon, vec3(0.93, 0.96, 1.0), 0.75) * (1.0 - uNight * 0.62), a);
        #include <colorspace_fragment>
      }`,
  })]
}

export function grains(count) {
  const rand = mulberry32(1913), g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, rand), 4))
  return [g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      ${HEAD}
      attribute vec4 aSeed;
      varying float vAlpha;
      void main() {
        vec2 p = carried(aSeed.xy, 8.0 + aSeed.z * 6.0);
        float land = landAt(p), hop = abs(sin(uTime * (1.5 + aSeed.w * 2.0) + aSeed.x * 40.0));
        // Most of it skips along just off the ground, and gusts lift the rest.
        vec3 at = vec3(p.x, land + 0.06 + hop * (0.12 + aSeed.w * aSeed.w * (0.5 + uGust * 2.0)), p.y);
        p += vec2(-uWindDir.y, uWindDir.x) * sin(uTime * 1.3 + aSeed.y * 30.0) * 0.3;
        vec4 view = viewMatrix * vec4(at, 1.0);
        vAlpha = loose(land) * (0.2 + uGust * 0.8) * (1.0 - smoothstep(15.0, 21.0, length(p - uCenter.xz))) * smoothstep(1.4, 3.5, -view.z) * (0.4 + aSeed.x * 0.6);
        gl_Position = vAlpha < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = clamp((0.022 + aSeed.w * 0.024) * uPixels / max(-view.z, 0.8), 1.6, 9.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vAlpha;
      void main() {
        float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * vAlpha;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vec3(0.97, 0.98, 1.0) * (1.0 - uNight * 0.45), a);
      }`,
  })]
}
