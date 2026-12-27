import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { DISPLAY } from '../../world/labels'
import { AO_LAYER, surfaces, snowMap } from '../../world/textures'
import { SEASON_GLSL, world } from '../../world/uniforms'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { bumps, drape, Snow } from '../cabin/snow'

// Tall stones set on end, each a different shape, with a number and old patterns cut into both faces.
export const TALL = 2.75, SUNK = 0.55
const lerp = THREE.MathUtils.lerp

export function stoneGeometry(seed) {
  const rand = mulberry32(seed), n = bumps(seed + 40), g = new THREE.BoxGeometry(1, 1, 1, 12, 26, 6), p = g.attributes.position, face = []
  const wide = 0.62 + rand() * 0.1, deep = 0.27 + rand() * 0.05, lean = (rand() - 0.5) * 0.2, tilt = (rand() - 0.5) * 0.34, waist = rand() * 0.12
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 2, z = p.getZ(i) * 2
    const t = p.getY(i) + 0.5, r = Math.max((Math.abs(x) ** 4.5 + Math.abs(z) ** 4.5) ** (1 / 4.5) / Math.max(Math.abs(x), Math.abs(z), 1e-4), 1e-4)
    x /= r; z /= r
    // Broad shouldered, drawing in to a rounded, crooked top.
    const top = Math.max(0, (t - 0.8) / 0.2), shoulder = Math.sqrt(Math.max(0, 1 - top ** 2.4 * 0.8)), w = wide * (1 - t * 0.2 - waist * Math.sin(t * 3.1)) * shoulder, d = deep * (1 - t * 0.28) * (0.55 + 0.45 * shoulder)
    const rough = (n(x * 2.1 + 5, t * 6 + (z > 0 ? 9 : 0)) - 0.5) * 0.085 + (n(x * 6 + 2, t * 17 + z * 3) - 0.5) * 0.03, edge = Math.max(Math.abs(x), 0) ** 6
    p.setXYZ(i, x * w * (1 + rough * 1.3) + lean * t, lerp(-SUNK, TALL, t) + (t > 0.7 ? tilt * x * (t - 0.7) * 1.9 : 0) - top * top * 0.07 * Math.abs(x), z * d * (1 - edge * 0.12) + rough * Math.sign(z) * 0.55)
    face.push(p.getX(i) - lean * t, p.getY(i))
  }
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 2))
  g.computeVertexNormals()
  return g
}

// Snow lying over the crooked top, wherever that ended up. Found by dropping points onto the stone.
export function stoneCap(geometry, seed) {
  const p = geometry.attributes.position, box = new THREE.Box3(), at = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) if (at.fromBufferAttribute(p, i).y > TALL - 0.24) box.expandByPoint(at)
  const middle = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.49)
  const stone = new THREE.Mesh(geometry), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), s = new Snow()
  drape(s, {
    columns: 14, rows: 8, depth: 0.17, seed,
    place: (u, w) => {
      const a = u * 2 - 1, inside = 1 / Math.max(1, Math.hypot(a, w))
      for (let pull = inside; pull > 0.1; pull *= 0.94) {
        const x = middle.x + a * pull * half.x, z = middle.z + w * pull * half.z
        ray.set(at.set(x, TALL + 2, z), down)
        const hit = ray.intersectObject(stone)[0]
        if (hit && hit.point.y > TALL - 0.3) return { point: hit.point, up: new THREE.Vector3(a * 0.12, 1, w * 0.12).normalize(), uv: [x, z + Math.sign(w) * (TALL - hit.point.y)] }
      }
      return { point: middle.clone(), up: new THREE.Vector3(0, 1, 0), uv: [0, 0] }
    },
  })
  // Small and steep, so it would count as thin and glow blue all over. Treat it as packed.
  s.thick = s.thick.map((t) => t * 2.6)
  return s.geometry()
}

// What's cut into the face: a numeral in a ring, a triple spiral above it, and a plaited band below.
// Drawn soft, so the slope of each groove can be read straight off it.
function carving(number, seed) {
  const W = 320, H = 640, canvas = document.createElement('canvas')
  canvas.width = W; canvas.height = H
  const c = canvas.getContext('2d'), rand = mulberry32(seed)
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  c.strokeStyle = c.fillStyle = '#fff'
  c.lineCap = c.lineJoin = 'round'
  c.filter = 'blur(1.6px)'
  c.lineWidth = 9
  c.beginPath(); c.arc(W / 2, 300, 84, 0, 7); c.stroke()
  c.lineWidth = 4
  c.beginPath(); c.arc(W / 2, 300, 100, 0, 7); c.stroke()
  for (let k = 0; k < 24; k++) { const a = (k / 24) * 6.283; c.beginPath(); c.arc(W / 2 + Math.cos(a) * 114, 300 + Math.sin(a) * 114, 3.6, 0, 7); c.fill() }
  c.font = `800 118px ${DISPLAY}`
  c.textAlign = 'center'; c.textBaseline = 'middle'
  c.fillText(String(number), W / 2, 308)
  // Three spirals winding out of one another.
  c.lineWidth = 7
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * 6.283 - 1.57 + (seed % 5) * 0.2, cx = W / 2 + Math.cos(a) * 34, cy = 118 + Math.sin(a) * 34
    c.beginPath()
    for (let s = 0; s <= 60; s++) { const q = (s / 60) * 11, r = 2 + q * 2.6; c[s ? 'lineTo' : 'moveTo'](cx + Math.cos(q + a) * r, cy + Math.sin(q + a) * r) }
    c.stroke()
  }
  // A plait of two strands between two lines.
  c.lineWidth = 6
  for (const y of [436, 506]) { c.beginPath(); c.moveTo(62, y); c.lineTo(W - 62, y); c.stroke() }
  for (const s of [0, Math.PI]) { c.beginPath(); for (let x = 66; x <= W - 66; x += 4) c[x === 66 ? 'moveTo' : 'lineTo'](x, 471 + Math.sin(x * 0.085 + s) * 20); c.stroke() }
  for (let x = 84; x < W - 70; x += 37) { c.beginPath(); c.arc(x + 1, 471, 3.4, 0, 7); c.fill() }
  // Weather has worn parts of it away.
  c.filter = 'blur(9px)'
  c.globalCompositeOperation = 'destination-out'
  for (let k = 0; k < 9; k++) { c.globalAlpha = 0.25 + rand() * 0.4; c.beginPath(); c.arc(rand() * W, rand() * H, 14 + rand() * 24, 0, 7); c.fill() }
  const t = new THREE.CanvasTexture(canvas)
  t.anisotropy = 8
  return t
}

