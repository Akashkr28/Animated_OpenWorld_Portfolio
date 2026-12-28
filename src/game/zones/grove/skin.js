import * as THREE from 'three'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { mulberry32 } from '../../world/heightfield'
import { GROVE } from '../../world/layout'
import { AO_LAYER, snowMap, surfaces } from '../../world/textures'
import { SEASON_GLSL, world } from '../../world/uniforms'
import { LEAN } from '../cabin/materials'
import { CRACK_GLSL } from '../mill/plaster'

// One picture for each stone, four across and two down. Made up for this island: they're not letters
// or signs from anywhere. Drawn soft, so each groove's slope can be read straight off it.
const W = 256, H = 384, ACROSS = 4
const TURN = Math.PI * 2
const SIGNS = [
  // Sunrise: arcs opening over a line, with rays.
  (c) => { for (const r of [26, 50, 74]) c.arc(128, 214, r, Math.PI, TURN); for (let k = 0; k < 5; k++) { const a = Math.PI * (1 + (k + 0.5) / 5); line(c, [128 + Math.cos(a) * 88, 214 + Math.sin(a) * 88], [128 + Math.cos(a) * 112, 214 + Math.sin(a) * 112]) } line(c, [44, 236], [212, 236]); dots(c, [[84, 262], [128, 270], [172, 262]]) },
  // Rain into the sea: falling strokes over waves.
  (c) => { for (const [x, y] of [[80, 92], [112, 76], [144, 92], [176, 76]]) line(c, [x, y], [x - 9, y + 54]); for (const y of [190, 222, 254]) wave(c, y, 11) ; dots(c, [[128, 292]]) },
  // The way home: a path winding up to a ring.
  (c) => { ring(c, 128, 96, 30); ring(c, 128, 96, 8); c.moveTo(128, 128); c.bezierCurveTo(214, 164, 42, 214, 128, 250); c.bezierCurveTo(160, 266, 164, 286, 148, 312); dots(c, [[74, 162], [186, 232], [76, 262]]) },
  // Two moons facing, with a star between.
  (c) => { c.moveTo(108, 100); c.arc(128, 192, 94, -1.784, 1.784, true); c.moveTo(148, 100); c.arc(128, 192, 94, -1.358, 1.358); for (let k = 0; k < 4; k++) { const a = (k / 4) * TURN; line(c, [128 + Math.cos(a) * 12, 192 + Math.sin(a) * 12], [128 + Math.cos(a) * 40, 192 + Math.sin(a) * 40]) } dots(c, [[128, 82], [128, 302]]) },
  // The crystal: a tall lozenge in another, hanging over three steps.
  (c) => { shape(c, [[128, 62], [170, 138], [128, 230], [86, 138]]); shape(c, [[128, 98], [148, 140], [128, 186], [108, 140]]); line(c, [96, 254], [160, 254]); line(c, [80, 278], [176, 278]); line(c, [62, 302], [194, 302]) },
  // A seed: a coil inside a leaf.
  (c) => { c.moveTo(128, 66); c.bezierCurveTo(212, 136, 206, 232, 128, 284); c.bezierCurveTo(50, 232, 44, 136, 128, 66); coil(c, 128, 184, 2.4, 40); line(c, [128, 284], [128, 322]) },
  // Stars joined up by whoever slept here.
  (c) => { const s = [[72, 108], [118, 82], [170, 122], [146, 186], [184, 244], [116, 272], [74, 214]]; s.slice(1).forEach((p, k) => { const q = s[k], l = Math.hypot(p[0] - q[0], p[1] - q[1]), u = [(p[0] - q[0]) / l, (p[1] - q[1]) / l]; line(c, [q[0] + u[0] * 15, q[1] + u[1] * 15], [p[0] - u[0] * 15, p[1] - u[1] * 15]) }); for (const p of s) ring(c, p[0], p[1], 7) },
  // The hill: peaks inside peaks, with a coiled wind above.
  (c) => { for (const k of [0, 28, 56]) { c.moveTo(48 + k, 262); c.lineTo(128, 150 + k); c.lineTo(208 - k, 262) } coil(c, 128, 98, 2, 34); line(c, [48, 284], [208, 284]) },
]
const line = (c, a, b) => { c.moveTo(...a); c.lineTo(...b) }
const ring = (c, x, y, r) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, TURN) }
const dots = (c, list) => list.forEach(([x, y]) => ring(c, x, y, 2.5))
const shape = (c, list) => { list.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.closePath() }
const wave = (c, y, high) => { for (let x = 52; x <= 204; x += 4) c[x === 52 ? 'moveTo' : 'lineTo'](x, y + Math.sin((x - 52) * 0.0827) * high) }
const coil = (c, x, y, turns, r) => { for (let k = 0; k <= 70; k++) { const a = (k / 70) * turns * TURN, q = 3 + (r - 3) * (k / 70); c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q, y + Math.sin(a) * q) } }

