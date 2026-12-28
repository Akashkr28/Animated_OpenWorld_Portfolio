import { useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { RigidBody, TrimeshCollider } from '@react-three/rapier'
import * as THREE from 'three'
import { AO_LAYER, SNOW_GLSL, snowMap, surfaces } from './textures'
import { coverUniforms, LOFTY_GLSL, YARD_GLSL } from './snowCover'
import { CAMP_GLSL, campfire } from './campfire'
import { WASH_GLSL } from './waves'
import { GROUND_GLSL, groundUniforms } from './ground'
import { heights, heightAt, meadowColor, meadowNoise, mulberry32, SEG, slopeAt, smoothstep, SPAN } from './heightfield'
import { PATHS, SOCIAL, ZONES } from './layout'
import { isTouchDevice } from '../../lib/device'
import { mirror } from './mirror'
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

// Water lying on the ground mirrors what stands round it: the picture of the surroundings, or on phones a plain sky
// over a line of trees, then the nearest lamp and the robot, who aren't in the picture. Rings from the rain and from
// his jets only lean its surface. Hard ground that's merely wet does the same, faintly, at a slant.
const POOLS = /* glsl */ `
        float sheen = film * max(uWet, puddled) * (1.0 - uSnow) * fresh * (1.0 - cliff), pooled = puddled * fresh;
        if (max(sheen, pooled) > 0.01) {
          vec3 look = normalize(vRockAt - cameraPosition);
          float away_ = length(vViewPosition), grain_ = length(fwidth(vGround)) * 0.6, close_ = 1.0 - smoothstep(16.0, 30.0, away_);
          vec2 shiver = (vec2(texture2D(uSnowMap, vGround * 0.6 + uTime * 0.02).r, texture2D(uSnowMap, vGround.yx * 0.6 - uTime * 0.016).r) - 0.5) * 0.03, rings = vec2(0.0);
          if (uRain > 0.01 && close_ > 0.0) rings = dripRings(vGround, min(1.0, uRain * mix(uRain, 1.0, 0.45) * 1.05), grain_, uTime, pooled > 0.05 ? 3 : 1) * close_ * mix(0.16, 0.62, pooled);
          rings += jetRings(vGround, uTime) * pooled * 0.4;
          vec3 flat_ = normalize(vec3(shiver.x + rings.x, 1.0, shiver.y + rings.y) + freshLean * 0.35 * (1.0 - pooled)), up_ = reflect(look, flat_);
          up_.y = abs(up_.y) + 0.015;
          vec3 seen = mix(uHorizon, uTop, pow(clamp(up_.y * 1.4, 0.0, 1.0), 0.6));
          ${isTouchDevice() ? '' : 'if (uMirrorOn < 0.5) {'}
          // The ranks of trees all round stand between the water and the lower sky.
          float round_ = atan(up_.z, up_.x), line = 0.25 + (gNoise(vec2(round_ * 7.0, 2.0)) - 0.5) * 0.22 + (gNoise(vec2(round_ * 31.0, 5.0)) - 0.5) * 0.1;
          seen = mix(uHorizon * vec3(0.17, 0.21, 0.19), seen, smoothstep(line - 0.05, line + 0.06, up_.y + (1.0 - smoothstep(0.8, 2.0, vRockAt.y))));
          ${isTouchDevice() ? '' : `} else {
            // Aimed as if everything in the picture stood 12 m from where it was taken, so it lies where it should.
            vec3 from_ = vRockAt - uMirrorAt, ray_ = normalize(up_);
            float b_ = dot(from_, ray_), c_ = dot(from_, from_) - 144.0;
            seen = min(textureLod(uMirror, c_ < 0.0 ? from_ + ray_ * (sqrt(b_ * b_ - c_) - b_) : ray_, pooled > 0.05 ? 0.7 : 3.0).rgb, vec3(1.6));
          }`}
          // The side of a ring that leans this way looks up past the trees to the open sky, and the other side to the dark.
          float tips = dot(rings, -normalize(look.xz + 1e-4)) * pooled;
          seen = mix(seen * (1.0 - 0.45 * smoothstep(0.02, 0.3, -tips)), mix(uHorizon, uTop, 0.35), 0.72 * smoothstep(0.03, 0.36, tips));
          // The lamp: a flame, drawn out downward by the water's own unevenness.
          seen += lampMirror(vRockAt, normalize(up_)) * mix(0.35, 1.0, pooled);
          vec3 beam_ = normalize(up_);
          if (pooled > 0.05) seen = himMirror(vRockAt, beam_, seen);
          float slant = 1.0 - clamp(dot(-look, normalize(mix(vec3(0.0, 1.0, 0.0), flat_, 0.6))), 0.0, 1.0);
          outgoingLight = mix(outgoingLight, seen, max(pooled * (0.085 + 0.915 * pow(slant, 2.35)) * mix(0.86, 0.96, deep_), sheen * (0.04 + 0.8 * pow(slant, 3.4)) * 0.62));
        }`

