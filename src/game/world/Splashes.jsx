import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { isTouchDevice } from '../../lib/device'
import { player } from '../player/playerState'
import { arrival } from '../Arrival'
import { frames } from '../zones/bridges/frame'
import { CHIMNEY, PORCH_ROOF, ROOF } from '../zones/cabin/cabin'
import { env } from './environment'
import { heightAt, nearWalkway, waterLevelAt } from './heightfield'
import { LAMPS } from './lamps'
import { homes, HOUSE, insideHouse, PORCH } from './layout'
import { NOT_REFLECTED } from './mirror'
import { dryUnder, splashOn } from './rain'
import { world } from './uniforms'

// Drops landing: a little crown of water and a few droplets thrown out of it, gone in a fifth of a second. And
// drips, which are the same thing with a fall first. All of them are one instanced mesh, kept close to the camera.
// Code picks where and how big, once each. The shader does all the moving.
const MANY = isTouchDevice() ? 210 : 420, REACH = 14.5, LASTS = 0.21, DROPS = 5
const BURSTS = isTouchDevice() ? 600 : 1200 // landings looked for each second in the heaviest rain
const base = heightAt(HOUSE.x, HOUSE.z)

function shape() {
  const place = [], kind = [], index = []
  // The crown: a flared wall with a torn top. `kind` is 0 for it, then 1 to 5 for the droplets.
  const N = 10
  for (let i = 0; i < N; i++) for (const up of [0, 1]) { place.push(i / N, up, 0); kind.push(0) }
  for (let i = 0; i < N; i++) { const a = i * 2, b = ((i + 1) % N) * 2; index.push(a, b, a + 1, a + 1, b, b + 1) }
  for (let k = 1; k <= DROPS; k++) {
    const v = place.length / 3
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { place.push(x, y, 0); kind.push(k) }
    index.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3))
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1))
  g.setIndex(index)
  const at = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage), how = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 3).fill(-1), 3).setUsage(THREE.DynamicDrawUsage)
  g.setAttribute('aAt', at) // where, and when it lands
  g.setAttribute('aHow', how) // how big, a number of its own, and how far a drip falls first
  g.instanceCount = MANY
  return { g, at, how }
}

