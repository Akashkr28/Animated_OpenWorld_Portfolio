import * as THREE from 'three'
import { heightAt } from '../../world/heightfield'
import { HOUSE, PORCH } from '../../world/layout'
import { world } from '../../world/uniforms'
import { env } from '../../world/environment'
import { D, DOOR_H, DOOR_W, HINGE, PORCH_ROOF, W, WINDOWS } from './cabin'
import { indoors } from './indoors'
import { life } from './life'
import { AO_LAYER, METAL_MASK, SNOW_GLSL, snowMap, surfaces } from '../../world/textures'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { COVER_GLSL, coverUniforms } from '../../world/snowCover'
import { PLASTER } from '../mill/plaster'
import { MIRROR_GLSL, mirror } from '../../world/mirror'

// None of the cabin's warm light comes from real lamps, which every material on the island would
// have to pay for. It's worked out here, only on the cabin and the ground around it: from where a
// lamp inside would stand, through each actual opening, out onto whatever it reaches.
export const cabinUniforms = {
  uHouse: { value: new THREE.Vector3(HOUSE.x, heightAt(HOUSE.x, HOUSE.z), HOUSE.z) },
  uLit: { value: 0 }, // how dark it is outside
  uFire: { value: 1 }, // the flicker of the fire indoors
  uDoor: { value: 0 }, // how far the door is open, in radians
  uLamp: { value: new THREE.Vector4() }, // the lantern: position in the house, and brightness
  uWindowA: { value: WINDOWS.map((w) => new THREE.Vector4(...new THREE.Vector3(w.x, w.y, 0).applyMatrix4(w.wall.frame).toArray(), w.w / 2)) },
  uWindowB: { value: WINDOWS.map((w) => new THREE.Vector4(w.wall.frame.elements[0], w.wall.frame.elements[2], w.h / 2, 1)) },
  uWalker: { value: new THREE.Vector4(0, 1, 0, 0) }, // someone passing: which wall, which side, where, how dark
  uNight: world.uNight,
  uSnow: world.uSnow,
  uWet: world.uWet,
  uMoonDir: world.uMoonDir,
  ...surfaces,
  ...snowMap,
  ...mirror,
  ...coverUniforms,
  ...campfire,
  uTime: world.uTime,
  uWithin: indoors.uWithin,
}