function carvings(signs) {
  const canvas = document.createElement('canvas'), rand = mulberry32(691)
  canvas.width = W * ACROSS; canvas.height = H * 2
  const c = canvas.getContext('2d')
  c.fillStyle = '#000'
  c.fillRect(0, 0, canvas.width, canvas.height)
  signs.forEach((draw, i) => {
    c.save()
    c.translate((i % ACROSS) * W, Math.floor(i / ACROSS) * H)
    c.beginPath(); c.rect(0, 0, W, H); c.clip()
    c.strokeStyle = '#fff'; c.lineCap = c.lineJoin = 'round'
    // Wide and faint, then narrow and deep, for a groove with sloping sides.
    for (const [width, alpha, blur] of [[15, 0.45, 2.5], [8, 1, 1.4]]) { c.filter = `blur(${blur}px)`; c.globalAlpha = alpha; c.lineWidth = width; c.beginPath(); draw(c); c.stroke() }
    c.filter = 'blur(8px)'
    c.fillStyle = '#000'
    for (let k = 0; k < 6; k++) { c.globalAlpha = 0.2 + rand() * 0.35; c.beginPath(); c.arc(rand() * W, rand() * H, 10 + rand() * 20, 0, 7); c.fill() }
    c.restore()
  })
  const t = new THREE.CanvasTexture(canvas)
  t.anisotropy = 8
  return t
}