const material = () => new THREE.ShaderMaterial({
  uniforms: { uClock: { value: 0 }, uHorizon: world.uHorizon, uNight: world.uNight, uHeight: { value: 800 } },
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    uniform float uClock, uHeight;
    attribute float aKind;
    attribute vec4 aAt;
    attribute vec3 aHow;
    varying vec3 vBit;
    varying float vStrong;
    float r_(float n) { return fract(sin(n * 91.7 + aHow.y * 437.3) * 43758.5453); }
    void main() {
      float size = aHow.x, t = (uClock - aAt.w) / ${LASTS.toFixed(2)};
      vBit = vec3(position.xy, aKind); vStrong = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      if (size <= 0.0 || t > 1.0) return;
      vec3 at = aAt.xyz, right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      float far = distance(at, cameraPosition), pixel = far * 2.0 / (projectionMatrix[1][1] * uHeight);
      if (t < 0.0) {
        // Still falling: one stretched drop, from rest at the eave.
        float fall = sqrt(max(aHow.z, 0.0) * 2.0 / 9.8), since = fall + t * ${LASTS.toFixed(2)};
        if (aHow.z <= 0.0 || aKind != 1.0 || since < 0.0) return;
        float down = 4.9 * since * since, wide = max(0.0075, pixel * 0.7);
        at += vec3(0.0, aHow.z - down, 0.0) + right * position.x * wide + vec3(0.0, position.y * wide * (1.2 + since * 7.0), 0.0);
        vStrong = min(1.0, 0.0085 / (pixel * 0.7)) * 0.8;
      } else if (aKind < 0.5) {
        float a = position.x * 6.2832 + aHow.y * 6.0, up = position.y, high = sin(min(t * 1.25, 1.0) * 3.1416) * 0.044 * size, r = (0.011 + 0.031 * sqrt(t)) * size;
        high *= 0.35 + 1.05 * r_(floor(position.x * 10.0 + 0.5));
        at += vec3(cos(a), 0.0, sin(a)) * r * (1.0 + up * 0.45) + vec3(0.0, up * high + 0.004, 0.0);
        vStrong = (1.0 - t) * 0.75;
      } else {
        // Three to five droplets, thrown out and up and pulled back down.
        if (aKind > 3.5 + r_(3.0) * 2.4) return;
        float a = (aKind + r_(aKind)) * 1.2566, s = t * ${LASTS.toFixed(2)}, up = (0.75 + r_(aKind + 9.0) * 0.75) * sqrt(size), wide = max((0.0055 + 0.004 * r_(aKind + 5.0)) * size, pixel * 0.62);
        at += vec3(cos(a), 0.0, sin(a)) * (0.02 + s * (0.25 + 0.4 * r_(aKind + 2.0))) * size + vec3(0.0, max(up * s - 4.9 * s * s, 0.0) + 0.006, 0.0);
        at += right * position.x * wide + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * position.y * wide * 1.25;
        vStrong = (1.0 - t * t) * min(1.0, 0.0085 * size / (pixel * 0.62));
      }
      vStrong *= 1.0 - smoothstep(10.0, 15.0, far);
      gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uHorizon;
    uniform float uNight;
    varying vec3 vBit;
    varying float vStrong;
    void main() {
      float a;
      if (vBit.z < 0.5) a = (0.07 + 0.42 * smoothstep(0.55, 1.0, vBit.y)) * smoothstep(0.0, 0.3, vBit.y); // thin at the foot, bright along its lip
      else { float l = length(vBit.xy); a = smoothstep(1.0, 0.45, l) * 0.85; }
      a *= vStrong;
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(uHorizon, vec3(1.0), 0.45) * mix(1.0, 0.75, uNight), a);
      #include <colorspace_fragment>
    }`,
})

// Where water runs off: every hand's width along the eaves, and the rims of the lanterns. Each is [x, y, z].
const eaves = [[ROOF, 0.42], [PORCH_ROOF, 0.27]].flatMap(([roof, gap]) => [-1, 1].flatMap((side) => {
  const n = Math.floor((roof.x1 - roof.x0) / gap)
  return Array.from({ length: n }, (_, i) => { const p = roof.at(roof.x0 + (i + 0.5 + Math.sin(i * 7.3) * 0.3) * gap, roof.length, -0.03, side); return [HOUSE.x + p.x, base + p.y, HOUSE.z + p.z] })
}))
const rims = LAMPS.filter((l) => !l.bare).flatMap(({ head: [x, y, z], size }) => [0, 1, 2, 3].map((k) => { const a = k * 1.571 + x; return [x + Math.cos(a) * 0.15 * size, y + 0.17 * size, z + Math.sin(a) * 0.15 * size] }))
// The village's own roofs and awnings.
const homely = homes.flatMap((h) => (h.plan.drips ?? []).flatMap(([a, b, y, z]) => Array.from({ length: Math.floor((b - a) / 0.42) }, (_, i) => { const [x, zz] = h.at(a + (i + 0.5 + Math.sin(i * 7.3) * 0.3) * 0.42, z); return [x, heightAt(h.x, h.z) + y, zz] })))
const SOURCES = [...eaves, ...rims, ...homely]

// The cabin's roofs, as points for drops to land on.
function onRoof(roof) {
  const p = roof.at(roof.x0 + Math.random() * (roof.x1 - roof.x0), Math.random() * roof.length * 0.98, 0.1, Math.random() < 0.5 ? -1 : 1)
  return [HOUSE.x + p.x, base + p.y, HOUSE.z + p.z]
}
const steps = PORCH.steps

export default function Splashes({ rocks }) {
  const mesh = useRef(), parts = useMemo(() => ({ ...shape(), m: material() }), [])
  const state = useMemo(() => ({ next: 0, owed: 0, dripsOwed: 0, clock: 0, near: [], rocks: [], wait: 0, look: new THREE.Vector3() }), [])
  useEffect(() => () => { parts.g.dispose(); parts.m.dispose() }, [parts])

  useFrame(({ camera, gl }, rawDt) => {
    const dt = Math.min(Math.max(rawDt, 0), 0.1), s = state, rain = env.rain * (1 - env.seasonMix.winter), { at, how } = parts
    s.clock += dt
    parts.m.uniforms.uClock.value = s.clock
    parts.m.uniforms.uHeight.value = gl.domElement.height
    // Roofs and lamps go on dripping for a while after.
    const drips = player.indoors ? 0 : Math.max(rain * 1.1, env.wet > 0.35 ? (env.wet - 0.35) * 0.45 : 0) * (1 - env.seasonMix.winter)
    mesh.current.visible = rain > 0.02 || drips > 0.02
    if (!mesh.current.visible) return
    const eye = camera.position, { x: px, y: py, z: pz } = player.position
    let from = -1
    const put = (x, y, z, size, fall = 0) => {
      const i = s.next
      s.next = (i + 1) % MANY
      if (from < 0) from = i
      at.setXYZW(i, x, y, z, s.clock + (fall > 0 ? Math.sqrt((fall * 2) / 9.8) : Math.random() * 0.03))
      how.setXYZ(i, size, Math.random(), fall)
    }
    if ((s.wait -= dt) < 0) {
      s.wait = 0.5
      s.near = SOURCES.filter(([x, y, z]) => Math.hypot(x - eye.x, y - eye.y, z - eye.z) < REACH)
      s.rocks = rocks.filter((r) => Math.hypot(r.x - eye.x, r.z - eye.z) < REACH - 1)
    }
    if (!player.indoors) {
      s.owed += dt * BURSTS * rain ** 1.6
      camera.getWorldDirection(s.look)
      const facing = Math.atan2(s.look.z, s.look.x), house = Math.hypot(HOUSE.x - eye.x, HOUSE.z - eye.z) < REACH + 6
      for (let tries = Math.min(80, Math.floor(s.owed)); tries > 0; tries--) {
        s.owed--
        const luck = Math.random()
        if (luck < 0.035) { // his head, and his shoulders
          if (arrival.active || dryUnder(px, pz)) continue
          const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.72, low = luck < 0.008
          if (low) put(px + Math.cos(a) * 0.4, py + player.raise + 0.94, pz + Math.sin(a) * 0.12, 0.45)
          else put(px + Math.cos(a) * r * 0.47, py + player.raise + 1.37 + 0.385 * Math.sqrt(1 - r * r), pz + Math.sin(a) * r * 0.42, 0.55)
          continue
        }
        if (house && luck < 0.24) {
          if (luck < 0.2) { const p = onRoof(luck < 0.12 ? ROOF : PORCH_ROOF); if (Math.hypot(p[0] - HOUSE.x - CHIMNEY.x, p[2] - HOUSE.z - CHIMNEY.z) > 0.75) put(...p, 0.8) }
          else { const q = steps[luck < 0.22 ? 0 : 1]; put(HOUSE.x + HOUSE.halfW + q.from + 0.2 + Math.random() * (q.to - q.from - 0.2), base + q.top + 0.01, HOUSE.z + (Math.random() * 2 - 1) * q.half, 0.8) }
          continue
        }
        if (s.rocks.length && luck > 0.93) { // the crowns of boulders
          const r = s.rocks[Math.floor(Math.random() * s.rocks.length)], a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * 0.55
          put(r.x + Math.cos(a) * d * r.scale, r.y - 0.05 + r.scale * 0.72 * Math.sqrt(1 - d * d * 0.7), r.z + Math.sin(a) * d * r.scale, 0.7)
          continue
        }
        // Mostly in front of the camera, and more of them close by, where they can be made out.
        const a = facing + (Math.random() - 0.5) * 2.1, d = 1.2 + Math.random() ** 0.75 * (REACH - 1.5), x = eye.x + Math.cos(a) * d, z = eye.z + Math.sin(a) * d
        if (insideHouse(x, z)) continue
        const { walkway: w, t, gap } = nearWalkway(x, z), ground = heightAt(x, z), water = waterLevelAt(x, z)
        if (gap < 0 && t > 0 && t < 1) { const f = frames.find((q) => q.id === w.id); put(x, f.top(t * f.length) + 0.012, z, 0.8); continue }
        if (water > ground) { put(x, water + 0.02, z, 1); continue }
        const size = splashOn(x, z, env.pool)
        // Grass hides nearly all of it.
        if (size === 0 || (size < 0.2 && Math.random() > 0.12) || (size < 0.6 && Math.random() > 0.6)) continue
        put(x, ground + 0.012, z, size * (0.75 + Math.random() * 0.5))
      }
      s.dripsOwed += dt * drips * Math.min(26, s.near.length * 0.55)
      for (let k = Math.min(6, Math.floor(s.dripsOwed)); k > 0; k--) {
        s.dripsOwed--
        const [x, y, z] = s.near[Math.floor(Math.random() * s.near.length)], over = Math.abs(z - HOUSE.z) < PORCH_ROOF.half - 0.15 && x > HOUSE.x + HOUSE.halfW && x < HOUSE.x + HOUSE.halfW + 2.1
        // What runs off the big roof onto the porch's lands on its shingles.
        const floor = over && y > base + 3 ? base + PORCH_ROOF.ridge - Math.abs(z - HOUSE.z) * (PORCH_ROOF.sin / PORCH_ROOF.cos) + 0.1 : heightAt(x, z) + 0.012
        if (y - floor > 0.15) put(x, floor, z, 0.85, y - floor)
      }
      s.owed = Math.min(s.owed, 90); s.dripsOwed = Math.min(s.dripsOwed, 8)
    }
    if (from >= 0) at.needsUpdate = how.needsUpdate = true
  })
  if (import.meta.env.DEV) window.__splashes = parts // for checking where they land
  return <mesh ref={mesh} geometry={parts.g} material={parts.m} frustumCulled={false} renderOrder={4} layers={NOT_REFLECTED} />
}