const f = (v) => v.toFixed(3)
const uniforms = cabinUniforms
export const LIGHT = /* glsl */ `
  uniform vec3 uHouse;
  uniform float uLit, uFire, uDoor, uNight;
  uniform vec4 uLamp, uWindowA[${WINDOWS.length}], uWindowB[${WINDOWS.length}];

  float within(float v, float edge, float blur) { return 1.0 - smoothstep(edge - blur, edge + blur, abs(v)); }

  // Light through one window, glazing bars and all, blurring as it travels. p is in the house.
  float throughWindow(vec3 p, vec3 n, vec4 a, vec4 b) {
    vec3 to = p - a.xyz, along = vec3(b.x, 0.0, b.y), out_ = vec3(-b.y, 0.0, b.x);
    float d = dot(to, out_);
    if (d < 0.03 || d > 5.4) return 0.0;
    const float back = 1.15, lift = 0.95;
    float t = back / (back + d), u = dot(to, along) * t, v = lift + (to.y - lift) * t, blur = 0.05 + d * 0.075;
    float bars = 1.0 - smoothstep(0.6, 3.2, d); // the glazing bars blur away first
    float open = within(u, a.w - 0.12, 0.05 + blur) * within(v, b.z - 0.07, blur);
    open *= 1.0 - 0.6 * bars * within(u, 0.02, blur * 0.6 + 0.012) - 0.6 * bars * within(v - b.z * 0.18, 0.02, blur * 0.6 + 0.012) * (1.0 - within(u, 0.02, blur));
    vec3 from = normalize(a.xyz - out_ * back + vec3(0.0, lift, 0.0) - p);
    return max(open, 0.0) * (0.25 + 0.75 * max(dot(n, from), 0.0)) / (1.0 + d * d * 0.24) * (1.0 - smoothstep(1.0, 5.2, d));
  }
  // WINDOWS lists them in pairs, two to a wall, so only the walls facing this point are worth asking.
  float throughWindows(vec3 p, vec3 n) {
    float sum = 0.0;
    if (p.z > ${f(D / 2)}) sum += throughWindow(p, n, uWindowA[0], uWindowB[0]) + throughWindow(p, n, uWindowA[1], uWindowB[1]);
    else if (p.z < -${f(D / 2)}) sum += throughWindow(p, n, uWindowA[2], uWindowB[2]) + throughWindow(p, n, uWindowA[3], uWindowB[3]);
    if (p.x > ${f(W / 2)}) sum += throughWindow(p, n, uWindowA[4], uWindowB[4]) + throughWindow(p, n, uWindowA[5], uWindowB[5]);
    return sum;
  }

  // The wedge of light that escapes past the edge of the open door.
  float throughDoor(vec3 p, vec3 n) {
    float d = p.x - ${f(HINGE.x)};
    if (uDoor < 0.01 || d < 0.02 || d > 6.4) return 0.0;
    const float back = 1.6, wide = ${f(DOOR_W / 2 - 0.06)};
    float angle = atan(p.z, back + d), jamb = atan(wide, back);
    float leaf = max(atan(${f(HINGE.z)} + ${f(DOOR_W - 0.12)} * cos(uDoor), back + ${f(DOOR_W - 0.12)} * sin(uDoor)), -jamb);
    float blur = 0.03 + d * 0.022, y = 1.5 + (p.y - 1.5) * back / (back + d);
    float open = smoothstep(leaf - blur, leaf + blur, angle) * (1.0 - smoothstep(jamb - blur, jamb + blur, angle));
    open *= smoothstep(${f(PORCH.height - 0.06)}, ${f(PORCH.height + 0.03)}, y) * (1.0 - smoothstep(${f(DOOR_H - 0.12)}, ${f(DOOR_H)}, y));
    vec3 from = normalize(vec3(${f(HINGE.x)} - back, 1.9, 0.0) - p);
    return open * (0.3 + 0.7 * max(dot(n, from), 0.0)) * 1.5 / (1.0 + d * d * 0.09) * (1.0 - smoothstep(3.6, 6.4, d));
  }

  float lanternLight(vec3 p, vec3 n) {
    vec3 to = uLamp.xyz - p;
    float far = length(to);
    return uLamp.w * (0.22 + 0.78 * max(dot(n, to / far), 0.0)) * 2.3 / (0.35 + far * far * 0.8);
  }
  vec3 cabinLight(vec3 p, vec3 n) {
    // The porch roof keeps the light under it, and nothing shines as high as the main roof.
    // Props all over the island share these materials, and the cabin's light only reaches its yard.
    if (uLit < 0.02 || max(abs(p.x), abs(p.z)) > 14.0 || p.y > ${f(PORCH_ROOF.ridge + 0.06)} - abs(p.z) * ${f(PORCH_ROOF.sin / PORCH_ROOF.cos)} * step(${f(W / 2 + 0.1)}, p.x)) return vec3(0.0);
    vec3 fire = vec3(1.0, 0.43, 0.1) * uFire;
    return uLit * (fire * (throughWindows(p, n) * 2.1 + throughDoor(p, n) * 1.7) + vec3(1.0, 0.55, 0.19) * lanternLight(p, n));
  }
  float boxAway(vec2 p, vec2 half_) { vec2 d = abs(p) - half_; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
`

// Leans a normal along a texture's own directions, found from how its mapping changes on screen.
export const LEAN = /* glsl */ `
  vec3 lean(vec3 n, vec2 uv, vec2 tilt) {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
    vec2 tx = dFdx(uv), ty = dFdy(uv);
    vec3 q0 = cross(py, n), q1 = cross(n, px);
    vec3 T = q0 * tx.x + q1 * ty.x, B = q0 * tx.y + q1 * ty.y;
    float a = dot(T, T), b = dot(B, B);
    if (a <= 0.0 || b <= 0.0) return n;
    return normalize(n + T * inversesqrt(a) * tilt.x + B * inversesqrt(b) * tilt.y);
  }`

