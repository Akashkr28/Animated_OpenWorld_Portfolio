import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { NOT_REFLECTED } from './mirror'
import { player } from '../player/playerState'
import { distToEdge, distToPath, distToRiver, distToZone, heightAt, meadowColor, mulberry32, slopeAt, smoothstep, nearWalkway } from './heightfield'
import { CAMP, insideHouse, nearSocial, porchHeight, millGrass, groveGrass, ruinGrass, fromHomes, roadsideGrass } from './layout'
import { lampUniforms, POSTS_GLSL } from './lamps'
import { world } from './uniforms'

// A meadow that only exists around the robot. The ground is split into cells, and each cell
// the robot walks away from is reused for one it's walking towards, so the cost stays flat.
const CELL = 6
const FILL_MS = 2.5 // the most time one frame may spend planting new cells
const SIZES = {
  full: { grid: 13, clumps: 110, blades: 5 },
  light: { grid: 9, clumps: 60, blades: 3 },
}

// A clump of curved, tapering blades, plus a small flower head that most clumps keep hidden.
function buildClump(blades) {
  const rand = mulberry32(71)
  const position = [], tip = [], phase = [], head = [], index = []
  const add = (x, y, z, t, p, h = 0) => {
    position.push(x, y, z); tip.push(t); phase.push(p); head.push(h)
    return tip.length - 1
  }
  let flower = [0, 0.7, 0]
  for (let b = 0; b < blades; b++) {
    const a = rand() * Math.PI * 2, r = b ? 0.06 + rand() * 0.22 : 0
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    const height = b ? 0.46 + rand() * 0.28 : 0.78, width = 0.03 + rand() * 0.016
    const yaw = rand() * Math.PI * 2, curve = 0.12 + rand() * 0.2, p = rand()
    const sideX = Math.cos(yaw) * width, sideZ = Math.sin(yaw) * width
    const leanX = Math.cos(a + 0.6) * curve, leanZ = Math.sin(a + 0.6) * curve
    const rows = [[0, 1], [0.4, 0.84], [0.75, 0.5]].map(([t, w]) => [
      add(x + leanX * t * t - sideX * w, height * t, z + leanZ * t * t - sideZ * w, t, p),
      add(x + leanX * t * t + sideX * w, height * t, z + leanZ * t * t + sideZ * w, t, p),
    ])
    const end = add(x + leanX, height, z + leanZ, 1, p)
    if (!b) flower = [x + leanX, height, z + leanZ, p]
    for (let i = 0; i < 2; i++) index.push(rows[i][0], rows[i][1], rows[i + 1][0], rows[i][1], rows[i + 1][1], rows[i + 1][0])
    index.push(rows[2][0], rows[2][1], end)
  }
  const [fx, fy, fz, fp] = flower
  // Five cupped petals round a yellow eye, nodding to one side so it shows from the path.
  const nod = (x, y, z) => [fx + x, fy + y * 0.82 - z * 0.57, fz + z * 0.82 + y * 0.57]
  const middle = add(...nod(0, 0, 0), 1, fp, 0.6), rim = []
  for (let k = 0; k < 15; k++) {
    // Two outer corners and a notch to each petal, so they end blunt and round.
    const notch = k % 3 === 2, a = ((Math.floor(k / 3) + [0.2, 0.62, 0.91][k % 3]) / 5) * Math.PI * 2, r = notch ? 0.05 : 0.108
    rim.push(add(...nod(Math.cos(a) * r, notch ? 0.006 : 0.03, Math.sin(a) * r), 1, fp, notch ? 0.72 : 1))
  }
  for (let k = 0; k < 15; k++) index.push(middle, rim[(k + 1) % 15], rim[k])
  const eye = [0, 1, 2, 3].map((k) => add(...nod(Math.cos(k * 1.571) * 0.034, 0.02, Math.sin(k * 1.571) * 0.034), 1, fp, 2))
  index.push(eye[0], eye[2], eye[1], eye[0], eye[3], eye[2])
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1))
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1))
  geometry.setAttribute('aHead', new THREE.Float32BufferAttribute(head, 1))
  geometry.setIndex(index)
  return geometry
}