export function stoneMaterial(number) {
  const uCarved = { value: carving(number, number * 31) }, uAwake = { value: 0 }
  const m = new THREE.MeshStandardMaterial({ color: '#948c80', roughness: 0.92 })
  m.userData.awake = uAwake
  m.customProgramCacheKey = () => 'standing-stone'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaces, campfire, snowMap, { uCarved, uAwake, uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uNight: world.uNight })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFace;\nvarying vec2 vFace;\nvarying vec3 vRest, vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = aFace;\nvRest = position;\nvRestN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray uSurfColor, uSurfDetail;
        uniform sampler2D uCarved, uSnowMap;
        uniform float uAwake, uNight;
        varying vec2 vFace;
        varying vec3 vRest, vRestN;
        float cut = 0.0, mossy = 0.0;
        vec3 relief3 = vec3(0.0);
        ${SEASON_GLSL}
        ${CAMP_GLSL}
        // The carving faces both ways, and reads the right way round from either side.
        float carved(vec2 at, float side) {
          vec2 uv = vec2(at.x * side / 1.12 + 0.5, (at.y - 0.12) / 2.24);
          vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
          return texture2D(uCarved, uv).r * inside.x * inside.y;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 restN = normalize(vRestN), f3 = abs(restN);
        vec2 on = f3.z > max(f3.x, f3.y) ? vRest.yx : f3.x > f3.y ? vRest.yz : vRest.xz; // turned, so the beds lie level
        vec3 grain = texture(uSurfColor, vec3(on / 1.25, 2.0)).rgb / 0.4, data = texture(uSurfDetail, vec3(on / 1.25, 2.0)).rgb;
        float open_ = texture(uSurfDetail, vec3(on / 1.25, ${AO_LAYER}.0)).b, side = restN.z > 0.0 ? 1.0 : -1.0, flat_ = smoothstep(0.55, 0.8, f3.z);
        cut = carved(vFace, side) * flat_;
        float e = 0.007;
        vec2 slope = vec2(carved(vFace + vec2(e, 0.0), side) - carved(vFace - vec2(e, 0.0), side), carved(vFace + vec2(0.0, e), side) - carved(vFace - vec2(0.0, e), side)) * flat_;
        relief3 = vec3((data.gr - 0.502) * 1.5, 0.0) + vec3(slope * 1.15, 0.0);
        float blotch = texture2D(uSnowMap, on * 0.31 + 0.2).b, fine = texture2D(uSnowMap, on * 1.7).b;
        diffuseColor.rgb *= mix(vec3(1.0), grain, 0.85) * mix(0.6, 1.0, open_) * (0.82 + blotch * 0.42);
        diffuseColor.rgb *= 1.0 - cut * 0.62;
        // Lichen in patches, moss climbing from the ground and lying in the grooves.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.43, 0.3) * (0.7 + fine * 0.6), smoothstep(0.56, 0.66, blotch * 0.7 + fine * 0.4) * 0.55);
        mossy = smoothstep(0.42, 0.75, (1.0 - smoothstep(0.0, 1.5, vRest.y)) * 0.75 + fine * 0.5 + cut * 0.16 - 0.1) * (1.0 - uSnow);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.085, 0.13, 0.035), vec3(0.17, 0.21, 0.06), fine), mossy * 0.8);
        diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(-0.05, 0.4, vRest.y));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 skyward = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, along = normalize(cross(skyward, normal) + 1e-4);
        normal = normalize(normal + along * relief3.x * (f3.z > f3.x ? 1.0 : 0.0) * side + skyward * relief3.y);
        vec3 stoneUp = seasonWorldNormal(normal);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.91), uSnow * smoothstep(0.45, 0.75, stoneUp.y + (fine - 0.45) * 0.5));
        roughnessFactor = mix(0.7, 0.95, mossy);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * campLight(seasonWorldPos(-vViewPosition), seasonWorldNormal(normal));
        // Once read, the carving holds a little warmth, like stone that's been in the sun.
        outgoingLight += vec3(1.0, 0.62, 0.26) * smoothstep(0.35, 0.9, cut) * uAwake * mix(0.05, 0.62, uNight);
        #include <opaque_fragment>`)
  }
  return m
}