// Boards, shingles, stone and metal. Each part says which texture it wears, and brings its own mapping.
const SURFACE = {
  vertex: 'attribute vec2 aUv;\nattribute vec3 aInfo;\nvarying vec2 vUvs;\nvarying vec3 vInfo;',
  head: /* glsl */ `
    uniform highp sampler2DArray uSurfColor, uSurfDetail;
    uniform float uSnow, uWet, uMirrorOn;
    varying vec2 vUvs;
    varying vec3 vInfo;
    float surfOpen, surfRough, surfFrost, surfMetal, soaking = 0.0, mossy = 0.0;
    vec2 surfTilt;`,
  color: /* glsl */ `
    surfOpen = 1.0; surfRough = -1.0; surfFrost = 0.0; surfMetal = 0.0; surfTilt = vec2(0.0);
    if (vInfo.x < 4.5) {
      float layer = floor(vInfo.x + 0.5), paint = vInfo.z;
      bool shingle = layer == 1.0 && vInfo.y > 0.001;
      vec3 grain = texture(uSurfColor, vec3(vUvs, layer)).rgb / 0.4;
      vec3 data = texture(uSurfDetail, vec3(vUvs, layer)).rgb, open3 = texture(uSurfDetail, vec3(vUvs, ${AO_LAYER}.0)).rgb;
      surfOpen = layer == 0.0 ? open3.r : layer == 1.0 ? open3.g : open3.b;
      surfTilt = (data.rg - 0.502) * (layer == 0.0 ? 2.6 : 2.0) * (1.0 - paint * 0.45);
      surfRough = clamp(data.b * (layer == 0.0 ? 1.25 : 1.4) + 0.12, 0.35, 1.0);
      float light = dot(grain, vec3(0.333));
      // Chips out of the lower edge of each shingle.
      if (shingle && vInfo.y > 0.93 + (light - 0.7) * 0.22) discard;
      vec3 bare = diffuseColor.rgb * mix(vec3(1.0), grain * (layer == 0.0 ? 1.18 : 1.1), layer == 2.0 ? 0.75 : 0.88);
      // Paint hides most of the grain, and has worn through on edges and high spots.
      vec3 painted = diffuseColor.rgb * mix(vec3(1.0), grain, 0.3);
      float worn = paint * smoothstep(0.72, 0.98, light * 0.62 + vInfo.y * 0.42);
      diffuseColor.rgb = mix(bare, mix(painted, vec3(0.33, 0.21, 0.13) * grain, worn), paint);
      surfRough = mix(surfRough, 0.42, paint * (1.0 - worn));
      // Bare edges are rubbed paler.
      if (layer != 1.0) diffuseColor.rgb *= 1.0 + vInfo.y * (1.0 - paint) * 0.55 * smoothstep(0.55, 1.1, light);
      vec3 mask = layer > 2.5 ? texture(uSurfDetail, vec3(vUvs, ${METAL_MASK}.0)).rgb : vec3(1.0);
      if (layer == 4.0) {
        surfOpen = mask.b;
        surfTilt *= 1.35;
      }
      if (layer == 2.0 && paint > 0.0) {
        // On stone, the paint value says how mossy it is. The moss itself settles further down, by which way each face looks.
        float clumps = texture(uSurfDetail, vec3(vUvs * 0.31, 2.0)).b * 0.6 + data.b * 0.4;
        mossy = smoothstep(0.62 - paint * 0.34, 0.78 - paint * 0.3, clumps);
        diffuseColor.rgb = bare;
      }
      if (layer == 3.0) {
        surfOpen = mask.r;
        // Bright where hands and weather rub it, dull where it has rusted. With no sky to reflect, as
        // on phones, bare metal would turn black, so there it counts as mostly painted.
        surfMetal = mask.g * mix(0.3, 0.92, uMirrorOn);
        surfRough = clamp(data.b * 1.05 - vInfo.y * 0.12, 0.22, 1.0);
        diffuseColor.rgb = min(diffuseColor.rgb * 1.15 + 0.008, vec3(0.9));
      }
      // Timber near the ground soaks up melting snow.
      if (layer == 0.0) {
        float damp = (1.0 - smoothstep(0.55, 1.45, vUp.y + (light - 1.0) * 0.5)) * (vAt.x > ${f(W / 2 + 0.1)} && vAt.x < ${f(W / 2 + 2.6)} && abs(vAt.z) < 2.2 ? 0.45 : 1.0) * (0.6 + 0.4 * max(uSnow, uWet));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.4, 0.43), damp);
        surfRough = mix(surfRough, 0.4, damp * 0.7);
      }
      // Standing in the sea: soaked nearly black and shining as high as the waves reach, with a line of
      // green weed where it's always wet and a pale tide mark above.
      float seaY = vAt.y + uHouse.y;
      #ifndef AFLOAT
      if (seaY < 1.7 && seaY - vUp.x < -0.05) {
        float reach = seaY + (light - 1.0) * 0.45, soaked = 1.0 - smoothstep(0.3, 0.95, reach);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.27, 0.27, 0.3), soaked);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.062, 0.03) * grain, (1.0 - smoothstep(0.02, 0.36, reach)) * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.4) * grain, smoothstep(0.16, 0.0, abs(reach - 1.06)) * 0.2);
        surfRough = mix(surfRough, 0.2, soaked);
        soaking = soaked;
      }
      #endif
      // Rain soaks what it can reach: darker and shinier, wood most of all, and the more a face looks up. Not the porch or
      // what's under it, nor high on the walls beneath the eaves.
      float reached = uWet * (1.0 - uSnow);
      if (reached > 0.01) {
        vec3 a_ = abs(vAt);
        bool porch_ = vAt.x > ${f(W / 2 - 0.1)} && vAt.x < ${f(W / 2 + 1.95)} && a_.z < 1.95 && vAt.y < 2.6 + max(0.0, 2.02 - a_.z) * 0.42;
        bool wall_ = a_.x < ${f(W / 2 + 0.3)} && a_.z < ${f(D / 2 + 0.3)} && vAt.y > 1.0 && vAt.y < 3.0;
        reached *= porch_ ? 0.0 : wall_ ? 0.25 : 1.0;
        float soaks = layer == 3.0 ? 0.15 : layer == 2.0 ? 0.8 : 1.0 - paint * 0.55;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.48, 0.47), reached * soaks);
        surfRough = mix(surfRough, 0.2, reached * 0.8);
      }
      surfFrost = uSnow * (1.0 - soaking) * (layer == 3.0 ? 0.08 : shingle ? 0.35 + 0.65 * smoothstep(0.55, 1.0, vInfo.y) : 0.3) * smoothstep(0.75, 1.35, light + vInfo.y * 0.3);
    }`,
  normal: /* glsl */ `
    if (vInfo.x < 4.5) {
      vec3 n0 = normal;
      normal = lean(n0, vUvs, surfTilt);
      float up = (vec4(n0, 0.0) * viewMatrix).y;
      if (mossy > 0.0) {
        float grows = mossy * smoothstep(-0.25, 0.75, up + 0.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.135, 0.03) * (0.6 + 0.9 * surfOpen), grows * 0.88);
        surfRough = mix(surfRough, 0.97, grows);
      }
      surfFrost *= smoothstep(0.15, 0.7, up) * smoothstep(1.0, 2.8, distance(vAt + uHouse, uCampfire.xyz)); // no frost beside a fire
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.75, 0.88), surfFrost * 0.75);
      roughnessFactor = mix(surfRough, 0.55, surfFrost);
      metalnessFactor = surfMetal * (1.0 - surfFrost);
    }`,
}

