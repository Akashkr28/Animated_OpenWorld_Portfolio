import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { distToPath, distToRiver, distToZone, heightAt, mulberry32, openGround, slopeAt } from '../world/heightfield'
import { HOUSE, insideHouse, nearSocial, porchHeight } from '../world/layout'
import { env } from '../world/environment'
import { CAMP_GLSL, campfire } from '../world/campfire'
import { fullCover } from '../world/snowCover'
import { addSway, SEASON_GLSL, world } from '../world/uniforms'
import { AO_LAYER, surfaces, WOOD } from '../world/textures'
import { Mesher } from './cabin/Mesher'
import { snow, timber } from './cabin/materials'
import { buildCap } from './cabin/snow'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const TAU = Math.PI * 2
const base = heightAt(HOUSE.x, HOUSE.z)

// ---- Rocks ---------------------------------------------------------------------------------

// Boulders with worn faces, textured with the same stone as the cabin's footings.
export function boulder(seed, detail = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, rand = mulberry32(seed), v = V()
  const cuts = Array.from({ length: 9 }, () => ({ n: V(rand() - 0.5, rand() - 0.35, rand() - 0.5).normalize(), d: 0.62 + rand() * 0.26 }))
  const waves = Array.from({ length: 4 }, () => [V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(5), rand() * 6])
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    // Slicing planes off a ball leaves the flat, angular faces of split rock.
    for (const { n, d } of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over * 0.92) }
    v.multiplyScalar(1 + waves.reduce((s, [k, q]) => s + Math.sin(v.dot(k) + q), 0) * 0.018)
    p.setXYZ(i, v.x * 1.15, v.y * 0.8, v.z * 0.95)
  }
  g.computeVertexNormals()
  return g
}