const MIRRORED = /* glsl */ `
  ${isTouchDevice() ? '' : 'uniform samplerCube uMirror;\n  uniform float uMirrorOn;\n  uniform vec3 uMirrorAt;'}
  vec3 lampMirror(vec3 at, vec3 r) {
    vec4 lamp;
    vec3 to;
    if (!nearestPost(at, lamp, to)) return vec3(0.0);
    float d = length(to);
    vec2 side = normalize(to.xz + 1e-4);
    float across = dot(r.xz, vec2(-side.y, side.x)) * d, along = dot(r.xz, side), rise = (r.y / max(along, 0.02)) * length(to.xz) - to.y;
    return vec3(1.0, 0.5, 0.15) * uPostLight.x * step(0.0, along) * exp(-across * across * 34.0) * exp(-rise * rise * 1.7) * 1.5 * (1.0 - smoothstep(9.0, 14.0, d));
  }
  // The robot is left out of the picture, so his shape is worked out here: two balls, his visor, and his jets.
  float ballHit(vec3 o, vec3 d, vec3 c, float r) { vec3 q = o - c; float b = dot(q, d), h = b * b - dot(q, q) + r * r; return h < 0.0 ? -1.0 : -b - sqrt(h); }
  vec3 himMirror(vec3 at, vec3 r, vec3 seen) {
    vec3 him = uHim.xyz;
    if (distance(at.xz, him.xz) > 7.0) return seen;
    float a = ballHit(at, r, him + vec3(0.0, 0.68, 0.0), 0.35), b = ballHit(at, r, him + vec3(0.0, 1.38, 0.0), 0.44);
    float t = a > 0.0 && (b < 0.0 || a < b) ? a : b;
    if (t > 0.0) {
      vec3 n = normalize(at + r * t - him - vec3(0.0, t == a ? 0.68 : 1.38, 0.0));
      seen = mix(uHorizon, uTop, 0.4) * vec3(0.95, 0.95, 0.93) * (0.4 + 0.45 * max(n.y, 0.0) + 0.2 * max(-n.y, 0.0));
    }
    // What glows on him: jets underneath, and the light in his chest.
    vec3 jet = him + vec3(0.0, 0.2, 0.0) - at;
    float off = length(cross(jet, r));
    return seen + vec3(0.2, 0.75, 1.0) * uHim.w * (exp(-off * off * 60.0) * 0.9 + exp(-off * off * 7.0) * 0.16) * step(0.0, dot(jet, r));
  }`

// Snow on rock. It isn't blended over it but given a height of its own: it fills cracks and shelves, holds where
// the slope lets it, and is torn at two sizes, so it ends in a hard, broken edge with a little shade under it.
const CRAG = /* glsl */ `
        if (crag > 0.01) {
          vec3 shaped = normalize(normalize(vRockN) + rockLean * 1.1);
          // Measured along the face on anything steep, or its edges would be dragged out down the slope.
          vec3 face_ = normalize(vRockN);
          vec2 along_ = normalize(vec2(-face_.z, face_.x) + 1e-4), on_ = mix(vGround, vec2(dot(vGround, along_), vRockAt.y * 1.25), smoothstep(0.86, 0.72, face_.y));
          float far_ = length(vViewPosition), wide_ = texture2D(uSnowMap, on_ / 13.0 + 0.3).b - 0.45, tear = texture2D(uSnowMap, on_ / 4.6).b - 0.45, fine_ = texture2D(uSnowMap, on_.yx / 0.9).b - 0.45;
          float lofty = smoothstep(23.0, 32.0, vRockAt.y), stripped = lofty * (1.0 - smoothstep(0.0, 0.16, loftyDepth(vGround)));
          float held = snowHere * 1.3 - 1.02 + (face_.y - 0.8) * 2.4 + (shaped.y - face_.y) * 0.75 + (1.0 - cragOpen) * 0.5 + shelf * 0.55 + wide_ * 1.7 + tear * 0.75 + fine_ * 0.3 * (1.0 - smoothstep(14.0, 45.0, far_)) - stripped * 0.7;
          float soft = clamp(fwidth(held) * 0.8, 0.02, 0.3);
          snowy = smoothstep(-soft, soft, held) * smoothstep(0.02, 0.2, snowHere) * above;
          diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(-0.22, 0.0, held) * (1.0 - snowy) * crag * snowHere;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.9), snowy * crag);
          vec3 resting = normalize(mix(shaped, normalize(vRockN), snowy * 0.85));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(resting, 0.0)).xyz), crag * 0.96));
        }`