// Snow lying on the house: lumpy, crumbling at its edges, and letting light through where it's thin.
const BLANKET = {
  head: /* glsl */ `
    uniform float uSnow;
    uniform vec3 uMoonDir;
    uniform float uWithin;
    varying float vThick, vHere;
    varying vec2 vUvs;
    float snowPit, snowGlint, snowThin;
    ${SNOW_GLSL}`,
  color: /* glsl */ `
    // The bank against the front wall goes when the wall does.
    if (uWithin > 0.5 && vAt.x > ${f(W / 2 - 0.1)} && vAt.x < ${f(W / 2 + 3)} && abs(vAt.z) < ${f(D / 2 - 0.2)} && vAt.y > -1.0 && vAt.y < 2.0) discard;
    vec3 crumb = texture2D(uSnowMap, vUvs / 0.55).rgb;
    // The rim breaks into crumbs instead of ending in one clean curve.
    if (vThick < (0.012 + crumb.b * 0.06) * vHere) discard;`,
  normal: /* glsl */ `
    vec3 eyeW = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
    float pixel = length(fwidth(vAt)), near = 1.0 - smoothstep(0.006, 0.05, pixel);
    normal = lean(normal, vUvs, snowLean(mat2(0.8, 0.6, -0.6, 0.8) * vUvs, near, snowPit) * 0.75);
    snowGlint = snowSparkle(vAt, eyeW, pixel);
    snowThin = exp(-max(vThick - 0.03, 0.0) * 13.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.71, 1.0), snowThin * 0.55) * snowPit;`,
  light: /* glsl */ `
    vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
    float bright = dot(lit, vec3(0.333));
    // Red is absorbed first, so light that has come through the snow comes out blue.
    float through = pow(max(dot(-eyeW, uMoonDir), 0.0), 2.0) * uNight;
    outgoingLight += vec3(0.1, 0.32, 0.85) * snowThin * (bright * 0.55 + 0.02 + through * 0.16);
    outgoingLight += vec3(0.9, 0.96, 1.0) * snowGlint * (bright * 5.0 + 0.05);`,
}

