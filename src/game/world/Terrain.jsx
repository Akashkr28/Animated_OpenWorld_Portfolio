import { useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { AO_LAYER, SNOW_GLSL, snowMap, surfaces } from './textures'
import { coverUniforms, YARD_GLSL } from './snowCover'
import { CAMP_GLSL, campfire } from './campfire'
import { WASH_GLSL } from './waves'
import { GROUND_GLSL, groundUniforms } from './ground'
import { heights, heightAt, meadowColor, meadowNoise, mulberry32, SEG, slopeAt, smoothstep, SPAN } from './heightfield'
import { PATHS, SOCIAL, ZONES } from './layout'
import { TRODDEN_GLSL } from './trodden'
import { SEASON_GLSL, world } from './uniforms'

const SAND = [0xf1, 0xd9, 0xa8]
const WET = [0xc9, 0xad, 0x83]

const ROCK = [0x90, 0x8a, 0x80]
const SNOW = [0xf4, 0xf6, 0xfb]
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

// Paints a square of the island. Run once for the whole map and once, sharper, for the centre.
function paintGround(size, span) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const toPx = (v) => ((v + span / 2) / span) * size

  // Base colour by height and slope at low resolution, upscaled for soft transitions.
  const low = document.createElement('canvas')
  const L = 512
  low.width = low.height = L
  const lctx = low.getContext('2d')
  const img = lctx.createImageData(L, L)
  for (let y = 0; y < L; y++) {
    for (let x = 0; x < L; x++) {
      const wx = (x / L) * span - span / 2, wz = (y / L) * span - span / 2
      const h = heightAt(wx, wz)
      const n = meadowNoise(wx, wz)
      const g = meadowColor(wx, wz)
      let c = h < 0.15 ? mix(WET, SAND, Math.max(0, (h + 0.6) / 0.75)) : mix(SAND, g, Math.min(1, (h - 0.15) / 0.5))
      if (h > 2.5) {
        const slope = slopeAt(wx, wz)
        c = mix(c, ROCK, Math.max(smoothstep(0.62, 0.95, slope), smoothstep(13, 20, h + n * 1.4)))
        c = mix(c, SNOW, smoothstep(26, 30, h + n * 1.2) * (1 - smoothstep(1.3, 1.9, slope)))
      }
      const o = (y * L + x) * 4
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255
    }
  }
  lctx.putImageData(img, 0, 0)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(low, 0, 0, size, size)

  const rand = mulberry32(7)
  const px = size / span
  for (let i = 0; i < 9000; i++) {
    const x = rand() * span - span / 2, z = rand() * span - span / 2
    const h = heightAt(x, z)
    if (h < 0.7 || h > 5 || slopeAt(x, z) > 0.5) continue
    ctx.fillStyle = rand() > 0.5 ? 'rgba(170,214,110,.3)' : 'rgba(60,120,70,.22)'
    ctx.beginPath()
    ctx.ellipse(toPx(x), toPx(z), (0.2 + rand() * 0.5) * px, (0.15 + rand() * 0.3) * px, rand() * 3, 0, 7)
    ctx.fill()
  }
  // Paths: dark edge, sandy fill, then scattered pebbles.
  ctx.lineCap = ctx.lineJoin = 'round'
  const stroke = (color, grow) => PATHS.forEach((p) => {
    ctx.strokeStyle = color
    ctx.lineWidth = (p.width + grow) * 2 * px
    ctx.beginPath()
    p.points.forEach((pt, i) => ctx[i ? 'lineTo' : 'moveTo'](toPx(pt.x), toPx(pt.z)))
    ctx.stroke()
  })
  stroke('#a98a5e', 0.3)
  stroke('#e4c992', 0)
  PATHS.forEach((p) => p.points.forEach((pt) => {
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,245,215,.55)' : 'rgba(150,115,75,.4)'
      ctx.beginPath()
      ctx.arc(toPx(pt.x + (rand() - 0.5) * p.width * 1.7), toPx(pt.z + (rand() - 0.5) * p.width * 1.7), (0.08 + rand() * 0.16) * px, 0, 7)
      ctx.fill()
    }
  }))

  // Plaza paving: concentric rings of slabs.
  const { x: sx, z: sz } = ZONES.spawn
  ctx.fillStyle = '#d9c7ab'
  ctx.beginPath(); ctx.arc(toPx(sx), toPx(sz), 10.5 * px, 0, 7); ctx.fill()
  ctx.strokeStyle = '#b39c7d'
  ctx.lineWidth = 0.1 * px
  for (const r of [3, 5.5, 8, 10.5]) {
    ctx.beginPath(); ctx.arc(toPx(sx), toPx(sz), r * px, 0, 7); ctx.stroke()
    const count = Math.round(r * 3.4)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + r
      ctx.beginPath()
      ctx.moveTo(toPx(sx + Math.cos(a) * (r - 2.5)), toPx(sz + Math.sin(a) * (r - 2.5)))
      ctx.lineTo(toPx(sx + Math.cos(a) * r), toPx(sz + Math.sin(a) * r))
      ctx.stroke()
    }
  }

  // Gallery and tower forecourts.
  for (const [zone, radius, fill] of [[ZONES.projects, 12.5, '#cdbfae'], [ZONES.contact, 8.5, '#d4c6ae'], [SOCIAL, SOCIAL.radius, '#cfc3b4']]) {
    ctx.fillStyle = fill
    ctx.beginPath(); ctx.arc(toPx(zone.x), toPx(zone.z), radius * px, 0, 7); ctx.fill()
    ctx.strokeStyle = 'rgba(120,100,80,.5)'
    ctx.lineWidth = 0.14 * px
    ctx.beginPath(); ctx.arc(toPx(zone.x), toPx(zone.z), (radius - 0.7) * px, 0, 7); ctx.stroke()
  }
  return canvas
}

