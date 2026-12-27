import * as THREE from 'three'
import { env } from '../../world/environment'
import { coverUniforms, LAND_GLSL } from '../../world/snowCover'
import { snowMap } from '../../world/textures'
import { world } from '../../world/uniforms'

// The lighthouse's light, seen by what drifts through it. Clear air shows a faint beam, and mist,
// snow and rain fill it in. It leaves the lens bright, spreads, and is gone before it ends.
const LONG = 74, WIDE = [0.34, 7.2]
export const beamPower = { value: 0 }, turned = { value: new THREE.Vector2(1, 0) }

export function beamGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 40, 24, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0), p = g.attributes.position, n = []
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) ** 1.6, r = WIDE[0] + (WIDE[1] - WIDE[0]) * t, y = p.getY(i), z = p.getZ(i)
    p.setXYZ(i, t * LONG, y * r, z * r)
    n.push(0, y, z)
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  return g
}
export const beamMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  uniforms: { uPower: beamPower, uTime: world.uTime, uWindDir: world.uWindDir, uLand: coverUniforms.uLand, ...snowMap },
  vertexShader: /* glsl */ `
    varying vec3 vWorld, vN, vAxis;
    varying float vFar;
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      vWorld = at.xyz;
      vN = mat3(modelMatrix) * normal;
      vAxis = mat3(modelMatrix) * vec3(1.0, 0.0, 0.0);
      vFar = position.x / ${LONG.toFixed(1)};
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uPower, uTime;
    uniform vec2 uWindDir;
    uniform sampler2D uSnowMap;
    varying vec3 vWorld, vN, vAxis;
    varying float vFar;
    ${LAND_GLSL}
    void main() {
      vec3 eye = normalize(cameraPosition - vWorld), axis = normalize(vAxis);
      // How far across the beam you're looking, so it's fullest through the middle and has no edge.
      vec3 across = eye - axis * dot(eye, axis);
      float through = abs(dot(normalize(vN), across / max(length(across), 0.05)));
      float soft = through * through * (0.35 + 0.65 * through) * smoothstep(0.02, 0.35, length(across));
      float along = clamp(vFar, 0.0, 1.0), fade = pow(1.0 - along, 2.4) / (1.0 + along * 7.0) * smoothstep(0.0, 0.012, along);
      vec2 drift = uWindDir * uTime * 0.012;
      float mist = texture2D(uSnowMap, vWorld.xz * 0.021 + vWorld.y * 0.017 + drift).b * 0.65 + texture2D(uSnowMap, vWorld.zx * 0.06 + vWorld.y * 0.05 - drift * 2.0).b * 0.35;
      float clear_ = smoothstep(0.2, 4.0, vWorld.y - landAt(vWorld.xz)) * smoothstep(0.5, 9.0, distance(vWorld, cameraPosition));
      float a = uPower * soft * fade * (0.35 + 0.65 * smoothstep(0.2, 0.7, mist)) * clear_;
      gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36), vec3(0.95, 0.82, 0.66), smoothstep(0.0, 0.4, vFar)) * a, 1.0);
      #include <colorspace_fragment>
    }`,
})

// The lens glows from inside, banded by its prisms, and flashes as a beam sweeps across you.
export const lensMaterial = new THREE.ShaderMaterial({
  uniforms: { uPower: beamPower, uDark: { value: 0 }, uTurned: turned, uHorizon: world.uHorizon },
  vertexShader: /* glsl */ `
    varying vec3 vWorld, vN;
    varying float vHigh;
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      vWorld = at.xyz;
      vHigh = position.y;
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uDark;
    uniform vec2 uTurned;
    uniform vec3 uHorizon;
    varying vec3 vWorld, vN;
    varying float vHigh;
    void main() {
      vec3 eye = normalize(cameraPosition - vWorld), n = normalize(vN);
      float facing = clamp(dot(n, eye), 0.0, 1.0), aimed = pow(abs(dot(eye.xz / max(length(eye.xz), 0.01), uTurned)), 40.0);
      // Each prism bends a slice of the flame toward you, brightest near the middle.
      float slice = 0.5 + 0.5 * cos(vHigh * 60.0 + facing * 7.0), middle = exp(-vHigh * vHigh * 7.0) * pow(facing, 1.6);
      vec3 warm = mix(vec3(0.85, 0.34, 0.07), vec3(1.0, 0.8, 0.46), clamp(middle * 0.9 + aimed * 0.7, 0.0, 1.0));
      vec3 c = warm * (0.2 + slice * 0.3 + middle * 0.6 + aimed * 0.7) * (0.12 + 0.88 * uDark);
      c += mix(uHorizon, vec3(0.7, 0.85, 0.88), 0.4) * (0.1 + 0.55 * pow(1.0 - facing, 3.0) + slice * 0.14) * (1.0 - uDark * 0.85);
      gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
      #include <colorspace_fragment>
    }`,
})

export function updateBeam(angle) {
  // It runs after dark and in thick weather. The thicker the air, the more there is to see.
  const on = Math.max(THREE.MathUtils.smoothstep(env.dark, 0.25, 0.6), THREE.MathUtils.smoothstep(env.fog, 0.35, 0.6)), night = 0.35 + 0.65 * env.dark
  beamPower.value = on * night * (0.2 + env.fog * 0.6 + env.rain * 0.12 + env.seasonMix.winter * 0.1)
  lensMaterial.uniforms.uDark.value = on
  turned.value.set(Math.cos(angle), -Math.sin(angle))
}