// Wood that's in the fire: burnt black toward the middle, with embers glowing in its cracks.
const CHAR = {
  color: /* glsl */ `
    vec2 fromFire = (vAt + uHouse).xz - uCampfire.xz;
    float charNoise = texture2D(uSnowMap, vUvs * 1.7 + 0.2).b;
    burnt = 1.0 - smoothstep(0.34, 0.6, length(fromFire) + (charNoise - 0.45) * 0.3);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.05, 0.045, 0.045), burnt);`,
  light: /* glsl */ `
    float cracks = texture2D(uSnowMap, vUvs * 4.3).b * 0.6 + texture2D(uSnowMap, vUvs.yx * 9.0 + 0.3).b * 0.4;
    float breathe = 0.7 + 0.3 * sin(uTime * 1.7 + vUvs.x * 9.0 + vUvs.y * 5.0) * sin(uTime * 0.9 + vUvs.y * 13.0);
    // Mostly black, with thin glowing cracks, and coals that glow all over in the very middle.
    float inward = 1.0 - smoothstep(0.12, 0.5, length(fromFire)), line_ = 1.0 - smoothstep(0.0, 0.012 + inward * 0.016, abs(cracks - 0.4));
    float hot = burnt * clamp(line_ * (0.25 + inward) + smoothstep(0.5, 1.0, inward) * (1.0 - smoothstep(0.24, 0.4, cracks)) * 0.9, 0.0, 1.0) * breathe * uHeat;
    outgoingLight = outgoingLight * mix(1.0, 0.4, burnt) + mix(vec3(0.5, 0.04, 0.0), vec3(1.0, 0.4, 0.05), hot) * hot * 1.3;`,
}

// Painted brickwork on a curved wall. Courses and joints come from `aBrick`, which counts bricks along
// and courses up, so they never need stretching to fit. The paint has flaked and streaked with rain.
const BRICK = {
  color: /* glsl */ `
    vec2 laid = vBrick;
    float course = floor(laid.y);
    laid.x += 0.5 * mod(course, 2.0);
    vec2 one = vec2(floor(laid.x), course), in_ = fract(laid), toEdge = min(in_, 1.0 - in_) * vec2(0.3, 0.13);
    vec2 fine = fwidth(vBrick);
    float clear_ = 1.0 - smoothstep(0.2, 0.75, max(fine.x, fine.y)), odd = fract(sin(dot(one, vec2(12.99, 78.23))) * 43758.55);
    float rough_ = texture2D(uSnowMap, vUvs * 0.9).b, blotch = texture2D(uSnowMap, vUvs * 0.13 + 0.3).b;
    float joint = (1.0 - smoothstep(0.003, 0.013, min(toEdge.x, toEdge.y) + (rough_ - 0.45) * 0.006)) * clear_;
    diffuseColor.rgb *= 1.0 + (odd - 0.5) * 0.2 * clear_;
    // Flakes come off whole bricks and corners first, more of them near the ground.
    float flaked = smoothstep(0.62, 0.7, rough_ * 0.62 + blotch * 0.55 + (odd - 0.5) * 0.2 + (1.0 - smoothstep(0.3, 3.2, vUp.x)) * 0.07 + joint * 0.04);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.115, 0.07) * (0.7 + odd * 0.6) * (0.6 + rough_ * 0.8), flaked * 0.9);
    diffuseColor.rgb *= 1.0 - joint * 0.34;
    // Rust and soot washed down from the balcony, and splashes up from the ground.
    float run = smoothstep(0.42, 0.75, texture2D(uSnowMap, vec2(vUvs.x * 0.9, vUvs.y * 0.035)).b);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.5, 0.42), run * smoothstep(5.5, 11.5, vUp.x) * 0.6);
    diffuseColor.rgb *= mix(vec3(0.6, 0.6, 0.55), vec3(1.0), smoothstep(0.2, 1.5, vUp.x + (blotch - 0.4) * 1.2));
    vec2 round_ = (1.0 - smoothstep(vec2(0.0), vec2(0.026), toEdge)) * sign(in_ - 0.5);
    surfTilt = surfTilt * 0.55 + round_ * 0.75 * clear_;
    surfOpen *= 1.0 - joint * 0.45;
    surfRough = mix(0.62, 0.92, max(flaked, joint));`,
}