const CORE_SPAN = 170

// Blends a sharper texture over the portfolio zones and darkens the ground when wet.
function terrainMaterial(far, core) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, map: far, flatShading: true })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCore = { value: core }
    shader.uniforms.uWet = world.uWet
    Object.assign(shader.uniforms, { uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uSnowMap: snowMap.uSnowMap, uYard: coverUniforms.uYard, ...surfaces, ...campfire, ...groundUniforms, uTime: world.uTime, uRain: world.uRain })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying vec3 vRockAt, vRockN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;\nvRockAt = position;\nvRockN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround;\nuniform sampler2D uCore;\nuniform float uWet;\nfloat groundGlint = 0.0, cliff = 0.0;\nvarying vec3 vRockAt, vRockN;\nuniform highp sampler2DArray uSurfColor, uSurfDetail;\nvec3 rockLean = vec3(0.0);\nfloat rockRough = 0.9;\n${SEASON_GLSL}\n${SNOW_GLSL}\n${YARD_GLSL}\n${CAMP_GLSL}\n${WASH_GLSL}\nuniform float uTime;\nvec3 freshLean = vec3(0.0);\nfloat freshRough = 0.9, fresh = 0.0;\nuniform vec3 uTop, uHorizon;\nuniform float uRain;\n${GROUND_GLSL}\n${TRODDEN_GLSL}`)
      .replace('#include <map_fragment>', `
        vec2 coreUv = vGround / ${CORE_SPAN.toFixed(1)} + 0.5;
        float inCore = 1.0 - smoothstep(0.42, 0.5, max(abs(coreUv.x - 0.5), abs(coreUv.y - 0.5)));
        vec4 ground = mix(texture2D(map, vMapUv), texture2D(uCore, vec2(coreUv.x, 1.0 - coreUv.y)), inCore);
        diffuseColor *= ground;
        diffuseColor.rgb *= 1.0 - uWet * 0.26;
        // The ground is painted from above, which smears down anything steep. Cliffs take their rock
        // from three sides instead, blended by which way they face, so its grain is never stretched.
        vec3 rockN = normalize(vRockN);
        // The painted ground is only winter's now, showing through its snow. The rest of the year has its own.
        fresh = 1.0 - smoothstep(0.35, 0.95, uSnow);
        if (fresh > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, freshGround(vRockAt, rockN, ground.rgb, freshLean, freshRough), fresh);
        cliff = smoothstep(0.84, 0.68, rockN.y);
        vec3 big = vRockAt / 5.2, small = vRockAt / 1.7, bx = dFdx(big), by = dFdy(big), sx = dFdx(small), sy = dFdy(small);
        if (cliff > 0.01) {
          vec3 side = pow(abs(rockN), vec3(5.0));
          side /= side.x + side.y + side.z;
          vec3 colour = vec3(0.0);
          float open_ = 0.0;
          for (int k = 0; k < 3; k++) {
            float w = k == 0 ? side.x : k == 1 ? side.y : side.z;
            if (w < 0.03) continue;
            ivec2 a = k == 0 ? ivec2(2, 1) : k == 1 ? ivec2(0, 2) : ivec2(0, 1);
            vec2 b = vec2(big[a.x], big[a.y]), s = vec2(small[a.x], small[a.y]);
            vec2 bdx = vec2(bx[a.x], bx[a.y]), bdy = vec2(by[a.x], by[a.y]), sdx = vec2(sx[a.x], sx[a.y]), sdy = vec2(sy[a.x], sy[a.y]);
            vec3 broad = textureGrad(uSurfColor, vec3(b, 2.0), bdx, bdy).rgb, close_ = textureGrad(uSurfColor, vec3(s, 2.0), sdx, sdy).rgb;
            vec3 d1 = textureGrad(uSurfDetail, vec3(b, 2.0), bdx, bdy).rgb, d2 = textureGrad(uSurfDetail, vec3(s, 2.0), sdx, sdy).rgb;
            colour += w * broad * close_ / 0.16;
            open_ += w * textureGrad(uSurfDetail, vec3(b, ${AO_LAYER}.0), bdx, bdy).b;
            vec2 lean2 = (d1.rg - 0.5) * 1.5 + (d2.rg - 0.5) * 0.9;
            rockLean[a.x] += w * lean2.x;
            rockLean[a.y] += w * lean2.y;
          }
          // Faint beds of paler and darker stone, tilted a little.
          float bed = sin((vRockAt.y + vRockAt.x * 0.12 - vRockAt.z * 0.07) * 1.9 + colour.r * 1.5) * 0.5 + 0.5;
          vec3 stone = vec3(0.25, 0.229, 0.2) * mix(0.8, 1.18, bed) * colour * mix(0.65, 1.0, open_);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, cliff);
        }`)
      // Autumn dries the meadows, and winter snow lies on everything above the waterline.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (cliff > 0.01) {
          // Smooth the coarse triangles, then let the rock's own relief shape the light.
          vec3 shaped = normalize(normalize(vRockN) * 1.0 + rockLean * 1.1);
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(shaped, 0.0)).xyz), cliff * 0.85));
        }
        // Slopes and banks are shaded smoothly too, or the ground's big triangles show as rows of spikes.
        float sloping = smoothstep(0.985, 0.93, normalize(vRockN).y) * (1.0 - cliff);
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(normalize(vRockN), 0.0)).xyz), max(sloping, fresh * (1.0 - cliff))));
        if (fresh > 0.0) {
          vec3 fine = normalize(normalize(vRockN) + freshLean * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition)) * 0.7));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(fine, 0.0)).xyz), fresh * (1.0 - cliff)));
          roughnessFactor = mix(roughnessFactor, freshRough, fresh);
        }
        diffuseColor.rgb = autumnDry(diffuseColor.rgb, uAutumn * 0.85);
        // Where snow doesn't lie, winter grass is bleached and rimed, not green.
        float living = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0, 0.0, 1.0) * uSnow;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.49, 0.44) * (0.6 + dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 1.1), living);
        float above = smoothstep(0.35, 1.0, seasonWorldPos(-vViewPosition).y);
        // Where the snow's been cleared, trodden patches and frozen ground show through.
        float bare = smoothstep(0.42, 0.62, yardAt(vGround).g + (texture2D(uSnowMap, vGround / 3.4).b - 0.5) * 1.5 + (texture2D(uSnowMap, vGround / 0.8).b - 0.45) * 0.4);
        vec3 trodColour = vec3(0.0);
        vec2 trodLean = vec2(0.0);
        float trodRough = 0.6, trod = uSnow > 0.02 ? trodden(vGround, length(fwidth(vGround)), trodColour, trodLean, trodRough) * uSnow * above * (1.0 - cliff) : 0.0;
        bare *= 1.0 - trod;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.23, 0.17) * (0.6 + diffuseColor.g), bare * uSnow * 0.75);
        diffuseColor.rgb = snowCover(diffuseColor.rgb, seasonWorldNormal(normal), uSnow * 0.8 * above * (1.0 - bare * 0.88));
        // Up close, the snow breaks into lumps, grain and glinting crystals.
        float reachSnow = uSnow * above * (1.0 - smoothstep(16.0, 34.0, length(vViewPosition))) * (1.0 - cliff);
        if (reachSnow > 0.01) {
          vec3 groundAt = seasonWorldPos(-vViewPosition), groundUp = seasonWorldNormal(normal);
          float pixel = length(fwidth(vGround)), pit;
          vec2 lean = snowLean(vGround, 1.0 - smoothstep(0.006, 0.05, pixel), pit);
          vec3 bumpy = normalize(groundUp + vec3(lean.x, 0.0, lean.y));
          normal = normalize((viewMatrix * vec4(mix(groundUp, bumpy, reachSnow * 0.8), 0.0)).xyz);
          diffuseColor.rgb *= mix(1.0, pit, reachSnow * 0.8);
          groundGlint = snowSparkle(groundAt, normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz), pixel) * reachSnow;
        }
        if (trod > 0.01) {
          diffuseColor.rgb = mix(diffuseColor.rgb, trodColour, trod);
          vec3 packed = normalize(normalize(vRockN) + vec3(trodLean.x, 0.0, trodLean.y));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(packed, 0.0)).xyz), trod));
          groundGlint *= 1.0 - trod * 0.8;
        }
        // Sand the sea has just left stays dark and glossy, and dries from the top of the beach down.
        if (vRockAt.y < 0.42) {
          float soaked = smoothstep(-0.1, -0.2, vRockAt.y), ragged = vRockAt.y + (texture2D(uSnowMap, vGround / 2.3).b - 0.45) * 0.07;
          if (soaked < 1.0) for (int k = 0; k < 7; k++) soaked = max(soaked, smoothstep(-0.012, 0.035, washAt(vGround, uTime - float(k) * 1.15) - ragged) * (1.0 - float(k) / 7.5));
          float sandy = 1.0 - smoothstep(0.3, 0.42, vRockAt.y);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.44, 0.43, 0.46), soaked * sandy);
          roughnessFactor = mix(roughnessFactor, 0.16, soaked * sandy);
        }
        // Packed snow and wet ground are smoother than grass, so they pick up a low sheen.
        roughnessFactor = mix(roughnessFactor, 0.62, uSnow * above);
        roughnessFactor = mix(roughnessFactor, trodRough, trod);`)
      .replace('#include <opaque_fragment>', `
        vec3 warm = campLight(vRockAt, seasonWorldNormal(normal));
        outgoingLight = besideLamp(outgoingLight, warm) + diffuseColor.rgb * warm;
        // Standing water mirrors what's above it, shivering in the wind and ringed by the rain. Hard ground
        // that's only wet does the same, faintly, at a slant.
        float sheen = film * uWet * (1.0 - uSnow) * fresh * (1.0 - cliff), pooled = puddled * fresh;
        if (max(sheen, pooled) > 0.01) {
          vec3 look = normalize(vRockAt - cameraPosition);
          vec2 shiver = (vec2(texture2D(uSnowMap, vGround * 0.6 + uTime * 0.02).r, texture2D(uSnowMap, vGround.yx * 0.6 - uTime * 0.016).r) - 0.5) * 0.035;
          float close_ = 1.0 - smoothstep(9.0, 20.0, length(vViewPosition));
          if (uRain > 0.02 && close_ > 0.0) shiver += rainRings(vGround) * 0.17 * close_ * min(1.0, uRain * 1.8) * (0.3 + 0.7 * pooled);
          vec3 flat_ = normalize(vec3(shiver.x, 1.0, shiver.y) + freshLean * 0.35 * (1.0 - pooled));
          vec3 up_ = reflect(look, flat_);
          vec3 seen = mix(uHorizon, uTop, pow(clamp(up_.y * 1.4, 0.0, 1.0), 0.6));
          // The ranks of trees all round stand between the water and the lower sky.
          float round_ = atan(up_.z, up_.x), line = 0.25 + (gNoise(vec2(round_ * 7.0, 2.0)) - 0.5) * 0.22 + (gNoise(vec2(round_ * 31.0, 5.0)) - 0.5) * 0.1;
          seen = mix(uHorizon * vec3(0.17, 0.21, 0.19), seen, smoothstep(line - 0.05, line + 0.06, up_.y + (1.0 - smoothstep(0.8, 2.0, vRockAt.y))));
          float slant = 1.0 - clamp(dot(-look, flat_), 0.0, 1.0);
          outgoingLight = mix(outgoingLight, seen, max(pooled * (0.06 + 0.94 * pow(slant, 3.2)) * 0.9, sheen * (0.05 + 0.85 * pow(slant, 3.6)) * 0.75));
        }
        outgoingLight += vec3(0.9, 0.96, 1.0) * groundGlint * (dot(reflectedLight.directDiffuse, vec3(1.7)) + 0.04);
        #include <opaque_fragment>`)
  }
  return material
}

export default function Terrain({ textureSize }) {
  const gl = useThree((s) => s.gl)
  const { geometry, vertices, indices, material } = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(SPAN, SPAN, SEG, SEG)
    geometry.rotateX(-Math.PI / 2)
    const position = geometry.attributes.position
    // Plane rows run north to south after rotation, matching the height grid.
    for (let i = 0; i < position.count; i++) position.setY(i, heights[i])
    geometry.computeVertexNormals()

    const texture = (span) => {
      const t = new THREE.CanvasTexture(paintGround(textureSize, span))
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
      return t
    }

    return {
      geometry,
      vertices: new Float32Array(position.array),
      indices: new Uint32Array(geometry.index.array),
      material: terrainMaterial(texture(SPAN), texture(CORE_SPAN)),
    }
  }, [gl, textureSize])

  return (
    <RigidBody type="fixed" colliders={false} friction={0.2}>
      <TrimeshCollider args={[vertices, indices]} />
      <mesh geometry={geometry} material={material} receiveShadow />
    </RigidBody>
  )
}