// Old weathered rock for every stone in the ring. `awake` holds how brightly each one's carving glows.
// `built` is the temple's pale limestone: rain has streaked it, and `aShade` darkens its joints and flutes. `moss` goes below 0 for places too cold for it.
export function stoneSkin({ signs = SIGNS, color = '#958d81', built = false, moss = built ? 0.045 : 0.1, glow = ['vec3(0.3, 0.92, 0.86)', 'vec3(0.1, 0.5, 0.52)'] } = {}) {
  const awake = new Float32Array(GROVE.count), uSigns = { value: carvings(signs) }
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.93 })
  m.userData = { awake, signs: uSigns.value }
  m.customProgramCacheKey = () => `old-stone-${built}-${moss}`
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, surfaces, campfire, snowMap, { uSigns, uAwake: { value: awake }, uTime: world.uTime, uWet: world.uWet, uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRest, aRestN;
        attribute vec2 aFace;
        attribute float aUp, aStone;
        ${built ? 'attribute float aShade;\n        varying float vShade;' : ''}
        uniform float uAwake[${GROVE.count}];
        varying vec3 vRest, vRestN;
        varying vec2 vFace;
        varying float vUpon, vAwake;
        flat varying float vStone;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRest = aRest; vRestN = aRestN; vFace = aFace; vUpon = aUp; vStone = aStone;${built ? ' vShade = aShade;' : ''}
        vAwake = uAwake[int(aStone)];`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray uSurfColor, uSurfDetail;
        uniform sampler2D uSigns, uSnowMap;
        uniform float uTime, uWet;
        varying vec3 vRest, vRestN;
        varying vec2 vFace;
        varying float vUpon, vAwake;
        flat varying float vStone;
        ${built ? 'varying float vShade;' : ''}
        float cut = 0.0, halo = 0.0, mossy = 0.0, wetFoot = 0.0;
        ${SEASON_GLSL}
        ${CAMP_GLSL}
        ${CRACK_GLSL}
        // The same sign is cut in both faces, and reads the right way round from either.
        float carved(vec2 at, float side, float soft) {
          vec2 uv = vec2((at.x - 0.5) * side + 0.5, at.y);
          if (min(uv.x, uv.y) < 0.02 || max(uv.x, uv.y) > 0.98 || fract(vStone) > 0.25) return 0.0;
          float k = floor(vStone + 0.1);
          return textureLod(uSigns, (vec2(mod(k, ${ACROSS}.0), 1.0 - floor(k / ${ACROSS}.0)) + uv) / vec2(${ACROSS}.0, 2.0), soft).r;
        }`)
      .replace('void main() {', `${LEAN}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 restN = normalize(vRestN), f3 = abs(restN);
        vec2 on = f3.z > max(f3.x, f3.y) ? vRest.yx : f3.x > f3.y ? vRest.yz : vRest.xz; // turned, so the beds lie level
        on += floor(vStone) * ${built ? 'vec2(0.0, 3.7)' : '3.7'};
        vec3 grain = texture(uSurfColor, vec3(on / 1.15, 2.0)).rgb / 0.4, data = texture(uSurfDetail, vec3(on / 1.15, 2.0)).rgb;
        float open_ = texture(uSurfDetail, vec3(on / 1.15, ${AO_LAYER}.0)).b, side = restN.z > 0.0 ? 1.0 : -1.0, flat_ = smoothstep(0.5, 0.78, f3.z), px_ = length(fwidth(on));
        float level = clamp(log2(max(px_ / 0.0026, 1.0)), 0.0, 6.0);
        cut = carved(vFace, side, level) * flat_;
        halo = carved(vFace, side, max(level, 4.6)) * flat_;
        const float e = 0.011;
        vec2 slope = vec2(carved(vFace + vec2(e, 0.0), side, level) - carved(vFace - vec2(e, 0.0), side, level), carved(vFace + vec2(0.0, e), side, level) - carved(vFace - vec2(0.0, e), side, level)) * flat_;
        float broad = texture2D(uSnowMap, on * 0.23 + 0.2).b, blotch = texture2D(uSnowMap, on * 0.6 + 0.5).b, fine = texture2D(uSnowMap, on * 2.1).b;

        // Long cracks along the beds, with hairlines running off them.
        vec2 bend = (vec2(blotch, broad) - 0.45) * 0.6 + (fine - 0.45) * 0.12;
        float crack = (1.0 - smoothstep(0.006, 0.026 + px_ * 1.6, crackAt(on * vec2(0.75, 1.5) + bend, 997.0))) * smoothstep(0.36, 0.5, broad * 0.5 + blotch * 0.5);
        crack = max(crack, (1.0 - smoothstep(0.004, 0.03 + px_ * 3.5, crackAt(on * vec2(3.1, 4.3) + bend * 1.8, 997.0))) * smoothstep(0.46, 0.6, blotch) * 0.5 * (1.0 - smoothstep(0.006, 0.02, px_)));

        diffuseColor.rgb *= mix(vec3(1.0), grain, ${built ? '0.55' : '0.9'}) * mix(0.55, 1.0, open_) * (0.72 + broad * 0.34 + blotch * 0.26);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.07, 0.97, 0.84), smoothstep(0.42, 0.6, broad));
        diffuseColor.rgb *= (1.0 - cut * 0.6) * (1.0 - crack * 0.72);

        ${built ? `diffuseColor.rgb *= vShade;` : ''}
        // Crusts of lichen: pale rosettes with darker middles, and here and there a spot of rust orange.
        vec3 outN = seasonWorldNormal(normalize(vNormal));
        ${built ? `// Rain runs down the same way for centuries and leaves long black streaks, with rusty ones among them.
        float streak = texture2D(uSnowMap, vec2(on.y * 0.31 + 0.13, on.x * 0.035)).b * 0.55 + texture2D(uSnowMap, vec2(on.y * 1.7, on.x * 0.085 + 0.4)).b * 0.45;
        float upright = 1.0 - smoothstep(0.35, 0.75, abs(outN.y));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.385, 0.36), smoothstep(0.45, 0.62, streak + (broad - 0.45) * 0.45) * (0.15 + 0.85 * upright) * 0.78);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.04, 0.83, 0.58), smoothstep(0.5, 0.68, texture2D(uSnowMap, vec2(on.y * 0.62 + 0.7, on.x * 0.07)).b + (blotch - 0.45) * 0.4) * upright * 0.5);` : ''}
        vec2 spot = on * 4.6 + (vec2(fine, blotch) - 0.45) * 0.55, id = floor(spot);
        float crust = 0.0, orange = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = id + vec2(float(i), float(j)), h = cellHash(c);
          float big = h.x * h.y * 0.95 * smoothstep(0.38, 0.55, texture2D(uSnowMap, (c + 0.5) / 4.6 * 0.23 + 0.7).b + (h.x - 0.5) * 0.3), d = length(spot - c - 0.2 - h * 0.6);
          float disc = (1.0 - smoothstep(big * 0.8, big + 0.03, d)) * step(0.1, big) * (0.62 + 0.38 * smoothstep(big * 0.25, big * 0.8, d));
          if (disc > crust) { crust = disc; orange = step(0.8, fract(h.x * 17.3)); }
        }
        crust *= smoothstep(0.1, 0.7, vUpon) * (1.0 - cut * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.4, 0.43, 0.33), vec3(0.47, 0.25, 0.05), orange) * (0.65 + fine * 0.75), crust * ${built ? '0.5' : '0.78'});

        // Moss keeps to the side away from the sun, which is north and a little west, and creeps up from the soil.
        float shaded = smoothstep(-0.05, 0.85, dot(outN, normalize(vec3(-0.4, 0.3, -0.87)))), low = 1.0 - smoothstep(0.0, 0.85, vUpon);
        mossy = smoothstep(0.5, 0.72, shaded * (0.5 + 0.18 * (1.0 - smoothstep(0.6, 2.2, vUpon))) + low * 0.34 + max(outN.y, 0.0) * 0.12 + (blotch - 0.45) * 0.75 + (fine - 0.45) * 0.45 + crack * 0.12 + cut * 0.06 + (${moss.toFixed(3)}));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.085, 0.02), vec3(0.17, 0.225, 0.055), fine) * (1.0 + uSpring * 0.35), mossy * 0.88);

        // The foot stays dark with damp drawn up from the ground, ragged at the top.
        wetFoot = 1.0 - smoothstep(0.08, 0.62, vUpon + (blotch - 0.45) * 0.7);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.47, 0.44, 0.41), max(wetFoot, uWet * 0.6 * (1.0 - uSnow)));
        diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(-0.05, 0.22, vUpon));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = lean(normal, on, (data.rg - 0.502) * 2.1 * (1.0 - mossy * 0.4));
        normal = lean(normal, vFace * vec2(1.0, 1.0), slope * 1.5);
        vec3 stoneUp = seasonWorldNormal(normal);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.91), snowAt(seasonWorldPos(-vViewPosition).y) * smoothstep(0.42, 0.74, stoneUp.y + (fine - 0.45) * 0.5));
        roughnessFactor = mix(mix(0.92, 0.98, mossy), 0.45, max(wetFoot * 0.7, uWet * 0.7) * (1.0 - uSnow));`)
      .replace('#include <opaque_fragment>', `
        outgoingLight += diffuseColor.rgb * campLight(seasonWorldPos(-vViewPosition), seasonWorldNormal(normal));
        // Light wells up out of the grooves, brightest at the bottom, and soaks a little into the rock beside them.
        float breath = vAwake * (0.86 + 0.14 * sin(uTime * 0.9 + vStone * 2.4));
        outgoingLight += (${glow[0]} * smoothstep(0.3, 0.95, cut) * 0.85 + ${glow[1]} * halo * 0.55) * breath;
        #include <opaque_fragment>`)
  }
  return m
}