function lampLit(material, { snow = false, char = false, floats = false, brick = false, plaster = false } = {}) {
  const kind = snow ? BLANKET : SURFACE
  // `vAt` is the place measured from the cabin, for its own light. `vUp` is the height above whatever
  // ground is directly below, then above the snow lying on it, so a prop shades properly anywhere.
  material.customProgramCacheKey = () => `cabin-${snow}-${char}-${floats}-${brick}-${plaster}`
  const laid = brick || plaster, wall = plaster ? PLASTER : brick ? BRICK : null
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt;
        varying vec2 vUp;
        uniform vec3 uHouse;
        uniform float uSnow;
        ${COVER_GLSL}
        ${snow ? 'attribute vec3 aDrop;\nattribute float aThick;\nvarying float vThick, vHere;\nattribute vec2 aUv;\nvarying vec2 vUvs;' : `attribute float aRim;\nvarying float vRim;\n${SURFACE.vertex}`}
        ${laid ? 'attribute vec2 aBrick;\nvarying vec2 vBrick;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${snow ? 'vec4 lies = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nlies = instanceMatrix * lies;\n#endif\nlies = modelMatrix * lies;\nvHere = max(uSnow, lastingAt(lies.y));\ntransformed -= aDrop * (1.0 - vHere);\nvThick = aThick * vHere;\nvUvs = aUv;' : 'vRim = aRim;\nvUvs = aUv;\nvInfo = aInfo;'}
        ${laid ? 'vBrick = aBrick;' : ''}
        vec4 cabinAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cabinAt = instanceMatrix * cabinAt;
        #endif
        cabinAt = modelMatrix * cabinAt;
        vAt = cabinAt.xyz - uHouse;
        float groundY = landAt(cabinAt.xz);
        vUp.x = cabinAt.y - groundY;
        vUp.y = vUp.x - coverAt(cabinAt.xz, groundY) * uSnow;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vAt;
        varying vec2 vUp;
        ${snow ? '' : 'varying float vRim;'}
        ${LIGHT}
        ${CAMP_GLSL}
        ${kind.head}
        ${char ? 'uniform sampler2D uSnowMap;\nuniform float uTime, uHeat;\nfloat burnt = 0.0;' : ''}
        ${laid ? 'uniform sampler2D uSnowMap;\nvarying vec2 vBrick;' : ''}
        ${wall?.head ?? ''}`)
      .replace('void main() {', `${LEAN}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${kind.color}\n${char ? CHAR.color : ''}\n${wall?.color ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${kind.normal}\n${wall?.normal ?? ''}`)
      .replace('#include <aomap_fragment>', snow ? '' : `
        reflectedLight.indirectDiffuse *= surfOpen;
        reflectedLight.directDiffuse *= mix(1.0, surfOpen, 0.5);`)
      .replace('#include <opaque_fragment>', `
        vec3 faces = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        // Contact shade: where walls meet the ground, and where banked snow meets the walls.
        float wall = boxAway(vAt.xz, vec2(${f(W / 2)}, ${f(D / 2)}));
        ${snow ? '// The flat rim of a drift would catch more light than the snow it lies on, and draw an outline.\n        if (vAt.y < 0.045 && vAt.y > -0.2 && wall < 2.6) discard;' : ''}
        ${snow
    ? 'outgoingLight *= vAt.y < 1.0 ? mix(0.55, 1.0, smoothstep(0.02, 0.5, wall)) : 1.0;'
    : 'outgoingLight *= mix(0.55, 1.0, smoothstep(-0.05, 0.55, vUp.y)) * (wall < 0.2 ? 1.0 - 0.3 * smoothstep(2.7, 3.5, vAt.y) * (1.0 - smoothstep(3.6, 3.75, vAt.y)) : 1.0);'}
        outgoingLight += diffuseColor.rgb * cabinLight(vAt, faces)${snow ? '' : ' * (1.0 - surfMetal * 0.7)'};
        outgoingLight += diffuseColor.rgb * campLight(vAt + uHouse, faces);
        ${char ? CHAR.light : ''}
        ${wall?.light ?? ''}
        ${laid ? '// Moonlight thrown back up by the snow, or the side facing the path would be lost in the dark.\n        outgoingLight += diffuseColor.rgb * vec3(0.17, 0.23, 0.44) * uNight * mix(0.4, 1.0, uSnow) * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 11.0, vUp.x)));' : ''}
        ${snow ? BLANKET.light : ''}
        // The lit snow bounces a little warmth back up the walls.
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.55, 0.24) * uLit * uFire * 0.13 * (1.0 - smoothstep(0.2, 3.4, vAt.y)) * (1.0 - smoothstep(0.2, 1.5, wall));
        // Moonlight catching the roof line.
        float glance = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        float edge = ${snow ? 'glance * smoothstep(2.4, 3.2, vUp.x)' : 'vRim * (smoothstep(0.35, 0.8, faces.y) * 0.7 + glance * 0.55)'};
        outgoingLight += vec3(0.3, 0.52, 1.0) * edge * uNight * ${snow ? '0.7' : '0.95'};
        #include <opaque_fragment>`)
  }
  return material
}

