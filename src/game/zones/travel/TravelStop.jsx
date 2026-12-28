import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { zoneText } from '../../../data/portfolio'
import { isTouchDevice } from '../../../lib/device'
import { paintRobot } from '../../player/paint'
import { env } from '../../world/environment'
import { shaped } from '../../world/glow'
import { heightAt, mulberry32 } from '../../world/heightfield'
import { homes, ZONES } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { blade, seasonal } from '../../world/SeasonLife'
import Keeper from '../village/Keeper'
import { Home } from '../village/Village'
import ZoneMarker from '../ZoneMarker'
import { buildTravelStop } from './office'

// Kaanha Travels, beside the road to the pier. It's loaded on its own, once the island is up (see LazyTravelStop.jsx).
const home = homes.find((h) => h.id === 'kaanha')

// Light standing in the air ahead of a headlight, thicker in rain and fog. Seen from any side, it has no edge.
const LONG = 5.2
function shafts(beams) {
  const p = [], at = [], way = [], index = []
  beams.forEach((b, i) => { for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(x, y, 0); at.push(...b.at.toArray()); way.push(...b.way.toArray()) } index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3) })
  const g = new THREE.BufferGeometry().setIndex(index)
  for (const [name, list] of [['position', p], ['aAt', at], ['aWay', way]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3))
  return g
}
const shaftMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uStrength: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    attribute vec3 aAt, aWay;
    varying vec2 vAt;
    varying float vSide;
    void main() {
      vAt = position.xy;
      vec3 from = (modelMatrix * vec4(aAt, 1.0)).xyz, way = normalize(mat3(modelMatrix) * aWay), mid = from + way * position.y * ${LONG.toFixed(1)};
      vec3 eye = normalize(cameraPosition - mid), across = cross(way, eye);
      vSide = length(across); // looking straight down it, there's no length to see
      mid += across / max(vSide, 0.05) * position.x * mix(0.1, 1.05, position.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(mid, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uStrength;
    varying vec2 vAt;
    varying float vSide;
    void main() {
      float y = clamp(vAt.y, 0.0, 1.0), a = exp(-vAt.x * vAt.x * 5.0) * smoothstep(1.0, 0.7, abs(vAt.x)) * pow(1.0 - y, 2.0) * smoothstep(0.0, 0.04, y) * smoothstep(0.15, 0.6, vSide);
      gl_FragColor = vec4(vec3(1.0, 0.83, 0.55) * a * uStrength, 1.0);
      #include <colorspace_fragment>
    }`,
})

const LENS_DAY = new THREE.Color('#8f9ca3'), LENS_LIT = new THREE.Color('#fff0cc'), TAIL_DAY = new THREE.Color('#7d1712'), TAIL_LIT = new THREE.Color('#ff3524')
const LEAVES = ['#c8641f', '#d98a2b', '#a8421c', '#e0a83a', '#8f4a22']

// Whatever changes there: the paint and its weather, the headlights after dark, and the leaves in autumn.
function Live({ parts }) {
  const fallen = useRef(), beams = useRef()
  const made = useMemo(() => {
    const weather = { uRestAt: { value: new THREE.Matrix4() }, uPower: { value: 0 }, uFill: { value: 0 }, uBeads: { value: 0 }, uChill: { value: 0 }, uInside: { value: new THREE.Vector3(0, -99, 0) } }
    // Leaves lie on the vehicles and the awning, and are blown up against everything on the ground.
    const rand = mulberry32(3301), dummy = new THREE.Object3D(), at = [...parts.leaves], floor = heightAt(home.x, home.z)
    for (let i = 0; i < (isTouchDevice() ? 45 : 130); i++) {
      const [x, z] = i % 3 ? [-7.6 + rand() * 15, 2.2 + rand() * 6.5] : [(rand() - 0.5) * 7, 2.15 + rand() * 0.8], [wx, wz] = home.at(x, z)
      at.push(new THREE.Vector3(x, heightAt(wx, wz) - floor + 0.035, z))
    }
    const matrices = at.map((p) => { dummy.position.copy(p); dummy.rotation.set((rand() - 0.5) * 0.5, rand() * 6.28, (rand() - 0.5) * 0.5); dummy.scale.setScalar(0.055 + rand() * 0.04); dummy.updateMatrix(); return dummy.matrix.clone() })
    return {
      weather, matrices, paint: paintRobot(null, { vehicle: weather }), lens: shaped(new THREE.MeshBasicMaterial()), tails: shaped(new THREE.MeshBasicMaterial()),
      shaft: shaftMaterial(), light: shafts(parts.beams), leaf: blade(false), litter: seasonal(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), 'uAutumn'),
    }
  }, [parts])
  useEffect(() => {
    const color = new THREE.Color()
    made.matrices.forEach((m, i) => { fallen.current.setMatrixAt(i, m); fallen.current.setColorAt(i, color.set(LEAVES[i % LEAVES.length])) })
    fallen.current.instanceMatrix.needsUpdate = fallen.current.instanceColor.needsUpdate = true
    return () => [made.paint, made.lens, made.tails, made.shaft, made.light, made.leaf, made.litter, parts.paint, parts.lens, parts.tails].forEach((p) => p.dispose())
  }, [made, parts])
  useFrame(() => {
    const { weather } = made, winter = env.seasonMix.winter, on = THREE.MathUtils.smoothstep(env.dark, 0.25, 0.6)
    weather.uBeads.value = env.wet * (1 - winter)
    weather.uChill.value = winter
    weather.uFill.value = env.dark * 0.05
    made.lens.color.lerpColors(LENS_DAY, LENS_LIT, on)
    made.tails.color.lerpColors(TAIL_DAY, TAIL_LIT, on * 0.8)
    made.shaft.uniforms.uStrength.value = on * (0.2 + env.rain * 0.22 + env.murk * 0.2)
    beams.current.visible = on > 0.01
    fallen.current.visible = env.seasonMix.autumn > 0.04
  })
  return (
    <>
      <mesh geometry={parts.paint} material={made.paint} castShadow receiveShadow />
      <mesh geometry={parts.lens} material={made.lens} />
      <mesh geometry={parts.tails} material={made.tails} />
      <mesh ref={beams} geometry={made.light} material={made.shaft} renderOrder={4} frustumCulled={false} layers={NOT_REFLECTED} />
      <instancedMesh ref={fallen} args={[made.leaf, made.litter, made.matrices.length]} frustumCulled={false} receiveShadow />
    </>
  )
}

// Built a few milliseconds at a time before it's shown. Coming back from the classic view it's simply built again.
let ready = null
export async function prepare() {
  const steps = buildTravelStop(home)
  for (;;) {
    const from = performance.now()
    let step
    do { step = steps.next() } while (!step.done && performance.now() - from < 5)
    if (step.done) { ready = step.value; return }
    await new Promise(requestAnimationFrame)
  }
}
function build() {
  if (ready) { const parts = ready; ready = null; return parts }
  const steps = buildTravelStop(home)
  for (;;) { const step = steps.next(); if (step.done) return step.value }
}

const model = { build, Live }
export default function TravelStop() {
  return (
    <>
      <ZoneMarker zone={{ ...ZONES.kaanha, x: home.x, z: home.z }} label={zoneText.kaanha.label} height={8} base={4.2} />
      <Home home={home} model={model} />
      <Keeper home={home} />
    </>
  )
}