// Blends a sharper texture over the portfolio zones and darkens the ground when wet.
function terrainMaterial(far, core) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, map: far, flatShading: true })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCore = { value: core }
    shader.uniforms.uWet = world.uWet
    Object.assign(shader.uniforms, { uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uSnowMap: snowMap.uSnowMap, uYard: coverUniforms.uYard, uDrift: coverUniforms.uDrift, ...surfaces, ...campfire, ...groundUniforms, ...(isTouchDevice() ? {} : { uMirror: mirror.uMirror, uMirrorOn: mirror.uMirrorOn }), uTime: world.uTime, uRain: world.uRain })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGround;\nvarying vec3 vRockAt, vRockN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position.xz;\nvRockAt = position;\nvRockN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vGround;\nuniform sampler2D uCore;\nuniform float uWet;\nfloat groundGlint = 0.0, cliff = 0.0, crag = 0.0, cragOpen = 1.0, shelf = 0.0, snowHere = 0.0;\nvarying vec3 vRockAt, vRockN;\nuniform highp sampler2DArray uSurfColor, uSurfDetail;\nvec3 rockLean = vec3(0.0);\nfloat rockRough = 0.9;\n${SEASON_GLSL}\n${SNOW_GLSL}\n${YARD_GLSL}\n${LOFTY_GLSL}\n${CAMP_GLSL}\n${WASH_GLSL}\nuniform float uTime;\nvec3 freshLean = vec3(0.0);\nfloat freshRough = 0.9, fresh = 0.0;\nuniform vec3 uTop, uHorizon;\nuniform float uRain;\n${GROUND_GLSL}\n${TRODDEN_GLSL}\n${MIRRORED}`)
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
        if (fresh > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, freshGround(vRockAt, rockN, freshLean, freshRough), fresh);
        cliff = smoothstep(0.84, 0.68, rockN.y);
        // The mountain and every steep bank are rock too, laid the same way.
        crag = max(cliff, stonyAt(vRockAt, rockN, texture2D(uPaths, vGround / ${SPAN.toFixed(1)} + 0.5).r));
        snowHere = snowAt(vRockAt.y + (texture2D(uSnowMap, vGround / 9.0).b - 0.45) * 9.0);
        vec3 big = vRockAt / 5.2, small = vRockAt / 1.7, bx = dFdx(big), by = dFdy(big), sx = dFdx(small), sy = dFdy(small);
        if (crag > 0.01) {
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
          // Beds that weather at different rates leave the hillside in low steps, wherever it slopes.
          float broken = texture2D(uSnowMap, vGround / 6.1).b, rise = (vRockAt.y + vRockAt.x * 0.1 - vRockAt.z * 0.07 + (broken - 0.45) * 2.6) / 1.35, in_ = fract(rise), sloped = smoothstep(0.96, 0.88, rockN.y) * (1.0 - smoothstep(0.12, 0.4, fwidth(rise)));
          shelf = smoothstep(0.02, 0.14, in_) * (1.0 - smoothstep(0.3, 0.62, in_)) * sloped;
          float under = smoothstep(0.84, 0.97, in_) * sloped;
          rockLean.y += shelf * 0.7 - under * 0.55;
          cragOpen = open_ * (1.0 - under * 0.5);
          vec3 stone = vec3(0.25, 0.229, 0.2) * mix(0.8, 1.18, bed) * colour * mix(0.5, 1.0, cragOpen);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone * (1.0 - uWet * 0.3), crag);
        }`)
      // Autumn dries the meadows, and winter snow lies on everything above the waterline.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float snowy = 0.0;
        // Slopes and banks are shaded smoothly too, or the ground's big triangles show as rows of spikes.
        float sloping = smoothstep(0.985, 0.93, normalize(vRockN).y) * (1.0 - crag);
        normal = normalize(mix(normal, normalize((viewMatrix * vec4(normalize(vRockN), 0.0)).xyz), max(sloping, fresh * (1.0 - crag))));
        if (fresh > 0.0) {
          vec3 fine = normalize(normalize(vRockN) + freshLean * (1.0 - smoothstep(30.0, 90.0, length(vViewPosition)) * 0.7));
          normal = normalize(mix(normal, normalize((viewMatrix * vec4(fine, 0.0)).xyz), fresh * (1.0 - crag)));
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
        float trodRough = 0.6, lies = max(uSnow, snowHere * step(24.0, vRockAt.y)), trod = lies > 0.02 ? trodden(vGround, length(fwidth(vGround)), trodColour, trodLean, trodRough) * lies * above * (1.0 - cliff) : 0.0;
        bare *= 1.0 - trod;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.23, 0.17) * (0.6 + diffuseColor.g), bare * uSnow * 0.75);
        diffuseColor.rgb = snowCover(diffuseColor.rgb, seasonWorldNormal(normal), uSnow * 0.8 * above * (1.0 - bare * 0.88) * (1.0 - crag));
${CRAG}
        // Up close, the snow breaks into lumps, grain and glinting crystals.
        float reachSnow = mix(uSnow * above, snowy, crag) * (1.0 - smoothstep(16.0, 34.0, length(vViewPosition)));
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
        roughnessFactor = mix(roughnessFactor, 0.62, mix(uSnow * above, snowy, crag));
        roughnessFactor = mix(roughnessFactor, trodRough, trod);`)
      .replace('#include <opaque_fragment>', `
        vec3 warm = campLight(vRockAt, seasonWorldNormal(normal));
        outgoingLight = besideLamp(outgoingLight, warm) + diffuseColor.rgb * warm;
        ${POOLS}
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
