import * as THREE from 'three'
import { isTouchDevice } from '../../../lib/device'
import { mulberry32, RUINS_GROUND } from '../../world/heightfield'
import { RUINS } from '../../world/layout'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { SEASON_GLSL, world } from '../../world/uniforms'
import { BARKY, mesher, rod, V } from '../shapes'
import { shaftRadius, TOP } from './temple'

// Ivy on the temple. Each vine is a wandering line over the stone, with leaves standing off it that hang
// from their stalks. Vines that reach the end of a beam carry on down through the air and swing.
const TAU = Math.PI * 2, F = RUINS_GROUND + RUINS.floor, FOOT = 0.44

// Five lobes, folded along the middle and curling back at the tips.
export function leafGeometry() {
  const half = [[0, 0.06], [0.2, 0.2], [0.44, 0.12], [0.36, -0.14], [0.55, -0.4], [0.27, -0.46], [0.16, -0.7], [0, -1]]
  const outline = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])]
  const bend = (x, y) => 0.1 - Math.abs(x) * 0.34 - (y + 0.35) ** 2 * 0.32
  const position = [0, -0.3, bend(0, -0.3)], rim = [0], index = []
  outline.forEach(([x, y], i) => { position.push(x, y, bend(x, y)); rim.push(1); index.push(0, i + 1, ((i + 1) % outline.length) + 1) })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aRim', new THREE.Float32BufferAttribute(rim, 1))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export function buildIvy() {
  const rand = mulberry32(977), stems = mesher(978), leaves = [], few = isTouchDevice() ? 0.55 : 1
  // `points` are { p, n }: a spot and the way out from the stone there. `free` ones hang in the air.
  const vine = (points, { thick = 0.016, dense = 1, size = 0.115 } = {}) => {
    const many = points.length - 1
    for (let i = 0; i < many; i++) {
      const a = points[i], b = points[i + 1], t = i / many, r = thick * (1 - t * 0.7), run = a.p.distanceTo(b.p)
      const from = a.p.clone().addScaledVector(a.n, r * 0.6), to = b.p.clone().addScaledVector(b.n, r * 0.6)
      if (!b.free) rod(stems, from, to, r, r * 0.92, BARKY, { sides: 4 })
      const leaf = run * 52 * dense * few * (t < 0.06 ? 0.4 : 1), n = Math.floor(leaf) + (rand() < leaf % 1 ? 1 : 0)
      for (let k = 0; k < n; k++) {
        const u = rand(), p = from.clone().lerp(to, u), out = a.n.clone().lerp(b.n, u).normalize(), side = new THREE.Vector3().crossVectors(V(0, 1, 0), out)
        if (side.lengthSq() < 0.01) side.set(1, 0, 0)
        side.normalize()
        const spread = b.free ? 0.05 : 0.2, big = size * (0.55 + rand() * 0.75) * (1 - t * 0.35)
        p.addScaledVector(side, (rand() - 0.5) * 2 * spread).addScaledVector(new THREE.Vector3().crossVectors(out, side), (rand() - 0.5) * spread).addScaledVector(out, 0.02 + rand() * 0.07)
        // Faces out and a little up, with its tip hanging down.
        const face = out.clone().multiplyScalar(1).add(V((rand() - 0.5) * 0.9, 0.25 + rand() * 0.4, (rand() - 0.5) * 0.9)).normalize(), down = V((rand() - 0.5) * 0.9, -1, (rand() - 0.5) * 0.9).addScaledVector(out, 0.15)
        down.addScaledVector(face, -down.dot(face)).normalize()
        const up = down.negate(), right = new THREE.Vector3().crossVectors(up, face)
        leaves.push({ m: new THREE.Matrix4().makeBasis(right, up, face).scale(V(big, big, big)).setPosition(p), tone: rand(), free: b.free ? b.free : 0.12 })
      }
    }
  }
  // Up a column from its foot, wandering round it.
  const climb = (cx, cz, { from = 0, to, angle, wander = 1.4, ...more }) => {
    const points = []
    let a = angle, drift = 0
    for (let y = from; y <= to; y += 0.13) {
      drift = drift * 0.8 + (rand() - 0.5) * 0.34 * wander
      a += drift * 0.5
      const low = y < 0.26, r = low ? 0.71 : y < FOOT ? 0.65 : shaftRadius(y - FOOT), n = V(Math.cos(a), 0, Math.sin(a))
      points.push({ p: V(cx, F + y, cz).addScaledVector(n, r + 0.004), n })
    }
    vine(points, more)
    return points.at(-1)
  }
  // Over the front or back of the beam and down again.
  const hang = (x, z, way, y, drop, more) => {
    const points = [], n = V(0, 0, way), foot = TOP
    let sx = x
    for (let d = 0; d <= drop; d += 0.12) {
      const h = y - d
      sx += (rand() - 0.5) * 0.05
      points.push({ p: V(sx, h, z + way * (h < foot ? 0.0 : 0.02)), n, free: h < foot ? Math.min(1, 0.25 + (foot - h) * 0.7) : 0 })
    }
    vine(points, { thick: 0.008, dense: 0.95, size: 0.1, ...more })
  }
  const along = (list, more) => {
    const points = []
    for (let i = 1; i < list.length; i++) {
      const [ax, ay, az, anx, any, anz] = list[i - 1], [bx, by, bz, bnx, bny, bnz] = list[i], n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay, bz - az) / 0.13))
      for (let k = i > 1 ? 1 : 0; k <= n; k++) { const t = k / n, l = THREE.MathUtils.lerp; points.push({ p: V(l(ax, bx, t) + (rand() - 0.5) * 0.05, l(ay, by, t) + (any > 0.5 ? 0 : (rand() - 0.5) * 0.05), l(az, bz, t) + (Math.abs(anz) > 0.5 ? 0 : (rand() - 0.5) * 0.05)), n: V(l(anx, bnx, t), l(any, bny, t), l(anz, bnz, t)).normalize() }) }
    }
    vine(points, more)
  }

  // The corner column is the oldest: vines right to its top, over the beam and hanging off it.
  const top = FOOT + 4.95
  for (const [angle, to, dense] of [[1.1, top, 1.1], [0.4, top, 0.9], [2.0, 4.4, 1], [1.6, 3.2, 1.1], [-0.6, 2.3, 0.9], [2.9, 3.6, 0.8]]) climb(-6, -6, { angle, to, dense, thick: 0.022 })
  along([[-5.5, TOP - 0.85, -5.55, 0.4, 0, 0.9], [-5.3, TOP - 0.05, -5.3, 0, 0, 1], [-5.1, TOP + 0.6, -5.4, 0, 0, 1], [-4.4, TOP + 0.72, -5.42, 0, 0, 1], [-3.2, TOP + 0.5, -5.44, 0, 0, 1], [-2.5, TOP + 0.6, -5.44, 0, 0, 1], [-1.3, TOP + 0.62, -5.45, 0, 0.3, 1]], { dense: 1.5 })
  for (const [x, y, drop, dense] of [[-5.05, 0.66, 1.5], [-4.75, 0.6, 1.0], [-4.35, 0.66, 2.1], [-3.95, 0.55, 1.15], [-3.45, 0.6, 1.7], [-3.1, 0.5, 0.9], [-2.75, 0.5, 0.75], [-1.35, 0.62, 1.2], [-1.05, 0.62, 0.7]]) hang(x, -5.44, 1, TOP + y, drop, { dense: dense ?? 0.95 })
  for (const [x, drop] of [[-4.9, 1.3], [-4.0, 1.8], [-3.3, 0.9]]) hang(x, -6.55, -1, TOP + 0.6, drop)
  // Others have only made a start.
  for (const [angle, to] of [[0.6, 2.7], [1.4, 1.7], [2.3, 2.3]]) climb(2, 5.25, { angle, to })
  for (const [angle, to] of [[3.4, 3.4], [2.5, 2.0], [4.2, 1.2]]) climb(6, 1.5, { angle, to })
  for (const [angle, to] of [[0.2, 1.7], [-0.9, 1.0]]) climb(-6, 1.5, { angle, to })
  // Along the standing corner of the inner room, inside and out.
  const wallTop = F + 4 * 0.33
  along([[-2.6, F, -3.74, 0, 0, 1], [-2.75, F + 0.7, -3.74, 0, 0, 1], [-2.9, wallTop - 0.05, -3.73, 0, 0.4, 1], [-2.7, wallTop + 0.02, -4, 0, 1, 0], [-2.95, wallTop - 0.1, -4.26, 0, 0.3, -1], [-2.7, F + 0.5, -4.26, 0, 0, -1]], { dense: 1.2 })
  along([[-2.4, F + 0.1, -3.74, 0, 0, 1], [-2.1, F + 0.55, -3.74, 0, 0, 1], [-1.5, F + 0.62, -3.74, 0, 0, 1], [-1.1, F + 0.4, -3.74, 0, 0, 1]], { dense: 1.2, size: 0.1 })
  along([[-3.04, F, -2.6, 1, 0, 0], [-3.04, F + 0.5, -2.8, 1, 0, 0], [-3.04, F + 0.85, -3.3, 1, 0, 0]], { dense: 1.1 })
  // And over the pieces of the fallen column.
  const [dx, dz] = RUINS.drums[1], c = 0.5, s = 0.86
  along([[dx + s * 0.62, F, dz - c * 0.62, s, 0, -c], [dx + s * 0.52, F + 0.5, dz - c * 0.52, s, 0.3, -c], [dx + 0.1, F + 0.97, dz, 0, 1, 0], [dx - s * 0.5, F + 0.55, dz + c * 0.5, -s, 0.3, c], [dx - s * 0.62, F + 0.05, dz + c * 0.62, -s, 0, c]], { dense: 1.2, size: 0.1 })
  return { stems: stems.geometry(), leaves }
}

