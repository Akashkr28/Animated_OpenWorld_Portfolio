import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import SharedShader from './SharedShader'
import { env } from './environment'
import { LIP, RIVER } from './layout'
import { SKY_GLSL, world } from './uniforms'
import { coverUniforms, LAND_GLSL } from './snowCover'
import { rainUniforms, RIPPLES_GLSL } from './rain'
import { snowMap, surfaces } from './textures'
import { decksGLSL } from '../zones/bridges/frame'
import { LAMPS_GLSL, ROCKS_GLSL, seaUniforms } from './seaMaps'
import { across, LANDS, lip, out, spot, wide, FALL } from '../zones/falls/place'

const n = (v) => v.toFixed(4)
const vertexShader = /* glsl */ `
  attribute vec4 aRiver;
  attribute vec3 aWay;
  varying vec4 vRiver;
  varying vec3 vWay, vWorld;
  void main() {
    vRiver = aRiver;
    vWay = aWay;
    vWorld = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  ${SKY_GLSL}
  uniform float uTime, uRain, uSnow, uFogNear, uFogFar;
  uniform sampler2D uSeaMap;
  uniform highp sampler2DArray uSurfColor;
  varying vec4 vRiver; // metres across, seconds downstream, how steep, half its width
  varying vec3 vWay, vWorld; // the way it flows, and how much of it is there

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  ${LAND_GLSL}
  ${ROCKS_GLSL}
  ${decksGLSL(['river'])}
  ${LAMPS_GLSL}
  ${RIPPLES_GLSL}

  // One size of rounded stones lying loose on whatever is under them. Returns colour, and in w how much
  // of this spot a stone covers. dip darkens the gaps where they sit.
  vec4 cobbles(vec2 p, float size, float many, inout float dip) {
    vec2 q = p / size, cell = floor(q), f = q - cell;
    vec4 found = vec4(0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), k = cell + g;
      float id = hash(k + size), id2 = hash(k + 31.0);
      if (id > many) continue;
      vec2 d = f - g - vec2(hash(k + 7.0), hash(k + 17.0)) * 0.7 - 0.15;
      float turn = id2 * 3.14, c = cos(turn), n_ = sin(turn);
      d = vec2(c * d.x + n_ * d.y, (c * d.y - n_ * d.x) * (1.2 + id2 * 0.5));
      float r = length(d) / (0.3 + 0.24 * hash(k + 3.0)) * (1.0 + 0.1 * sin(atan(d.y, d.x) * 3.0 + id * 20.0));
      dip *= mix(0.5, 1.0, smoothstep(0.85, 1.4, r));
      float on = 1.0 - smoothstep(0.88, 1.0, r);
      if (on <= found.w * 0.99) continue;
      vec3 tone = mix(vec3(0.17, 0.165, 0.18), vec3(0.42, 0.37, 0.32), id2);
      if (hash(k + 9.0) > 0.75) tone = vec3(0.2, 0.25, 0.24);
      if (hash(k + 11.0) > 0.88) tone = vec3(0.5, 0.49, 0.48);
      float lit = 0.5 + 0.6 * sqrt(max(1.0 - r * r, 0.0)) - 0.22 * dot(d, vec2(0.7, -0.6)) / 0.4;
      found = vec4(tone * lit, on);
    }
    return found;
  }
  // The river's bed: gravel, then pebbles, then cobbles on top.
  vec3 bed(vec2 p, float blur) {
    vec3 grit = textureLod(uSurfColor, vec3(p * 0.7, 2.0), blur).rgb / 0.42;
    vec3 c = vec3(0.27, 0.235, 0.2) * mix(0.6, 1.25, noise(p * 9.0)) * (0.8 + 0.4 * noise(p * 0.7));
    float dip = 1.0;
    if (blur < 4.5) { vec4 small = cobbles(p, 0.26, 0.85, dip); c = mix(c * dip, small.rgb, small.w); }
    dip = 1.0;
    vec4 big = cobbles(p + 5.0, 0.85, 0.62, dip);
    return mix(c * dip, big.rgb, big.w) * mix(vec3(1.0), grit, 0.6);
  }

  void main() {
    float s = vRiver.x, width = vRiver.w, a = clamp(abs(s) / width, 0.0, 1.3);
    vec2 way = normalize(vWay.xy), side = vec2(-way.y, way.x), p = vWorld.xz;
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 view = toCam / dist;
    float near = 1.0 - smoothstep(25.0, 110.0, dist);

    // aRiver.y counts the seconds the water takes to get here, so the whole pattern moves at one rate
    // and stretches where the river runs fast. It never shears apart, however long the game runs.
    // The middle runs a little ahead of the edges, by a set amount.
    float t = vRiver.y + a * a * 0.35;
    vec4 r1 = texture2D(uSeaMap, vec2(s / 4.6, (t - uTime) * 0.36)), r2 = texture2D(uSeaMap, vec2(s / 2.1 + 0.37 + r1.r * 0.06, (t - uTime * 1.22) * 0.71));
    float rapid = smoothstep(0.05, 0.3, vRiver.z);
    vec2 slope = ((r1.rg - 0.502) * 0.5 + (r2.rg - 0.502) * 0.45) * (1.0 + rapid * 0.9);

    // Under the falls: rings pushed out from where the water lands, breaking up as they go.
    vec2 q = p - vec2(${n(lip.x)}, ${n(lip.z)});
    float fs = dot(q, vec2(${across.map(n)})), fd = dot(q, vec2(${out.map(n)})) - ${n(LANDS)};
    float hit = length(vec2(max(abs(fs) - ${n(wide(FALL) * 0.8)}, 0.0), fd)), pool = 0.0, churn = 0.0;
    if (hit < 13.0 && abs(vWorld.y - ${n(RIVER[LIP[1]].y - 0.6)}) < 2.0) {
      pool = 1.0 - smoothstep(6.0, 13.0, hit);
      float grit = noise(p * 1.3 - uTime * 0.7) * 0.6 + noise(p * 3.7 + uTime * 0.9) * 0.4;
      churn = 1.0 - smoothstep(0.5, 3.4, hit + (grit - 0.5) * 2.6);
      float ring = sin(hit * 5.2 - uTime * 5.5 + grit * 2.4);
      vec2 from = normalize(vec2(fs - clamp(fs, -2.4, 2.4), fd) + 1e-3);
      slope += from * ring * 0.16 * pool * exp(-hit * 0.16);
    }
    // Back from flow to island directions.
    vec3 nrm = normalize(vec3(-(side * slope.x + way * slope.y).x, 1.0, -(side * slope.x + way * slope.y).y));
    if (uRain > 0.02 && uSnow < 0.5) { vec2 rings = dripRings(p, uRain * uRain, dist * 0.0015, uTime, 2) * 0.4 * near; nrm = normalize(nrm + vec3(rings.x, 0.0, rings.y)); }

    // Stones first, seen through the water: the view bends at the surface and the ripples shake it.
    float deep = 0.12 + 0.95 * (1.0 - min(a * a, 1.0)) + pool * 0.8;
    vec3 down = refract(-view, nrm, 0.75);
    vec2 under = p + down.xz * (deep / max(-down.y, 0.25));
    vec3 stones = bed(under, clamp(log2(1.0 + dist * 0.35), 0.0, 6.0));
    float daylight = 0.16 + 0.84 * (1.0 - uNight), path = deep / max(-down.y, 0.3);
    float ripples = pow(1.0 - abs(r1.b + texture2D(uSeaMap, under / 1.9 + uTime * 0.02).b - 1.0), 8.0);
    vec3 floor_ = stones * (1.0 + ripples * 0.55 * (1.0 - uNight));
    vec3 body = mix(vec3(0.03, 0.2, 0.25), vec3(0.07, 0.34, 0.36), a);
    // Slicks and boils slide along the surface, lighter and darker.
    float slick = noise(vec2(s * 0.8, (t - uTime) * 0.7)) * 0.6 + r1.b * 0.4;
    vec3 col = mix(body * (0.7 + slick * 0.7), floor_, exp(-path * 1.05) * (1.0 - churn) * (0.8 + slick * 0.25)) * mix(vec3(daylight), vec3(0.2, 0.27, 0.4), uNight) * (1.0 - uCloud * 0.3);

    float facing = clamp(dot(view, normalize(mix(nrm, vec3(0.0, 1.0, 0.0), 0.35))), 0.0, 1.0), fresnel = 0.025 + 0.975 * pow(1.0 - facing, 5.0);
    vec3 refl = reflect(-view, normalize(mix(nrm, vec3(0.0, 1.0, 0.0), 0.35)));
    refl.y = abs(refl.y);
    float froth = 0.0, timber = 0.0;
    decks(vWorld, refl, uTime, froth, timber);
    col = mix(col, skyGradient(refl), fresnel * 0.8);
    col = mix(col, mix(vec3(0.045), vec3(0.006, 0.011, 0.026), uNight) + body * mix(0.25, 0.08, uNight), timber * max(fresnel, mix(0.45, 0.75, uNight)));
    // A soft sheen toward the sun or moon. No sparkle.
    vec3 light = mix(uSunDir, uMoonDir, uNight);
    col += mix(uSunColor * 0.5, vec3(0.2, 0.25, 0.36), uNight) * pow(max(dot(refl, light), 0.0), 22.0) * (0.2 + 0.8 * r2.b) * (1.0 - uCloud) * smoothstep(-0.03, 0.05, light.y);
    col += lampShine(vWorld, reflect(-view, normalize(vec3(nrm.x * 0.6, nrm.y, nrm.z * 0.6))), smoothstep(0.45, 0.72, r1.b * 0.4 + r2.b * 0.6)) * mix(1.0, 0.3, timber);

    // Foam: against rocks, in the tail each one trails downstream, where the bed drops, at the foot
    // of the falls, and a broken thread along the banks.
    float lace = texture2D(uSeaMap, vec2(s / 1.7 + r1.r * 0.25, (t - uTime) * 0.62)).a * 0.55 + texture2D(uSeaMap, p / 2.3 + slope * 0.3 - way * uTime * 0.12).a * 0.45;
    float drift = noise(vec2(s * 0.9, (t - uTime) * 0.9));
    float rock = fromRock(p);
    if (rock < 3.0) {
      float ahead = fromRock(p + way * 0.22) - rock; // below zero on the upstream side, where it piles up
      froth += (1.0 - smoothstep(0.02, 0.16 + (ahead < 0.0 ? 0.2 : 0.06) + drift * 0.2, rock)) * smoothstep(-0.3, -0.08, rock);
    }
    float tail = min(fromRock(p - way * 0.6), min(fromRock(p - way * 1.2) + 0.14, fromRock(p - way * 2.0) + 0.24));
    froth += (1.0 - smoothstep(-0.12, 0.2, tail + (drift - 0.5) * 0.3)) * 0.62 * step(0.0, rock);
    // Long threads of foam drawn out down the current, which is what shows it moving.
    float thread = noise(vec2(s * 2.6 + r1.g, (t - uTime) * 0.33)) * 0.6 + noise(vec2(s * 7.0, (t - uTime) * 0.5)) * 0.4;
    froth += smoothstep(0.62, 0.8, thread) * (0.4 + rapid * 0.4) + rapid * smoothstep(0.5, 0.75, drift) * 0.4;
    froth += churn * 1.1 + pool * smoothstep(0.55, 0.85, sin(hit * 5.2 - uTime * 5.5 + drift * 3.0)) * exp(-hit * 0.32) * 0.75;
    if (vWorld.y > 15.0) froth += (1.0 - vWay.z) * smoothstep(0.35, 0.7, thread) * 0.8; // drawn thin as it nears the lip
    froth += smoothstep(0.86, 0.98, a) * smoothstep(0.45, 0.68, drift) * 0.5;
    froth = clamp(froth, 0.0, 1.0);
    float foam = froth * smoothstep(1.02 - froth, 1.3 - froth * 0.95, lace + 0.14 + churn * 0.12);
    vec3 white = mix(vec3(0.74, 0.86, 0.92), vec3(0.24, 0.31, 0.46), uNight) * (1.0 - uCloud * 0.25) * (0.75 + lace * 0.35);
    col = mix(col, white, foam * 0.88);

    col = mix(col, uHorizon, smoothstep(uFogNear, uFogFar, dist));
    // The water stops where the bank rises through it, worn into a wandering edge.
    float rise = vWorld.y - landAt(p), shore = 1.0 - smoothstep(0.93, 1.0, a - 0.06 + (noise(p * 1.2) - 0.5) * 0.14 + (noise(p * 3.4) - 0.5) * 0.05);
    gl_FragColor = vec4(col, shore * smoothstep(-0.02, 0.03, rise + 0.05) * vWay.z);
    #include <colorspace_fragment>
  }
`