export const timber = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.74, vertexColors: true, flatShading: true }))
// The same materials for wood that's burning. `heat` is 0 when rain has put the fire out.
export const heat = { value: 1 }
cabinUniforms.uHeat = heat
export const charred = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, flatShading: true }), { char: true })
// For boats, which ride on the water and so are never soaked by its level.
export const afloat = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.74, vertexColors: true, flatShading: true, defines: { STANDARD: '', AFLOAT: '' } }), { floats: true })
// Smooth curved walls of painted brick. Needs an `aBrick` attribute, and normals of its own.
export const paintedBrick = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: true }), { brick: true })
// The windmill's walls: old lime plaster that has cracked and dropped off the brick. Also needs `aBrick`.
export const plaster = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), { plaster: true })
export const snow = lampLit(new THREE.MeshStandardMaterial({ roughness: 0.6, color: '#e6ecfa', side: THREE.DoubleSide }), { snow: true })
// Icicles bend whatever is behind them. Real refraction would mean drawing the whole island twice,
// so they look it up in the same picture of the surroundings that the robot reflects.
export const ice = new THREE.ShaderMaterial({
  transparent: true, uniforms,
  vertexShader: /* glsl */ `
    attribute vec3 aDrop;
    uniform vec3 uHouse;
    uniform float uSnow;
    varying vec3 vAt, vWorld, vN;
    varying float vTip;
    void main() {
      vec4 at = modelMatrix * vec4(position - aDrop * (1.0 - uSnow), 1.0);
      vWorld = at.xyz;
      vAt = at.xyz - uHouse;
      vN = mat3(modelMatrix) * normal;
      vTip = clamp(length(aDrop) * 2.5, 0.0, 1.0);
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vAt, vWorld, vN;
    varying float vTip;
    uniform vec3 uMoonDir;
    ${LIGHT}
    ${MIRROR_GLSL}
    void main() {
      // Icicles freeze in rings, which ripple the view through them.
      vec3 n = normalize(normalize(vN) + vec3(0.0, sin(vAt.y * 95.0 + vAt.x * 40.0) * 0.2, 0.0)), eye = normalize(vWorld - cameraPosition);
      float facing = max(dot(n, -eye), 0.0), edge = 0.03 + 0.97 * pow(1.0 - facing, 4.0);
      vec3 behind = surroundings(refract(eye, n, 0.76), 0.8) * vec3(0.8, 0.93, 1.0);
      vec3 front = surroundings(reflect(eye, n), 0.5);
      vec3 half_ = normalize(uMoonDir - eye);
      float glint = pow(max(dot(n, half_), 0.0), 90.0) * uNight * 2.5 + pow(max(dot(eye, uMoonDir), 0.0), 4.0) * uNight * 0.35;
      vec3 c = mix(behind, front, edge) + vec3(0.7, 0.85, 1.0) * glint + vec3(0.05, 0.1, 0.18) * (0.25 + edge) + cabinLight(vAt, n) * 0.35;
      gl_FragColor = vec4(c, mix(0.5, 0.92, max(edge, 1.0 - vTip * 0.6)));
      #include <colorspace_fragment>
    }`,
})