function buildMaterial(robot, reach) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide })
  material.customProgramCacheKey = () => 'grass'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uRobot: robot, uReach: { value: reach }, uSpring: world.uSpring, uAutumn: world.uAutumn, uSummer: world.uSummer, uSnow: world.uSnow, uRain: world.uRain, uWet: world.uWet, ...lampUniforms })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTip, aPhase, aHead;
        attribute vec4 aRoot, aTint;
        uniform float uTime, uWind, uReach, uSpring, uSummer, uAutumn, uSnow, uRain, uWet;
        uniform vec2 uWindDir;
        uniform vec3 uRobot;
        varying vec3 vGrass, vLamp, vBlade;
        ${POSTS_GLSL}`)
      // Lit like the ground beneath them, so the field reads as one surface and not as thin cards.
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      // Shade is looked up near the root, not up the blade. A shadow lying on the ground would otherwise
      // climb every blade it touched and show as a field of upright blocks.
      .replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
          worldPosition.xyz = mix(aRoot.xyz + vec3(0.0, 0.06, 0.0), worldPosition.xyz, 0.22);
        #endif
        #include <shadowmap_vertex>`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vec2 away = aRoot.xz - uRobot.xz;
        float near = length(away);
        // Snow flattens and buries most of the meadow.
        float size = abs(aRoot.w) * (1.0 - smoothstep(uReach * 0.66, uReach, near)) * (aRoot.w < 0.0 ? 1.0 - smoothstep(0.1, 0.6, uSnow) : 1.0 - uSnow * 0.55);
        // Knee high by summer, still short in spring.
        size *= 1.0 + uSummer * 0.34 - uSpring * 0.1;
        // Blades right in front of the lens would fill the screen, so they sink away near it.
        size *= smoothstep(1.4, 4.4, distance(aRoot.xyz, cameraPosition));

        // The same gust fronts as the trees, broken up by faster ripples you can watch cross the field.
        float along = dot(aRoot.xz, uWindDir), across = dot(aRoot.xz, vec2(-uWindDir.y, uWindDir.x));
        float front = sin(along * 0.05 - uTime * 1.7) * 0.5 + 0.5;
        float ripple = sin(along * 0.42 - uTime * 3.2 + sin(across * 0.23) * 1.8) * 0.5 + 0.5;
        float gust = uWind * (0.35 + front * front * 1.6) * (0.5 + ripple);
        float idle = sin(uTime * 1.4 + aPhase * 6.28) * 0.06;
        float flutter = sin(uTime * 6.5 + aPhase * 23.0 + aTip * 3.0) * gust * 0.07;
        vec2 bend = uWindDir * (gust * 0.6 + idle + flutter);

        // In the rain it leans with the wind under its own wet weight, and each clump jumps when a drop hits it: a knock
        // one way or another, then a quick shiver as it springs back.
        float falls = uRain * (1.0 - uSnow);
        if (falls > 0.02) {
          float beat = uTime * (1.1 + aRoot.x * 0.0 + fract(aRoot.x * 3.7) * 0.9) + fract(aRoot.z * 5.1) * 9.0, turn_ = floor(beat), since = fract(beat);
          vec2 hit = fract(sin(vec2(dot(aRoot.xz, vec2(12.99, 78.23)) + turn_ * 3.1, dot(aRoot.xz, vec2(39.34, 11.13)) + turn_ * 5.7)) * 43758.5453);
          float knock = step(hit.y, falls * falls * 0.95) * exp(-since * 9.0) * cos(since * 34.0) * step(abs(aPhase - hit.x), 0.42);
          bend += vec2(cos(hit.x * 6.283), sin(hit.x * 6.283)) * knock * 0.75 + uWindDir * falls * (0.1 + uWind * 0.22);
        }

        // Blades part around the robot.
        float push = 1.0 - smoothstep(0.25, 1.6, near);
        bend += away / max(near, 0.001) * push * 0.85;

        float curve = aTip * aTip;
        transformed *= size;
        transformed.xz += bend * curve * size * 0.7;
        transformed.y *= 1.0 - min(0.6, dot(bend, bend) * 0.4 * aTip);
        transformed += aRoot.xyz;
        // Wildflowers grow in drifts in spring, a few last through summer, and there are none under snow.
        float patch_ = smoothstep(0.15, 0.75, sin(aRoot.x * 0.21 + 1.0) * sin(aRoot.z * 0.24 + 2.0) + sin(aRoot.x * 0.09 - aRoot.z * 0.11) * 0.5);
        float luck = fract(aRoot.x * 7.13 + aRoot.z * 3.71), needs = 0.988 - uSpring * (0.03 + 0.62 * patch_);
        float bloom = max(smoothstep(needs, needs + 0.02, luck + 0.008), step(0.5, aTint.a) * (1.0 - uSummer * step(0.35, luck))) * (1.0 - smoothstep(0.1, 0.7, uSnow + uAutumn));
        if (aHead > 0.4) transformed = mix(aRoot.xyz, transformed, bloom);

        // Each blade leans its own way, a little, so the field catches light unevenly like real grass.
        float faces = aPhase * 6.283 + aRoot.x * 2.0;
        vBlade = normalize(vec3(cos(faces) * 0.34 + bend.x * 0.4, 1.0, sin(faces) * 0.34 + bend.y * 0.4));
        vLamp = postLight(aRoot.xyz + vec3(0.0, 0.2, 0.0), vec3(0.0, 1.0, 0.0)) * mix(0.55, 1.15, aTip);
        vLamp += groveLight(aRoot.xyz + vec3(0.0, 0.2, 0.0), vec3(0.0, 1.0, 0.0)) * mix(0.5, 1.2, aTip);

        // Dark at the root and bright at the tip, with gusts showing as a passing sheen.
        vGrass = aTint.rgb * mix(mix(0.95, 0.72, smoothstep(0.15, 0.7, size)), 1.06, aTip) * (1.0 + gust * aTip * 0.22);
        vGrass = mix(vGrass, vec3(0.95, 0.9, 0.35), aTip * aTip * 0.07);
        vGrass = mix(vGrass, vGrass * vec3(1.42, 1.22, 1.05) + vec3(0.02, 0.03, 0.0), uSpring);
        vGrass = mix(vGrass, vGrass * vec3(0.34, 0.54, 0.38), uSummer);
        float light = dot(vGrass, vec3(0.3, 0.59, 0.11));
        vGrass = mix(vGrass, mix(vec3(0.62, 0.55, 0.25), vec3(0.75, 0.52, 0.2), aTip) * (0.55 + light), uAutumn * 0.85);
        // Winter leaves dead stems, white with frost from the tip down.
        vGrass = mix(vGrass, mix(vec3(0.34, 0.31, 0.25), vec3(0.8, 0.85, 0.92), 0.25 + aTip * 0.75), uSnow * 0.94);
        // Wet blades are deeper and catch more light along their tips.
        vGrass *= mix(1.0, mix(0.74, 0.96, aTip), uWet * (1.0 - uSnow));
        // Each drift is mostly one colour, with strays from the others.
        float drift_ = fract(sin(floor(aRoot.x * 0.13) * 12.9 + floor(aRoot.z * 0.13) * 78.2) * 43758.5), stray = fract(aRoot.z * 5.3);
        float hue = fract(drift_ + (stray > 0.75 ? stray : 0.0));
        if (aHead > 0.4) vGrass = hue < 0.22 ? vec3(1.0, 0.72, 0.14) : hue < 0.44 ? vec3(0.95, 0.94, 0.92) : hue < 0.62 ? vec3(0.62, 0.36, 0.9) : hue < 0.82 ? vec3(0.95, 0.3, 0.45) : vec3(0.3, 0.45, 0.95);
        if (aHead > 0.4) vGrass *= aHead > 1.5 ? vec3(1.0) : vec3(aHead);
        if (aHead > 1.5) vGrass = hue < 0.22 ? vec3(0.62, 0.3, 0.05) : vec3(0.98, 0.7, 0.12);`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrass, vLamp, vBlade;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vLamp;\n#include <opaque_fragment>')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vGrass;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(vBlade, 0.0)).xyz);')
  }
  return material
}

// How tall grass grows here. Below zero marks blades leaning over the edge of a path or floor, which
// winter's cleared snow has no room for.
function growth(x, z, h, nearEdge) {
  if (h < 0.5 || h > 16 || slopeAt(x, z) > 0.72 || insideHouse(x, z, 0.9) || porchHeight(x - 0.15, z) > 0 || nearWalkway(x, z).gap < 0.15) return 0
  const size = smoothstep(0.5, 0.68, h) * smoothstep(16, 12, h) * roadsideGrass(x, z)
  if (!nearEdge && fromHomes(x, z) > 1) return nearSocial(x, z, 0.3) ? 0 : size
  const worn = Math.min(millGrass(x, z), groveGrass(x, z), ruinGrass(x, z), smoothstep(0.12, 0.9, fromHomes(x, z)))
  if (worn === 0) return 0
  const river = distToRiver(x, z), wet = smoothstep(1, 2.2, river)
  if (river < 1) return 0
  const path = distToPath(x, z), zone = distToZone(x, z)
  const lawn = path < 2 || zone < 0 || nearSocial(x, z, 0.3) ? 0 : smoothstep(2, 3.4, path) * smoothstep(0, 1.4, zone)
  const verge = smoothstep(-0.12, 1.1, distToEdge(x, z)) * (Math.hypot(CAMP.x - x, CAMP.z - z) > 3 ? 1 : 0)
  return lawn >= verge * 0.85 ? size * lawn * wet * worn : -size * verge * 0.85 * wet * worn
}

function useField(dense) {
  return useMemo(() => {
    const { grid, clumps, blades } = SIZES[dense ? 'full' : 'light']
    const reach = ((grid - 1) / 2) * CELL
    const robot = { value: new THREE.Vector3() }
    const geometry = buildClump(blades)
    const count = grid * grid * clumps
    const root = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aRoot', root)
    geometry.setAttribute('aTint', tint)
    geometry.instanceCount = count

    const half = (grid - 1) / 2
    const nearestFirst = []
    for (let x = -half; x <= half; x++) for (let z = -half; z <= half; z++) nearestFirst.push([x, z])
    nearestFirst.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2)

    const owner = new Float64Array(grid * grid).fill(NaN)
    const slotOf = (cx, cz) => (((cx % grid) + grid) % grid) * grid + (((cz % grid) + grid) % grid)
    const color = new THREE.Color()

    function plant(cx, cz) {
      const slot = slotOf(cx, cz)
      const start = slot * clumps
      const rand = mulberry32((cx * 73856093) ^ (cz * 19349663))
      const midX = (cx + 0.5) * CELL, midZ = (cz + 0.5) * CELL
      const nearEdge = distToPath(midX, midZ) < CELL + 3.4 || distToZone(midX, midZ) < CELL + 1.4 || distToRiver(midX, midZ) < CELL + 2.2
      const spread = Array.from({ length: 14 }, mulberry32(cx * 131 + cz))
      for (let i = 0; i < clumps; i++) {
        let x = (cx + rand()) * CELL, z = (cz + rand()) * CELL
        // On the temple, whatever lands on stone looks for a gap instead, so what gaps there are grow thick.
        for (let k = 1; k < 7 && ruinGrass(x, z) === 0; k++) { x = (cx + ((spread[k] + i * 0.7549) % 1)) * CELL; z = (cz + ((spread[k + 7] + i * 0.5698) % 1)) * CELL }
        const y = heightAt(x, z), spin = rand(), tall = rand(), bloom = rand()
        const size = growth(x, z, y, nearEdge)
        const o = (start + i) * 4
        root.array[o] = x; root.array[o + 1] = y - 0.04; root.array[o + 2] = z
        root.array[o + 3] = size * (0.72 + tall * 0.62)
        const [r, g, b] = meadowColor(x, z)
        color.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)
        const shade = 0.9 + spin * 0.22
        tint.array[o] = color.r * shade; tint.array[o + 1] = color.g * shade; tint.array[o + 2] = color.b * shade
        tint.array[o + 3] = bloom < 0.02 ? 1 + Math.floor(spin * 3) : 0
      }
      owner[slot] = cx * 65536 + cz
      root.addUpdateRange(start * 4, clumps * 4)
      tint.addUpdateRange(start * 4, clumps * 4)
      root.needsUpdate = tint.needsUpdate = true
    }

    let lastX = NaN, lastZ = NaN, pending = []
    function update() {
      const cx = Math.floor(player.position.x / CELL), cz = Math.floor(player.position.z / CELL)
      if (cx !== lastX || cz !== lastZ) {
        lastX = cx; lastZ = cz
        pending = nearestFirst.map(([x, z]) => [cx + x, cz + z]).filter(([x, z]) => owner[slotOf(x, z)] !== x * 65536 + z).reverse()
      }
      const started = performance.now()
      while (pending.length && performance.now() - started < FILL_MS) plant(...pending.pop())
    }

    return { geometry, material: buildMaterial(robot, reach), robot, update }
  }, [dense])
}

export default function Grass({ dense }) {
  const field = useField(dense)

  useFrame(() => {
    field.robot.value.copy(player.position)
    field.update()
  })
  useEffect(() => () => { field.geometry.dispose(); field.material.dispose() }, [field])

  return <mesh layers={NOT_REFLECTED} geometry={field.geometry} material={field.material} frustumCulled={false} receiveShadow />
}
