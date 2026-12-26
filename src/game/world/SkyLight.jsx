import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from './environment'
import { world } from './uniforms'

const SIZE = 64 // per face: plenty for soft light and the robot's blurry reflections
const CHECK_EVERY = 0.4 // seconds
const NOTICEABLE = 0.012

// An HDR version of the sky, used only to light things: cool overhead, brighter toward the
// horizon, a dark ground bounce, and a broad warm glow on the sun's side.
function buildSource() {
  const uniforms = {
    uSky: { value: env.sky }, uGround: { value: env.ground }, uHorizon: world.uHorizon,
    uSun: { value: env.light.color }, uDir: { value: env.light.dir }, uWarm: { value: 0 }, uMoon: world.uMoonDir, uNight: world.uNight, uCloud: world.uCloud,
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSky, uGround, uHorizon, uSun, uDir;
      uniform vec3 uMoon;
      uniform float uWarm, uNight, uCloud;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 above = mix(mix(uSky, uHorizon, 0.35), uSky, smoothstep(0.0, 0.45, d.y));
        vec3 c = mix(uGround, above, smoothstep(-0.12, 0.08, d.y));
        c += uSun * pow(max(dot(d, uDir), 0.0), 3.0) * uWarm;
        // At night: a small moon many times brighter than white, its halo, and the faint band of the
        // Milky Way. Too small to add much light, but smooth surfaces get something to reflect.
        float moon = max(dot(d, uMoon), 0.0), clear = uNight * (1.0 - uCloud * 0.85);
        c += vec3(0.62, 0.76, 1.0) * (smoothstep(0.985, 0.995, moon) * 14.0 + pow(moon, 24.0) * 0.5) * clear;
        float band = dot(d, normalize(vec3(0.55, 0.35, -0.76)));
        c += vec3(0.16, 0.18, 0.3) * exp(-band * band * 14.0) * smoothstep(0.0, 0.3, d.y) * clear;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const scene = new THREE.Scene()
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), material))
  return { scene, uniforms, material }
}

// Lights every surface from the live sky, so shade is tinted by what it faces. It's re-baked
// only when the sky has visibly changed, not every frame.
export default function SkyLight() {
  const gl = useThree((s) => s.gl)
  const main = useThree((s) => s.scene)
  const baked = useRef({ wait: 0, stamp: null })
  const rig = useMemo(() => {
    const source = buildSource()
    const cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false })
    return { ...source, cube, camera: new THREE.CubeCamera(0.1, 10, cube), pmrem: new THREE.PMREMGenerator(gl), target: null }
  }, [gl])

  useEffect(() => () => {
    main.environment = null
    rig.target?.dispose()
    // Forgotten as well as freed, so it bakes afresh if React brings this straight back.
    rig.target = null
    baked.current.stamp = null
    rig.cube.dispose()
    rig.pmrem.dispose()
    rig.material.dispose()
  }, [main, rig])

  useFrame((_, dt) => {
    const b = baked.current
    b.wait -= dt
    if (rig.target && b.wait > 0) return
    b.wait = CHECK_EVERY
    rig.uniforms.uWarm.value = 0.5 * env.sunUp * (1 - env.cloud * 0.9)

    const { sky, ground, light } = env, h = world.uHorizon.value
    const stamp = [sky.r, sky.g, sky.b, ground.r, ground.g, ground.b, h.r, h.g, h.b, light.dir.x, light.dir.y, light.dir.z, rig.uniforms.uWarm.value]
    if (b.stamp && stamp.every((v, i) => Math.abs(v - b.stamp[i]) < NOTICEABLE)) return
    b.stamp = stamp

    rig.camera.update(gl, rig.scene)
    rig.target = rig.pmrem.fromCubemap(rig.cube.texture, rig.target)
    main.environment = rig.target.texture
  }, -1)

  return null
}