export const rockGeometries = [boulder(3), boulder(14), boulder(27)]
export const rockMaterial = new THREE.MeshStandardMaterial({ color: '#8c867c', roughness: 0.9 })
rockMaterial.customProgramCacheKey = () => 'boulder'
rockMaterial.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, surfaces, campfire, { uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uWet: world.uWet })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aLevel;\nvarying vec3 vRock, vRockN;\nvarying float vSea, vLevel;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vRock = position;
      vRockN = normal;
      vSea = 0.0;
      vLevel = aLevel; // the water it stands in: the sea, unless told otherwise
      #ifdef USE_INSTANCING
        vRock = position * length(instanceMatrix[0].xyz) + instanceMatrix[3].xyz * 0.37;
        vSea = step(instanceMatrix[3].y, aLevel + 0.05);
      #endif`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform highp sampler2DArray uSurfColor, uSurfDetail;
      varying vec3 vRock, vRockN;
      varying float vSea, vLevel;
      uniform float uWet;
      vec3 stoneData;
      ${SEASON_GLSL}
      ${CAMP_GLSL}`)
    .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * campLight(seasonWorldPos(-vViewPosition), seasonWorldNormal(normal));
      #include <opaque_fragment>`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 facing_ = abs(vRockN);
      vec2 on = facing_.y > max(facing_.x, facing_.z) ? vRock.xz : facing_.x > facing_.z ? vRock.zy : vRock.xy;
      stoneData = texture(uSurfDetail, vec3(on / 1.3, 2.0)).rgb;
      diffuseColor.rgb *= texture(uSurfColor, vec3(on / 1.3, 2.0)).rgb / 0.4 * texture(uSurfDetail, vec3(on / 1.3, ${AO_LAYER}.0)).b;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + vec3((stoneData.rg - 0.5) * 1.5, 0.0));
      vec3 rockUp = seasonWorldNormal(normal);
      // Snow lodges on every ledge and leaves the faces bare.
      float ledge = snowAt(seasonWorldPos(-vViewPosition).y) * smoothstep(0.5, 0.62, rockUp.y + (stoneData.b - 0.5) * 0.5);
      // Boulders in the sea are black with wet as high as it splashes, and weedy at the waterline.
      float seaY = seasonWorldPos(-vViewPosition).y - vLevel + (stoneData.b - 0.5) * 0.25, splashed = vSea * (1.0 - smoothstep(0.12, 0.42, seaY));
      ledge *= 1.0 - splashed;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.31, 0.34), splashed);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.07, 0.03), vSea * (1.0 - smoothstep(-0.02, 0.13, seaY)) * 0.6);
      roughnessFactor = mix(roughnessFactor, 0.22, splashed);
      float rained = uWet * (1.0 - uSnow) * smoothstep(-0.5, 0.4, rockUp.y);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.52, 0.51, 0.5), rained);
      roughnessFactor = mix(roughnessFactor, 0.27, rained * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.83, 0.92), ledge * 0.95);`)
}

// ---- Dry grass and twigs -------------------------------------------------------------------

// A clump of dead stems, some snapped over, a few still carrying seed heads.
function dryClump(seed) {
  const rand = mulberry32(seed), positions = [], normals = [], colors = [], index = []
  const straw = new THREE.Color('#c9a56a'), root = new THREE.Color('#6b5233'), c = new THREE.Color()
  for (let b = 0; b < 26; b++) {
    const a = rand() * TAU, r = Math.sqrt(rand()) * 0.16, tall = 0.45 + rand() * 0.5, lean = 0.1 + rand() * 0.42, w = 0.011 + rand() * 0.008
    const out = V(Math.cos(a), 0, Math.sin(a)), side = V(-out.z, 0, out.x).applyAxisAngle(V(0, 1, 0), rand() * 2), foot = out.clone().multiplyScalar(r)
    const snapped = rand() < 0.25, start = positions.length / 3
    for (let k = 0; k <= 3; k++) {
      const t = k / 3, bent = snapped && t > 0.5 ? (t - 0.5) * 1.5 : 0
      const p = foot.clone().addScaledVector(out, lean * tall * t * t + bent * tall * 0.6).add(V(0, tall * (t - bent * 0.75), 0))
      c.copy(root).lerp(straw, t * 0.9 + rand() * 0.15)
      for (const e of [-1, 1]) {
        positions.push(...p.clone().addScaledVector(side, e * w * (1 - t * 0.75)).toArray())
        normals.push(out.x * 0.4, 0.9, out.z * 0.4)
        colors.push(c.r, c.g, c.b)
      }
      if (k) index.push(start + k * 2 - 2, start + k * 2 - 1, start + k * 2, start + k * 2 - 1, start + k * 2 + 1, start + k * 2)
    }
    if (b % 5 === 0 && !snapped) {
      const tip = V(positions.at(-3), positions.at(-2), positions.at(-1)), i = positions.length / 3
      for (const [x, y] of [[0, -0.05], [0.017, 0.02], [0, 0.1], [-0.017, 0.02]]) {
        positions.push(tip.x + side.x * x, tip.y + y, tip.z + side.z * x)
        normals.push(out.x * 0.4, 0.9, out.z * 0.4)
        colors.push(0.42, 0.27, 0.13)
      }
      index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  return g
}

// A fallen twig: a crooked stem with a few side shoots.
function twig(seed) {
  const rand = mulberry32(seed), parts = []
  const stick = (from, dir, length, radius, depth) => {
    const points = [from]
    for (let k = 1; k <= 3; k++) points.push(points[k - 1].clone().addScaledVector(dir.clone().add(V((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.25, (rand() - 0.5) * 0.5)).normalize(), length / 3))
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 4, radius, 5, false))
    if (depth) for (let k = 1; k < 4; k++) if (rand() < 0.75) stick(points[k], dir.clone().applyAxisAngle(V(0, 1, 0), (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.5)).add(V(0, rand() * 0.35, 0)).normalize(), length * (0.35 + rand() * 0.2), radius * 0.55, depth - 1)
  }
  stick(V(-0.35, 0.02, 0), V(1, 0.08, 0), 0.85, 0.02, 1)
  return mergeGeometries(parts)
}

function Scattered({ geometry, material, items, castShadow = true, winterOnly = false }) {
  const mesh = useRef()
  const settled = useRef(0)
  // `lift` is how far the snow holds something up, so it sinks to the ground as the snow melts.
  const settle = (winter) => {
    const o = new THREE.Object3D()
    settled.current = winter
    items.forEach((it, i) => {
      o.position.set(it.x, it.y + it.lift * winter, it.z)
      o.rotation.set(it.tilt ?? 0, it.rot, it.roll ?? 0)
      o.scale.set(it.scale, it.scale * (it.tall ?? 1), it.scale)
      o.updateMatrix()
      mesh.current.setMatrixAt(i, o.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  }
  useLayoutEffect(() => {
    const c = new THREE.Color()
    items.forEach((it, i) => mesh.current.setColorAt(i, c.setScalar(it.tint ?? 1)))
    mesh.current.instanceColor.needsUpdate = true
    settle(env.seasonMix.winter)
    mesh.current.computeBoundingSphere()
    mesh.current.boundingSphere.radius += 1
  }, [items]) // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(() => {
    const { winter, autumn } = env.seasonMix
    if (Math.abs(winter - settled.current) > 0.02) settle(winter)
    if (winterOnly) mesh.current.visible = winter + autumn > 0.4
  })
  return <instancedMesh ref={mesh} args={[geometry, material, items.length]} castShadow={castShadow} receiveShadow />
}

// ---- Fence ---------------------------------------------------------------------------------

// A split-rail fence round the yard, in house coordinates, with a wide opening where the path comes
// in. Each run is a list of post positions.
const RUNS = [
  [[3.5, -11.6], [6.1, -11.8], [8.7, -11.3], [11, -10], [12.5, -7.8], [13.2, -5.3], [13.3, -2.8]],
  [[12.6, 5.3], [12.4, 7.8], [11.3, 10.1], [9.2, 11.7], [6.7, 12.4], [4.1, 12.5], [1.5, 12.2], [-1.1, 12.1]],
]
const WEATHERED = '#b39c86', POST = '#9d8871'

function buildFence() {
  const rand = mulberry32(88), m = new Mesher(71), caps = [], spans = []
  m.surfaceOf = () => [WOOD, 0]
  const ground = (x, z) => heightAt(HOUSE.x + x, HOUSE.z + z) - base
  for (const run of RUNS) {
    const posts = run.map(([x, z], i) => {
      const y = ground(x, z), tilt = [(rand() - 0.5) * 0.12, rand() * 3, (rand() - 0.5) * 0.12], tall = 1.42 + rand() * 0.16
      m.box([0.17, tall + 0.3, 0.16], [x, y + tall / 2 - 0.15, z], POST, { bevel: 0.03, wobble: 0.018, turn: tilt })
      caps.push({ at: [x + tilt[2] * -tall * 0.5, y + tall - 0.005, z + tilt[0] * tall * 0.5], size: [0.24, 0.23], depth: 0.11 + rand() * 0.05, turn: tilt[1], pitch: 0, seed: 200 + caps.length })
      return { x, y, z, i }
    })
    posts.slice(1).forEach((b, i) => {
      const a = posts[i], length = Math.hypot(b.x - a.x, b.z - a.z), turn = -Math.atan2(b.z - a.z, b.x - a.x)
      const fallen = run === RUNS[0] && i === 2
      ;[0.55, 1.05].forEach((h, r) => {
        // One rail has slipped at one end.
        const slip = fallen && r ? -0.62 : (rand() - 0.5) * 0.09, dy = b.y - a.y + slip
        const pitch = Math.atan2(dy, length), at = [(a.x + b.x) / 2, (a.y + b.y) / 2 + h + slip / 2, (a.z + b.z) / 2]
        const frame = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, turn, pitch, 'YXZ')).setPosition(...at)
        m.at(frame, () => m.box([length + 0.34, 0.13 + rand() * 0.03, 0.075], [0, 0, (r ? 1 : -1) * 0.03], WEATHERED, { bevel: 0.022, wobble: 0.02, turn: [(rand() - 0.5) * 0.3, 0, 0] }))
        caps.push({ frame, at: [0, 0.075, (r ? 1 : -1) * 0.03], size: [length * (0.78 + rand() * 0.2), 0.15], depth: 0.11 + rand() * 0.05, seed: 300 + caps.length })
      })
      spans.push({ position: [(a.x + b.x) / 2, (a.y + b.y) / 2 + 0.7, (a.z + b.z) / 2], turn, length })
    })
  }
  return { wood: m.geometry(), caps: buildCap(caps), spans }
}

// Everything lying about in the snow round the cabin, and more thinly across the island.
export default function Yard({ detail }) {
  const { fence, rocks, grass, twigs, geometry, straw, bark } = useMemo(() => {
    const rand = mulberry32(515), near = (r0, r1) => {
      const a = rand() * TAU, r = r0 + Math.sqrt(rand()) * (r1 - r0)
      return [HOUSE.x + Math.cos(a) * r, HOUSE.z + Math.sin(a) * r]
    }
    const free = (x, z, gap) => distToPath(x, z) > 1.9 + gap && !insideHouse(x, z, 0.9 + gap) && !porchHeight(x - 0.4, z) && !nearSocial(x, z, 0.5)
      && distToRiver(x, z) > 1 && heightAt(x, z) > 0.9 && openGround(x, z) > 0.4 && Math.hypot(x, z - 16) > 12 && Math.hypot(x - 37, z - 1) > 14
    const place = (count, r0, r1, gap, make) => {
      const items = []
      for (let k = 0; k < count * 12 && items.length < count; k++) {
        const [x, z] = near(r0, r1)
        if (free(x, z, gap) && slopeAt(x, z) < 0.6) items.push(make(x, z, heightAt(x, z)))
      }
      return items
    }
    // Sunk to a level where most of each stone is under, and the top breaks the surface.
    const rock = (small, big) => (x, z, y) => {
      const scale = small + rand() ** 2 * (big - small)
      return { x, z, y: y + scale * (0.02 + rand() * 0.22), lift: fullCover(x, z, y) * 0.75, scale, rot: rand() * 6, tilt: (rand() - 0.5) * 0.4, roll: (rand() - 0.5) * 0.4, tint: 0.8 + rand() * 0.35 }
    }
    const stones = [...place(34, 6.5, 21, 0.2, rock(0.14, 0.46)), ...place(detail ? 60 : 25, 20, 62, 0.4, rock(0.2, 0.7))]
    const stem = (x, z, y) => ({ x, z, y: y - 0.02, lift: fullCover(x, z, y) * 0.5, scale: 0.8 + rand() * 0.6, tall: 0.8 + rand() * 0.5, rot: rand() * 6, tint: 0.75 + rand() * 0.4 })
    const clumps = []
    for (const run of RUNS) run.forEach(([x, z]) => {
      for (let k = 0; k < 3; k++) if (rand() < 0.8) { const a = x + HOUSE.x + (rand() - 0.5) * 1.3, b = z + HOUSE.z + (rand() - 0.5) * 1.3; clumps.push(stem(a, b, heightAt(a, b))) }
    })
    // Grass grows in company, so each spot gets a handful.
    for (const c of place(detail ? 46 : 18, 7, 48, 0.3, (x, z) => ({ x, z }))) {
      const n = 2 + Math.floor(rand() * 4)
      for (let k = 0; k < n; k++) {
        const x = c.x + (rand() - 0.5) * 1.8, z = c.z + (rand() - 0.5) * 1.8
        if (free(x, z, 0)) clumps.push(stem(x, z, heightAt(x, z)))
      }
    }
    const lying = place(detail ? 70 : 30, 5.5, 34, -0.7, (x, z, y) => ({ x, z, y: y + 0.01, lift: Math.max(0.01, fullCover(x, z, y) - 0.015), scale: 0.35 + rand() ** 2 * 0.6, rot: rand() * 6, tint: 0.7 + rand() * 0.5 }))
    const straw = addSway(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), 0.35)
    const group = (items, n) => Array.from({ length: n }, (_, i) => items.filter((_, k) => k % n === i))
    return {
      fence: buildFence(), rocks: group(stones, 3), grass: group(clumps, 2), twigs: group(lying, 2), straw,
      geometry: { grass: [dryClump(1), dryClump(2)], twig: [twig(4), twig(9)] },
      bark: new THREE.MeshStandardMaterial({ color: '#7a614c', roughness: 0.95 }),
    }
  }, [detail])

  const caps = useRef()
  useFrame(() => { caps.current.visible = env.seasonMix.winter > 0.02 })
  return (
    <>
      {rocks.map((items, i) => <Scattered key={i} geometry={rockGeometries[i]} material={rockMaterial} items={items} />)}
      {grass.map((items, i) => <Scattered key={i} geometry={geometry.grass[i]} material={straw} items={items} winterOnly />)}
      {twigs.map((items, i) => <Scattered key={i} geometry={geometry.twig[i]} material={bark} items={items} />)}
      <group position={[HOUSE.x, base, HOUSE.z]}>
        <mesh geometry={fence.wood} material={timber} castShadow receiveShadow />
        <mesh ref={caps} geometry={fence.caps} material={snow} castShadow receiveShadow />
      </group>
      <RigidBody type="fixed" colliders={false} position={[HOUSE.x, base, HOUSE.z]}>
        {fence.spans.map(({ position, turn, length }) => <CuboidCollider key={position.join()} args={[length / 2 + 0.1, 0.8, 0.1]} position={position} rotation={[0, turn, 0]} />)}
      </RigidBody>
    </>
  )
}