export function leafMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide })
  m.customProgramCacheKey = () => 'ivy'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, campfire, { uTime: world.uTime, uWind: world.uWind, uGale: world.uGale, uWindDir: world.uWindDir, uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uSunDir: world.uSunDir })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aRim;
        attribute vec2 aLeaf;
        uniform float uTime, uWind, uGale, uSnow;
        uniform vec2 uWindDir;
        varying vec3 vIvy;`)
      .replace('#include <begin_vertex>', `
        // Some fall in winter, and the rest curl up small against the cold.
        vec3 transformed = position * mix(1.0, step(0.38, aLeaf.x) * 0.86, uSnow);
        vIvy = vec3(aLeaf.x, aRim, position.y);`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        vec3 spot = instanceMatrix[3].xyz;
        float gust = uWind * (0.4 + 0.6 * sin(dot(spot.xz, uWindDir) * 0.4 - uTime * 1.7)) + uGale * 0.8;
        float free = aLeaf.y * aLeaf.y;
        mvPosition.xz += uWindDir * free * (gust * 0.34 + sin(uTime * 1.2 + spot.x * 1.4) * (0.03 + gust * 0.12));
        mvPosition.xyz += sin(uTime * (5.0 + aLeaf.x * 4.0) + spot.x * 9.0 + spot.y * 7.0) * vec3(0.4, 0.6, 0.4) * (0.02 + gust * 0.07) * max(-position.y, 0.0) * length(instanceMatrix[0].xyz) * 2.0;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vIvy;
        uniform vec3 uSunDir;
        ${SEASON_GLSL}
        ${CAMP_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float own = vIvy.x;
        // Deep green with a paler heart and stalk. Young leaves are brighter.
        vec3 leaf = mix(vec3(0.028, 0.085, 0.02), vec3(0.075, 0.17, 0.032), own * own);
        leaf = mix(leaf, vec3(0.13, 0.24, 0.05), step(0.88, own) * 0.8);
        leaf = mix(leaf * 1.5 + vec3(0.02, 0.03, 0.01), leaf, smoothstep(0.0, 0.55, vIvy.y));
        leaf *= 1.0 + uSpring * vec3(0.5, 0.45, 0.2);
        leaf = mix(leaf, mix(vec3(0.3, 0.035, 0.018), vec3(0.42, 0.14, 0.02), fract(own * 7.0)) * (0.65 + own * 0.6), uAutumn * step(0.3, fract(own * 5.3)) * 0.9);
        leaf = mix(leaf, vec3(0.045, 0.06, 0.03) + own * 0.02, uSnow * 0.8);
        diffuseColor.rgb = leaf;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.91), uSnow * smoothstep(0.35, 0.8, seasonWorldNormal(normal).y + (fract(own * 11.0) - 0.5) * 0.4) * 0.9);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * campLight(seasonWorldPos(-vViewPosition), seasonWorldNormal(normal));
        #include <opaque_fragment>`)
  }
  return m
}