// Window glass: clear in the middle, reflecting at a slant, with frost creeping in from the corners.
export const glass = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms,
  vertexShader: /* glsl */ `
    attribute vec2 aUv;
    varying vec2 vPane;
    varying vec3 vWorld, vN;
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      vPane = aUv;
      vWorld = at.xyz;
      vN = mat3(modelMatrix) * normal;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform float uSnow, uLit;
    varying vec2 vPane;
    varying vec3 vWorld, vN;
    ${MIRROR_GLSL}
    void main() {
      vec3 eye = normalize(vWorld - cameraPosition), n = normalize(vN);
      vec2 at = vWorld.xy + vWorld.zz;
      vec3 coarse = texture2D(uSnowMap, at * 0.9).rgb, fine = texture2D(uSnowMap, at.yx * 4.3).rgb;
      // Old panes are never quite flat.
      n = normalize(n + (coarse.xyx - 0.5) * 0.035);
      float edge = 0.05 + 0.95 * pow(1.0 - max(dot(n, -eye), 0.0), 5.0);
      vec3 c = surroundings(reflect(eye, n), 0.0);
      float shine = clamp(edge * 1.7, 0.0, 1.0);
      // Each of the four panes frosts from its own corners, more so toward the bottom.
      vec2 pane = abs(vec2(abs(vPane.x) * 2.0 - 1.0, vPane.y > 0.18 ? (vPane.y - 0.18) / 0.41 - 1.0 : (vPane.y + 1.0) / 0.59 - 1.0));
      float corner = pane.x * pane.y + 0.22 * max(pane.x, pane.y) + (0.18 - vPane.y * 0.16);
      float frost = smoothstep(0.55, 1.05, corner + (coarse.b - 0.4) * 0.42 + (fine.b - 0.4) * 0.5) * uSnow;
      float needles = 0.6 + 0.8 * fine.b + (fine.r - 0.5) * 0.7;
      vec3 rime = mix(vec3(0.72, 0.8, 0.92), vec3(0.95, 0.66, 0.42) * 0.75, uLit) * needles;
      float a = max(shine, frost * 0.8);
      gl_FragColor = vec4(mix(c * shine, rime * a, frost), a);
      #include <colorspace_fragment>
    }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
})

// The rooms behind the glass: firelight from below, and now and then someone walking past, whose
// shadow falls on the curtains.
export const room = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
room.customProgramCacheKey = () => 'cabin-room'
room.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, uniforms)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nuniform vec3 uHouse;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz - uHouse;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAt;\nuniform float uFire, uLit;\nuniform vec4 uWalker;')
    .replace('#include <opaque_fragment>', `
      float low = 1.0 - smoothstep(1.2, 2.3, vAt.y);
      outgoingLight *= mix(1.0, uFire, 0.75);
      outgoingLight += vec3(0.5, 0.14, 0.02) * low * (uFire - 0.62) * uLit;
      // A head and shoulders, soft because the lamp is behind them and the curtain is close.
      float along = mix(vAt.x, vAt.z, uWalker.x), side = mix(vAt.z, vAt.x, uWalker.x) * uWalker.y;
      vec2 q = vec2(along - uWalker.z, vAt.y);
      float head = 1.0 - smoothstep(0.13, 0.21, length((q - vec2(0.0, 2.2)) * vec2(1.1, 0.9)));
      float body = (1.0 - smoothstep(0.2, 0.3, abs(q.x) + max(q.y - 1.75, 0.0) * 0.7)) * (1.0 - smoothstep(1.94, 2.04, q.y));
      outgoingLight *= 1.0 - max(head, body) * uWalker.w * step(3.0 + uWalker.x * 0.4, side);
      #include <opaque_fragment>`)
}

// One sheet over the ground around the cabin. It darkens where the house stands and brightens where
// its windows and door throw light, in a single cheap pass.
export const ground = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms,
  vertexShader: /* glsl */ `
    uniform vec3 uHouse;
    varying vec3 vAt;
    void main() {
      vec4 at = modelMatrix * vec4(position, 1.0);
      vAt = at.xyz - uHouse;
      gl_Position = projectionMatrix * viewMatrix * at;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uSnow;
    varying vec3 vAt;
    ${LIGHT}
    void main() {
      vec3 p = vec3(vAt.x, 0.0, vAt.z);
      float house = boxAway(p.xz, vec2(${f(W / 2 + 0.1)}, ${f(D / 2 + 0.1)}));
      if (house > 5.9) discard; // everything has faded out by here
      float porch = boxAway(p.xz - vec2(${f(W / 2 + PORCH.reach / 2)}, 0.0), vec2(${f(PORCH.reach / 2 + 0.3)}, ${f(PORCH.half)}));
      // Drifts hide the first half metre in winter, so the shade reaches out from their edge.
      float away = max(min(house, porch) - uSnow * 0.45, 0.0);
      float shade = mix(0.6, 0.25, uSnow) * exp(-away * 1.9) * (1.0 - smoothstep(1.4, 2.4, away));
      vec3 surface = mix(vec3(0.16, 0.22, 0.08), vec3(0.62, 0.64, 0.68), uSnow);
      vec3 light = cabinLight(p, vec3(0.0, 1.0, 0.0)) * (1.0 - smoothstep(2.6, 5.8, house));
      // Warm light also covers some of the blue underneath, or the two would mix to grey.
      float covers = 0.7 * smoothstep(0.12, 1.1, light.r);
      gl_FragColor = vec4(surface * light * 1.15, max(shade * (1.0 - covers), covers));
      #include <colorspace_fragment>
    }`,
})

const DAY_SNOW = new THREE.Color('#b4c0d8'), NIGHT_SNOW = new THREE.Color('#e6ecfa')

export function updateCabinLight() {
  uniforms.uLit.value = env.dark
  uniforms.uFire.value = life.fire
  uniforms.uDoor.value = life.door
  uniforms.uLamp.value.set(life.lamp.x, life.lamp.y, life.lamp.z, life.lampPower)
  uniforms.uWalker.value.copy(life.walker)
  snow.color.lerpColors(DAY_SNOW, NIGHT_SNOW, env.dark) // full white would lose its shape in the sun
  // Bright enough to explain the light outside, dim enough to still read as a room.
  room.color.setScalar(0.86 + env.dark * 0.12)
}