const lerp = THREE.MathUtils.lerp
// The river's middle line, finely stepped, with the way it flows at each step.
function line(from, to, fine) {
  const pts = []
  for (let i = from; i < to; i++) for (let k = 0; k < fine; k++) {
    const f = k / fine, a = RIVER[i], b = RIVER[i + 1]
    pts.push({ x: lerp(a.x, b.x, f), z: lerp(a.z, b.z, f), y: lerp(a.y, b.y, f), w: lerp(a.w, b.w, f) })
  }
  pts.push({ ...RIVER[to] })
  // Width and height change at the river's marked points. Smoothed, the banks curve instead of kinking.
  for (let pass = 0; pass < fine * 10; pass++) for (let i = 1; i < pts.length - 1; i++) pts[i].w = (pts[i - 1].w + pts[i].w * 2 + pts[i + 1].w) / 4
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1
    p.way = [(b.x - a.x) / l, (b.z - a.z) / l]
    p.drop = Math.abs(b.y - a.y) / (l + Math.abs(b.y - a.y))
  })
  return pts
}
const above = line(0, LIP[0], 2), below = line(LIP[1], RIVER.length - 1, 2)
// The pool reaches back under the falling water, which hides where it ends.
const back = spot(0, LANDS - 1.8)
below.unshift({ ...below[0], x: back[0], z: back[1], way: out, drop: 0 })

