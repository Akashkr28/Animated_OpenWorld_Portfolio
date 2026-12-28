import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { player } from '../player/playerState'
import { distToEdge, distToPath, distToRiver, heightAt, mulberry32, nearWalkway, slopeAt } from './heightfield'
import { insideHouse, nearSocial, porchHeight } from './layout'
import { env } from './environment'
import { world } from './uniforms'

// The small things that come and go with the year: petals under the blossom, butterflies, piles of
// leaves to run through, and mushrooms.
const dummy = new THREE.Object3D(), color = new THREE.Color()
const open = (x, z) => heightAt(x, z) > 0.75 && slopeAt(x, z) < 0.6 && distToRiver(x, z) > 0.8 && nearWalkway(x, z).gap > 0.4 && !insideHouse(x, z, 0.4) && porchHeight(x, z) === 0

// Grows its instances with a season, so nothing pops in or out as the year turns.
export function seasonal(material, uniform, extra) {
  material.customProgramCacheKey = () => `seasonal-${extra ? extra.key : uniform}`
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uHere = world[uniform]
    Object.assign(shader.uniforms, extra?.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uHere;\n${extra?.head ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed *= smoothstep(0.05, 0.85, uHere - fract(instanceMatrix[3].x * 3.7) * 0.12);\n${extra?.move ?? ''}`)
  }
  return material
}
// A leaf or petal: pointed or round, folded along its middle so it never lies perfectly flat.
export function blade(round) {
  const g = new THREE.BufferGeometry(), w = round ? 0.8 : 0.58
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, w, 0.26, round ? 0.1 : -0.1, 0, 0.06, 0, -w, 0.26, round ? 0.1 : -0.1, 0, 0.16, round ? 0.8 : 1], 3))
  g.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4])
  g.computeVertexNormals()
  return g
}

// ---- Petals --------------------------------------------------------------------------------

function Petals({ blossoms, dense }) {
  const mesh = useRef()
  const parts = useMemo(() => {
    const rand = mulberry32(211), items = []
    for (const tree of blossoms) for (let i = 0; i < (dense ? 95 : 30); i++) {
      const a = rand() * 6.283, r = rand() ** 0.6 * 4.6 * tree.scale, x = tree.x + Math.cos(a) * r, z = tree.z + Math.sin(a) * r
      if (open(x, z)) items.push([x, heightAt(x, z) + 0.02, z, rand])
    }
    const matrices = items.map(([x, y, z]) => {
      dummy.position.set(x, y, z)
      dummy.rotation.set((rand() - 0.5) * 0.6, rand() * 6.28, (rand() - 0.5) * 0.6)
      dummy.scale.setScalar(0.05 + rand() * 0.04)
      dummy.updateMatrix()
      return dummy.matrix.clone()
    })
    return { matrices, geometry: blade(true), material: seasonal(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), 'uSpring') }
  }, [blossoms, dense])
  useEffect(() => {
    const rand = mulberry32(5)
    parts.matrices.forEach((m, i) => { mesh.current.setMatrixAt(i, m); mesh.current.setColorAt(i, color.set('#ffd0de').lerp(new THREE.Color(rand() < 0.4 ? '#fff4f6' : '#f79dbd'), rand() * 0.8)) })
    mesh.current.instanceMatrix.needsUpdate = mesh.current.instanceColor.needsUpdate = true
    return () => { parts.geometry.dispose(); parts.material.dispose() }
  }, [parts])
  useFrame(() => { mesh.current.visible = env.seasonMix.spring > 0.04 })
  return <instancedMesh ref={mesh} args={[parts.geometry, parts.material, parts.matrices.length]} frustumCulled={false} receiveShadow />
}

// ---- Leaf piles ----------------------------------------------------------------------------

const LEAVES = ['#d2541a', '#e07a1f', '#c23a1c', '#e8a52c', '#9c2f1a', '#b8651f', '#d98a2b']
const HEAPED = 110, KICK = 1.5, TIDY = 55 // metres away before a kicked pile is swept back together

// Real little heaps. Running through one throws its leaves up and out, and they flutter down and stay
// where they land.
function LeafPiles({ trees, dense }) {
  const mesh = useRef()
  const parts = useMemo(() => {
    const rand = mulberry32(307), piles = [], leaves = []
    for (const tree of trees) {
      if (piles.length >= (dense ? 62 : 26)) break
      const a = rand() * 6.283, r = 1.6 + rand() * 1.7, x = tree.x + Math.cos(a) * r, z = tree.z + Math.sin(a) * r
      if (!open(x, z) || nearSocial(x, z) || distToEdge(x, z) < -0.6 || piles.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue
      const wide = 0.75 + rand() * 0.5, high = 0.3 + rand() * 0.24, first = leaves.length
      for (let i = 0; i < HEAPED; i++) {
        const b = rand() * 6.283, d = rand() ** 0.62 * wide * 1.25, px = x + Math.cos(b) * d, pz = z + Math.sin(b) * d
        const home = { x: px, y: heightAt(px, pz) + 0.02 + high * Math.exp(-((d / wide) ** 2) * 2.2) * (0.25 + 0.75 * (i / HEAPED)), z: pz, rx: (rand() - 0.5) * 1.3, ry: rand() * 6.28, rz: (rand() - 0.5) * 1.3 }
        leaves.push({ ...home, home, vx: 0, vy: 0, vz: 0, spin: 0, air: false, size: 0.11 + rand() * 0.08 })
      }
      piles.push({ x, z, reach: wide * 1.25 + 0.5, first, kicked: false, moving: false })
    }
    return { piles, leaves, geometry: blade(false), material: seasonal(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), 'uAutumn') }
  }, [trees, dense])

  const put = (i) => {
    const l = parts.leaves[i]
    dummy.position.set(l.x, l.y, l.z)
    dummy.rotation.set(l.rx, l.ry, l.rz)
    dummy.scale.setScalar(l.size)
    dummy.updateMatrix()
    mesh.current.setMatrixAt(i, dummy.matrix)
  }
  useEffect(() => {
    const rand = mulberry32(9)
    parts.leaves.forEach((_, i) => { put(i); mesh.current.setColorAt(i, color.set(LEAVES[Math.floor(rand() * LEAVES.length)]).multiplyScalar(0.8 + rand() * 0.35)) })
    mesh.current.instanceMatrix.needsUpdate = mesh.current.instanceColor.needsUpdate = true
    return () => { parts.geometry.dispose(); parts.material.dispose() }
  }, [parts]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, raw) => {
    mesh.current.visible = env.seasonMix.autumn > 0.04
    if (!mesh.current.visible) return
    const dt = Math.min(raw, 0.04), { x, z } = player.position, windX = Math.cos(env.windAngle) * env.wind, windZ = Math.sin(env.windAngle) * env.wind
    let changed = false
    for (const pile of parts.piles) {
      const away = Math.hypot(pile.x - x, pile.z - z)
      if (pile.kicked && away > TIDY) {
        for (let i = pile.first; i < pile.first + HEAPED; i++) { Object.assign(parts.leaves[i], parts.leaves[i].home, { air: false }); put(i) }
        pile.kicked = pile.moving = false
        changed = true
      }
      const passing = away < pile.reach + 4 && player.speed > 0.6 && player.grounded
      if (!passing && !pile.moving) continue
      pile.moving = false
      for (let i = pile.first; i < pile.first + HEAPED; i++) {
        const l = parts.leaves[i]
        if (passing) {
          const dx = l.x - x, dz = l.z - z, d = Math.hypot(dx, dz)
          if (d < KICK && !l.air) {
            const push = (1 - d / KICK) * (0.5 + player.speed * 0.3), side = Math.random() - 0.5
            l.vx = (dx / (d + 0.1)) * push * 1.1 + Math.sin(player.yaw) * player.speed * 0.22 + side
            l.vz = (dz / (d + 0.1)) * push * 1.1 + Math.cos(player.yaw) * player.speed * 0.22 - side
            l.vy = 1.2 + Math.random() * 2.2 + player.speed * 0.2
            l.spin = (Math.random() - 0.5) * 16
            l.air = pile.kicked = true
          }
        }
        if (!l.air) continue
        pile.moving = changed = true
        // Light and flat, so they fall slowly, rocking from side to side.
        const drag = Math.exp(-2.4 * dt)
        l.vx = l.vx * drag + (windX * 0.9 + Math.sin(l.y * 7 + i) * 0.5) * dt
        l.vz = l.vz * drag + (windZ * 0.9 + Math.cos(l.y * 6 + i * 2) * 0.5) * dt
        l.vy = Math.max(l.vy - 5.2 * dt, -0.95)
        l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt
        l.rx += l.spin * dt * 0.6; l.rz += l.spin * dt * 0.45; l.ry += l.spin * dt * 0.3
        const floor = heightAt(l.x, l.z) + 0.02
        if (l.y <= floor && l.vy < 0) { l.y = floor; l.air = false; l.rx = Math.sin(l.rx) * 0.3; l.rz = Math.sin(l.rz) * 0.3 }
        put(i)
      }
    }
    if (changed) mesh.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={mesh} args={[parts.geometry, parts.material, parts.leaves.length]} frustumCulled={false} receiveShadow />
}

// ---- Mushrooms -----------------------------------------------------------------------------

// A stalk with a skirt and a domed cap, gills underneath. Colour comes per vertex.
function mushroom(cap) {
  const pts = [[0, 0, 0], [0.1, 0, 0], [0.085, 0.12, 0], [0.07, 0.36, 0], [0.12, 0.37, 0], [0.065, 0.4, 0], [0.06, 0.52, 0], [0.3, 0.49, 1], [0.332, 0.51, 1], [0.342, 0.54, 2], [0.33, 0.6, 2], [0.29, 0.67, 2], [0.225, 0.735, 2], [0.14, 0.78, 2], [0.06, 0.797, 2], [0, 0.8, 2]]
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 22), p = g.attributes.position, c = [], tones = [new THREE.Color('#e9dfca'), new THREE.Color('#cdbb9d'), new THREE.Color(cap)]
  for (let i = 0; i < p.count; i++) {
    const ring = i % pts.length, kind = pts[ring][2]
    color.copy(tones[kind]).multiplyScalar(kind === 2 ? 0.72 + (ring - 8) * 0.06 : 1)
    c.push(color.r, color.g, color.b)
    p.setX(i, p.getX(i) + Math.max(0, p.getY(i) - 0.2) * 0.1)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  g.computeVertexNormals()
  return g
}
// Pale warts scattered over the red caps, worked out per pixel so they stay small and round.
const WARTS = Array.from({ length: 17 }, (_, i) => {
  const up = 0.97 - (i / 17) * 0.8, a = i * 2.39996 + Math.sin(i * 7) * 0.3, r = Math.sqrt(1 - up * up)
  return `vec4(${(Math.cos(a) * r).toFixed(3)}, ${up.toFixed(3)}, ${(Math.sin(a) * r).toFixed(3)}, ${(0.1 + ((i * 37) % 10) * 0.007).toFixed(3)})`
})
function spotted(material) {
  const before = material.onBeforeCompile
  material.customProgramCacheKey = () => 'mushroom-spotted'
  material.onBeforeCompile = (shader) => {
    before(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCap;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCap = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCap;\nconst vec4 WARTS[17] = vec4[17](${WARTS.join(', ')});`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vCap.y > 0.52) {
          vec3 on = normalize(vec3((vCap.x - max(vCap.y - 0.2, 0.0) * 0.1) / 0.342, (vCap.y - 0.5) / 0.3, vCap.z / 0.342));
          float wart = 0.0;
          for (int i = 0; i < 17; i++) wart = max(wart, 1.0 - smoothstep(WARTS[i].w * 0.8, WARTS[i].w, distance(on, WARTS[i].xyz)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.8, 0.68), wart);
        }`)
  }
  return material
}
function Mushrooms({ trees, dense }) {
  const red = useRef(), brown = useRef()
  const parts = useMemo(() => {
    const rand = mulberry32(401), at = [[], []]
    for (let k = 0; k < trees.length && at[0].length + at[1].length < (dense ? 420 : 160); k++) {
      if (rand() > 0.32) continue
      const tree = trees[k], a = rand() * 6.283, r = 0.9 + rand() * 1.8, cx = tree.x + Math.cos(a) * r, cz = tree.z + Math.sin(a) * r, kind = rand() < 0.42 ? 0 : 1
      if (!open(cx, cz) || distToPath(cx, cz) < 2.4) continue
      for (let n = 2 + Math.floor(rand() * 5); n > 0; n--) {
        const x = cx + (rand() - 0.5) * 0.9, z = cz + (rand() - 0.5) * 0.9
        dummy.position.set(x, heightAt(x, z) - 0.02, z)
        dummy.rotation.set((rand() - 0.5) * 0.35, rand() * 6.28, (rand() - 0.5) * 0.35)
        dummy.scale.setScalar(0.22 + rand() ** 2 * 0.42)
        dummy.updateMatrix()
        at[kind].push(dummy.matrix.clone())
      }
    }
    const skin = () => seasonal(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), 'uAutumn')
    return { at, skins: [spotted(skin()), skin()], shapes: [mushroom('#c22a1a'), mushroom('#9a6636')] }
  }, [trees, dense])
  useEffect(() => {
    ;[red, brown].forEach((m, k) => { parts.at[k].forEach((q, i) => m.current.setMatrixAt(i, q)); m.current.instanceMatrix.needsUpdate = true })
    return () => { parts.skins.forEach((m) => m.dispose()); parts.shapes.forEach((g) => g.dispose()) }
  }, [parts])
  useFrame(() => { red.current.visible = brown.current.visible = env.seasonMix.autumn > 0.04 })
  return [red, brown].map((ref, k) => <instancedMesh key={k} ref={ref} args={[parts.shapes[k], parts.skins[k], parts.at[k].length]} frustumCulled={false} receiveShadow />)
}

// ---- Butterflies ---------------------------------------------------------------------------

const WINGS = ['#ffb13d', '#ffffff', '#7fb8ff', '#ff8fb4', '#ffe066', '#c79bff']
function Butterflies({ count = 46 }) {
  const mesh = useRef()
  const parts = useMemo(() => {
    const p = [], side = [], c = [], index = []
    for (const s of [-1, 1]) {
      const o = p.length / 3
      // Fore wing and hind wing. Their rounded, dark-edged outline is cut in the shader.
      for (const [x, z] of [[0.02, 0.12], [0.6, 0.8], [1, 0.42], [0.86, -0.08], [0.04, -0.06], [0.8, -0.46], [0.42, -0.8], [0.03, -0.24]]) { p.push(x * s, 0, z); side.push(s); c.push(1, 1, 1) }
      for (const [a, b, d] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [4, 3, 5], [4, 5, 6], [4, 6, 7]]) index.push(o + a, o + b, o + d)
    }
    for (const [x, z] of [[-0.035, -0.3], [0.035, -0.3], [0.035, 0.26], [-0.035, 0.26]]) { p.push(x, 0.02, z); side.push(0); c.push(0.05, 0.04, 0.04) }
    const o = p.length / 3 - 4
    index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1))
    g.setIndex(index)
    g.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })
    material.customProgramCacheKey = () => 'butterfly'
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: world.uTime })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSide;\nvarying vec3 vWing;\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vWing = vec3(abs(position.x), position.z, abs(aSide));
          // Bursts of flapping, then a glide.
          float own = instanceMatrix[3].w * 0.0 + float(gl_InstanceID) * 1.7, burst = smoothstep(-0.3, 0.3, sin(uTime * 1.3 + own));
          float open_ = mix(0.35, sin(uTime * 19.0 + own * 3.0), burst) * 1.05, c_ = cos(open_), s_ = sin(open_);
          transformed = vec3(transformed.x * c_, transformed.y + abs(transformed.x) * s_, transformed.z);`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWing;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vWing.z > 0.5) {
            // Two rounded lobes, dark at the rim with pale dots in it, and fine veins fanning out.
            vec2 fore = (vWing.xy - vec2(0.46, 0.3)) / vec2(0.5, 0.4), hind = (vWing.xy - vec2(0.38, -0.32)) / vec2(0.41, 0.36);
            float out_ = min(length(fore), length(hind));
            if (out_ > 1.0 && vWing.x > 0.16) discard;
            float turn = atan(vWing.y, vWing.x), rim = smoothstep(0.7, 0.8, out_);
            float vein = smoothstep(0.9, 0.98, abs(sin(turn * 7.0))) * smoothstep(0.2, 0.5, out_) * 0.5, dots = rim * smoothstep(0.75, 0.9, sin(turn * 22.0)) * (1.0 - smoothstep(0.88, 0.93, out_));
            diffuseColor.rgb *= 1.0 - vein;
            diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.025, 0.018, 0.02), rim), vec3(0.8, 0.76, 0.66), dots);
          }`)
    }
    const rand = mulberry32(61)
    return { g, material, each: Array.from({ length: count }, () => ({ x: 0, z: 0, seed: rand() * 100, size: 0.17 + rand() * 0.09, high: 0.7 + rand() * 1.1, on: false })) }
  }, [count])
  useEffect(() => {
    parts.each.forEach((_, i) => mesh.current.setColorAt(i, color.set(WINGS[i % WINGS.length])))
    mesh.current.instanceColor.needsUpdate = true
    return () => { parts.g.dispose(); parts.material.dispose() }
  }, [parts])
  useFrame(() => {
    // Out on mild days in spring, a few lingering into summer.
    const amount = (env.seasonMix.spring + env.seasonMix.summer * 0.3) * (1 - env.dark) * (1 - Math.min(1, env.rain * 4)) * (player.indoors ? 0 : 1)
    mesh.current.visible = amount > 0.02
    if (!mesh.current.visible) return
    const t = world.uTime.value, { x, z } = player.position
    parts.each.forEach((b, i) => {
      if (b.on && player.position.y > 20) b.on = false
      if (!b.on || Math.hypot(b.x - x, b.z - z) > 26) {
        // Somewhere in the meadow nearby, out of the way of where you're standing.
        const a = Math.random() * 6.283, r = b.on ? 18 + Math.random() * 7 : 4 + Math.random() * 20, nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r
        if (open(nx, nz) && heightAt(nx, nz) < 17) { // none on the bare mountain
          b.x = nx; b.z = nz; b.on = true }
      }
      const s = b.seed, px = b.x + Math.sin(t * 0.43 + s) * 1.9 + Math.sin(t * 1.1 + s * 2) * 0.7, pz = b.z + Math.cos(t * 0.37 + s * 1.3) * 1.9 + Math.cos(t * 0.9 + s) * 0.7
      const vx = Math.cos(t * 0.43 + s) * 0.82 + Math.cos(t * 1.1 + s * 2) * 0.77, vz = -Math.sin(t * 0.37 + s * 1.3) * 0.7 - Math.sin(t * 0.9 + s) * 0.63
      dummy.position.set(px, heightAt(px, pz) + b.high + Math.sin(t * 1.7 + s) * 0.3 + Math.sin(t * 4.1 + s) * 0.08, pz)
      dummy.rotation.set(0.25, Math.atan2(vx, vz), Math.sin(t * 2 + s) * 0.3, 'YXZ')
      dummy.scale.setScalar(b.on && i / count < amount ? b.size : 0)
      dummy.updateMatrix()
      dummy.rotation.order = 'XYZ'
      mesh.current.setMatrixAt(i, dummy.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={mesh} args={[parts.g, parts.material, count]} frustumCulled={false} />
}

export default function SeasonLife({ blossoms, oaks, pines, dense }) {
  const leafy = useMemo(() => [...oaks, ...blossoms], [oaks, blossoms]), shady = useMemo(() => [...pines.filter((_, i) => i % 3 === 0), ...oaks], [pines, oaks])
  return (
    <>
      <Petals blossoms={blossoms} dense={dense} />
      <LeafPiles trees={leafy} dense={dense} />
      <Mushrooms trees={shady} dense={dense} />
      <Butterflies count={dense ? 64 : 26} />
    </>
  )
}