function ribbon(pts, seconds) {
  const position = [], river = [], ways = [], index = [], CROSS = 14, OVER = 1.06
  pts.forEach((p, i) => {
    const prev = pts[Math.max(0, i - 1)]
    seconds += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) / (1.5 * (1 + p.drop * 6))
    // It thins out to nothing at both ends of its run: into the sea, and over the lip.
    const there = Math.min(1, (pts.length - 1 - i) / (pts === below ? 10 : 3))
    for (let k = 0; k <= CROSS; k++) {
      const s = ((k / CROSS) * 2 - 1) * p.w * OVER
      position.push(p.x - p.way[1] * s, p.y, p.z + p.way[0] * s)
      river.push(s, seconds, p.drop, p.w)
      ways.push(p.way[0], p.way[1], there)
    }
    if (i < pts.length - 1) for (let k = 0; k < CROSS; k++) { const a = i * (CROSS + 1) + k, c = a + CROSS + 1; index.push(a, c, a + 1, a + 1, c, c + 1) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aRiver', new THREE.Float32BufferAttribute(river, 4))
  g.setAttribute('aWay', new THREE.Float32BufferAttribute(ways, 3))
  g.setIndex(index)
  return g
}

// Shelves of ice reaching out from both banks in winter: snow at the back, clear dark ice at the
// lip, with a broken edge and a real thickness. The current keeps the middle open.
function shelves() {
  const position = [], shelf = [], index = [], ROWS = [[1.16, 0.09], [1.0, 0.07], [0.8, 0.055], [0.55, 0.05], [0.27, 0.045], [0, 0.04], [0, -0.05]]
  for (const pts of [above, below]) for (const hand of [-1, 1]) {
    const start = position.length / 3
    pts.forEach((p, i) => {
      // Fast water and the churned pool don't freeze.
      const calm = Math.max(0, 1 - p.drop * 5) * (pts === below ? Math.min(1, Math.max(0, i - 4) / 14) * Math.min(1, (pts.length - 1 - i) / 24) : 0.8)
      const reach = Math.min(p.w * 0.42, 1.75) * calm * (0.62 + 0.38 * Math.sin(i * 0.31 + hand * 2) * Math.sin(i * 0.13 + hand))
      for (const [back_, y] of ROWS) {
        const s = hand * (p.w * 0.99 - reach + (reach + 0.35) * back_)
        position.push(p.x - p.way[1] * s, p.y + y, p.z + p.way[0] * s)
        shelf.push(back_, reach, y < 0 ? 1 : 0)
      }
      if (i < pts.length - 1) for (let k = 0; k < ROWS.length - 1; k++) { const a = start + i * ROWS.length + k, c = a + ROWS.length; index.push(...(hand > 0 ? [a, a + 1, c, a + 1, c + 1, c] : [a, c, a + 1, a + 1, c, c + 1])) }
    })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('aShelf', new THREE.Float32BufferAttribute(shelf, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
function shelfMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.3, color: '#ffffff', side: THREE.DoubleSide })
  m.customProgramCacheKey = () => 'river-ice'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, snowMap, { uSnow: world.uSnow })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aShelf;\nvarying vec3 vShelf, vOn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShelf = aShelf;\nvOn = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSnowMap;\nuniform float uSnow;\nvarying vec3 vShelf, vOn;\nfloat snowy = 0.0, clear_ = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float broad = texture2D(uSnowMap, vOn.xz / 3.1).b, fine = texture2D(uSnowMap, vOn.zx / 0.7).b;
        // How far in from its broken edge, in metres.
        float inland = vShelf.x * (vShelf.y + 0.35) - (1.0 - uSnow) * 2.4 - broad * 0.95 - fine * 0.16 + 0.34;
        if (inland < 0.0 || vShelf.y < 0.12) discard;
        snowy = smoothstep(0.3, 0.75, inland + (broad - 0.45) * 0.9 + (fine - 0.45) * 0.4);
        clear_ = 1.0 - smoothstep(0.0, 0.4, inland);
        vec2 q = vOn.xz * 0.75 + broad * 1.4, split_ = abs(fract(q) - 0.5);
        float crack = 1.0 - smoothstep(0.0, 0.02, min(split_.x + 0.02 * fine, split_.y + 0.02 * broad));
        diffuseColor.rgb = mix(vec3(0.36, 0.53, 0.63), vec3(0.14, 0.3, 0.38), clear_);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.76, 0.85), max(crack * 0.55, smoothstep(0.05, 0.0, inland) * 0.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.9), snowy);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        roughnessFactor = mix(0.18, 0.75, snowy);
        vec2 lean_ = (texture2D(uSnowMap, vOn.xz / 0.9).rg - 0.5) * mix(0.12, 0.8, snowy);
        normal = normalize((viewMatrix * vec4(lean_.x, 1.0, lean_.y, 0.0)).xyz);`)
  }
  return m
}

export default function River() {
  const ice = useRef()
  const parts = useMemo(() => ({ above: ribbon(above, 0), below: ribbon(below, 40), shelves: shelves(), frozen: shelfMaterial() }), [])
  useEffect(() => () => Object.values(parts).forEach((p) => p.dispose()), [parts])
  const uniforms = useMemo(() => {
    const { uTop, uHorizon, uSunColor, uSunDir, uMoonDir, uNight, uCloud, uFlash, uTime, uRain, uSnow, uFogNear, uFogFar } = world
    return { uTop, uHorizon, uSunColor, uSunDir, uMoonDir, uNight, uCloud, uFlash, uTime, uRain, uSnow, uFogNear, uFogFar, ...rainUniforms, ...seaUniforms, ...surfaces, uLand: coverUniforms.uLand }
  }, [])
  useFrame(() => { ice.current.visible = env.seasonMix.winter > 0.02 })
  return (
    <>
      {[parts.above, parts.below].map((g, i) => (
        <mesh key={i} geometry={g}>
          <SharedShader transparent side={THREE.DoubleSide} vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms} />
        </mesh>
      ))}
      <mesh ref={ice} geometry={parts.shelves} material={parts.frozen} receiveShadow />
    </>
  )
}
