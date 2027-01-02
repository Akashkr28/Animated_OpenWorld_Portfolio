import * as THREE from 'three'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { HOUSE, ROOM } from '../../world/layout'
import { snowMap } from '../../world/textures'
import { world } from '../../world/uniforms'
import { H, T, WINDOWS } from './cabin'
import { life } from './life'

// The light inside the cabin. Nothing from outdoors reaches the room except through its windows: the real sun or moon, let
// in by `sunGate`, and the glow of the sky. The stove, the two lamps and everything that bounces between the walls are worked
// out here, with soft shadows, so none of them is a light the rest of the island has to pay for. Everything is measured from
// the middle of the floor. The room's own surfaces and the robot both use it.
const IN_X = HOUSE.halfW - T, IN_Z = HOUSE.halfD - T
const [BED, DESK, STOOL, SHELF, STOVE, PLANT] = ['bed', 'desk', 'stool', 'shelf', 'stove', 'plant'].map((k) => ROOM[k])
export const DESK_LAMP = { foot: [DESK[0] - 0.24, 0.81, DESK[1] - 0.46], light: [DESK[0] - 0.02, 1.2, DESK[1] - 0.44] }
export const BED_LAMP = { foot: [BED[0] - 1.15, 1.075, BED[1] + 0.38], light: [BED[0] - 1.0, 1.35, BED[1] + 0.38] }
const DOOR_OF_STOVE = [STOVE[0] + 0.33, 0.6, STOVE[1]]

export const indoors = {
  uRoomAt: { value: new THREE.Vector3(HOUSE.x, heightAt(HOUSE.x, HOUSE.z), HOUSE.z) },
  uFlame: { value: new THREE.Vector3() }, // wanders a little, so the shadows it throws are never still
  uBlaze: { value: 1 },
  uLamps: { value: 0 },
  uSkyIn: { value: new THREE.Color() }, // the sky, as seen in a window
  uBounce: { value: new THREE.Color() }, // what has been round the room a few times
  uBot: { value: new THREE.Vector3(0, -99, 0) },
  uJets: { value: 0 }, uDamp: { value: 0 }, // how wet the floor is by the door
  uNight: world.uNight, uSnow: world.uSnow, ...snowMap,
}

// ---- Shadows. Each piece of furniture is a few flat plates, and each plate is a rectangle on one axis. A ray that passes
// near a plate's edge is part hidden, more gradually the further the plate is from what it shades, as with any real lamp.
const f = (v) => v.toFixed(3)
const plate = (axis, at, centre, half) => `s = min(s, plate(p.${axis}, d.${axis}, p.${{ x: 'zy', y: 'xz', z: 'xy' }[axis]}, d.${{ x: 'zy', y: 'xz', z: 'xy' }[axis]}, ${f(at)}, vec4(${[...centre, ...half].map(f).join(', ')}), size));`
const lying = { bed: plate('y', 0.46, BED, [1.15, 0.58]), desk: plate('y', 0.78, DESK, [0.41, 0.98]), stool: plate('y', 0.42, STOOL, [0.16, 0.16]), pot: plate('y', 0.42, PLANT, [0.2, 0.2]), stove: plate('y', 0.9, STOVE, [0.32, 0.32]), shelf: plate('y', 2.3, SHELF, [0.88, 0.17]) }
const upright = {
  bed: [plate('z', BED[1] + 0.5, [BED[0], 0.36], [1.12, 0.24]), plate('x', BED[0] - 1.15, [BED[1], 0.55], [0.6, 0.5]), plate('x', BED[0] + 1.15, [BED[1], 0.35], [0.6, 0.31])],
  desk: [[-0.36, -0.92], [0.36, -0.92], [-0.36, 0.92], [0.36, 0.92]].map(([x, z]) => plate('z', DESK[1] + z, [DESK[0] + x, 0.4], [0.03, 0.37])),
  stool: [-0.1, 0.1].map((x) => plate('z', STOOL[1] + 0.06, [STOOL[0] + x, 0.22], [0.014, 0.2])),
  shelf: [plate('z', SHELF[1] - 0.1, [SHELF[0], 1.2], [0.88, 1.14])],
}
const all = (...lists) => lists.flat().join('\n    ')

export const ROOM_GLSL = /* glsl */ `
  uniform vec3 uRoomAt, uFlame, uSkyIn, uBounce, uBot;
  uniform float uBlaze, uLamps, uJets, uNight;
  // Your eyes are used to the room, so a patch of sun looks stronger than it does out there. By moonlight, warm timber still
  // has to look blue.
  vec3 moonlit() { return mix(vec3(1.7, 1.6, 1.42), vec3(0.22, 0.6, 1.25), uNight); }
  bool inRoom(vec3 p) { return abs(p.x) < ${f(HOUSE.halfW)} && abs(p.z) < ${f(HOUSE.halfD)} && p.y > -0.2 && p.y < ${f(H)}; }

  float plate(float a, float da, vec2 b, vec2 db, float at, vec4 rect, float size) {
    float t = (at - a) / (abs(da) < 1e-4 ? 1e-4 : da);
    if (t < 0.004 || t > 0.985) return 1.0;
    vec2 q = abs(b + db * t - rect.xy) - rect.zw;
    float w = size * t / (1.0 - t) + 0.012;
    return smoothstep(-w, w, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
  }
  float ball(vec3 p, vec3 d, vec3 c, float r, float size) {
    float t = clamp(dot(c - p, d) / dot(d, d), 0.0, 0.97), w = size * t / (1.0 - t) + 0.02;
    return t < 0.004 ? 1.0 : smoothstep(-w, w, length(p + d * t - c) - r);
  }
  float him(vec3 p, vec3 d, float size) { return min(ball(p, d, uBot + vec3(0.0, 1.37, 0.0), 0.43, size), min(ball(p, d, uBot + vec3(0.0, 0.76, 0.0), 0.31, size), ball(p, d, uBot + vec3(0.0, 0.5, 0.0), 0.21, size))); }
  float fireShade(vec3 p, vec3 d) {
    float s = 1.0;
    const float size = 0.27;
    ${all(lying.bed, upright.bed, lying.desk, upright.desk, lying.stool, upright.stool, upright.shelf, lying.pot)}
    return s;
  }
  float deskShade(vec3 p, vec3 d) {
    float s = 1.0;
    const float size = 0.05;
    ${all(lying.desk, lying.stool, upright.stool)}
    return s;
  }
  float bedShade(vec3 p, vec3 d) {
    float s = 1.0;
    const float size = 0.07;
    ${all(lying.bed, upright.bed.slice(1))}
    return s;
  }
  // The sun and moon are too far off to spread much, but a low one still blurs over the length of the room.
  float sunShade(vec3 p, vec3 dir, float self) {
    vec3 d = dir * 12.0;
    float s = self > 0.5 ? 1.0 : him(p, d, 0.3);
    const float size = 0.3;
    ${all(lying.bed, upright.bed, lying.desk, upright.desk, lying.stool, upright.stool, lying.shelf, upright.shelf, lying.pot)}
    return s;
  }
  // Light from the whole ceiling at once. It's what puts a broad soft shadow under anything standing on the floor.
  float overhead(vec3 p, float self) {
    vec3 d = vec3(0.0, ${f(H)} - p.y, 0.0);
    float s = 1.0;
    const float size = 1.15;
    ${all(Object.values(lying))}
    return mix(s, 1.0, 0.12) * (self > 0.5 ? 1.0 : mix(him(p, d, 0.9), 1.0, 0.25));
  }
  // Less light finds its way into a corner.
  float corners(vec3 p, vec3 n) {
    vec3 a = abs(n);
    float s = 1.0 - 0.42 * exp(-max(${f(IN_X)} - abs(p.x), 0.0) * 1.9) * (1.0 - a.x);
    s *= 1.0 - 0.42 * exp(-max(${f(IN_Z)} - abs(p.z), 0.0) * 1.9) * (1.0 - a.z);
    return s * (1.0 - 0.34 * exp(-max(p.y - 0.07, 0.0) * 2.3) * (1.0 - a.y)) * (1.0 - 0.36 * exp(-max(${f(H)} - p.y, 0.0) * 1.7) * (1.0 - a.y));
  }

  // How much of the sun or moon reaches this spot: none, unless the way to it leads out through a window.
  float hole(vec2 q, vec4 w, float soft) { vec2 o = abs(q - w.xy) - w.zw; return 1.0 - smoothstep(-soft, soft, max(o.x, o.y)); }
  // The same, with its glazing bars.
  float pane(vec2 q, vec4 w, float soft) {
    vec2 bar = abs(q - w.xy - vec2(0.0, w.w * 0.2)) - 0.021;
    return hole(q, w, soft) * smoothstep(-soft, soft, bar.x) * smoothstep(-soft, soft, bar.y);
  }
  float sunGate(vec3 p, vec3 dir) {
    float sum = 0.0;
    if (abs(dir.z) > 0.02) {
      float way = sign(dir.z), near = (way * ${f(IN_Z)} - p.z) / dir.z, far = (way * ${f(HOUSE.halfD - 0.1)} - p.z) / dir.z, soft = 0.012 + max(near, 0.0) * 0.011;
      vec2 a = (p + dir * near).xy, b = (p + dir * far).xy;
      ${WINDOWS.filter((w) => !w.front).map((w) => { const c = new THREE.Vector3(w.x, w.y, 0).applyMatrix4(w.wall.frame), r = `vec4(${f(c.x)}, ${f(w.y)}, ${f(w.w / 2 - 0.1)}, ${f(w.h / 2 - 0.08)})`; return `if (way ${c.z > 0 ? '> 0.0' : '< 0.0'}) sum += hole(a, ${r}, soft) * pane(b, ${r}, soft);` }).join('\n      ')}
    }
    if (dir.x > 0.02) {
      float near = (${f(IN_X)} - p.x) / dir.x, soft = 0.012 + max(near, 0.0) * 0.011;
      vec2 a = (p + dir * near).zy;
      ${WINDOWS.filter((w) => w.front).map((w) => { const c = new THREE.Vector3(w.x, w.y, 0).applyMatrix4(w.wall.frame); return `sum += pane(a, vec4(${f(c.z)}, ${f(w.y)}, ${f(w.w / 2 - 0.1)}, ${f(w.h / 2 - 0.08)}), soft);` }).join('\n      ')}
    }
    return min(sum, 1.0);
  }

  // The glow of one window on whatever can see it.
  float skyThrough(vec3 p, vec3 n, vec3 at, vec3 in_, float area) {
    vec3 to = at - p;
    float d2 = dot(to, to);
    to *= inversesqrt(d2);
    return area * max(dot(n, to) * 0.8 + 0.2, 0.0) * max(-dot(in_, to), 0.0) / (3.1416 * d2 + area);
  }

  // Everything but the sun and moon. self is 1 for the robot, who mustn't shade himself.
  vec3 roomLight(vec3 p, vec3 n, float self) {
    // The stove shines out of its door and, more faintly, off its hot sides. It's the height of the door, so shadows run long.
    vec3 d = uFlame - p, sum;
    float d2 = dot(d, d), dist = sqrt(d2);
    vec3 l = d / dist;
    float lam = max(dot(n, l) * 0.86 + 0.14, 0.0), out_ = smoothstep(-0.3, 0.75, -l.x);
    float heat = lam * (0.05 + 0.95 * out_) / (1.15 + d2 * 0.24);
    heat /= 1.0 + heat * 1.3; // right beside it the wall is warm, not white
    if (heat > 0.002) heat *= fireShade(p, d) * (self > 0.5 ? 1.0 : mix(him(p, d, 0.3), 1.0, 0.3));
    sum = vec3(1.0, 0.4, 0.105) * uBlaze * (heat * 5.9 + 0.17 * exp(-dist * 0.19));
    if (uLamps > 0.01) {
      vec3 a = vec3(${DESK_LAMP.light.map(f).join(', ')}) - p, b = vec3(${BED_LAMP.light.map(f).join(', ')}) - p;
      float a2 = dot(a, a), b2 = dot(b, b);
      vec3 la = a * inversesqrt(a2), lb = b * inversesqrt(b2);
      // The desk lamp's shade is metal, so it only shines down. The one by the bed is cloth, and glows all round.
      float one = smoothstep(0.42, 0.86, dot(la, normalize(vec3(-0.1, 1.0, 0.05)))) * max(dot(n, la), 0.0) / (0.16 + a2 * 1.25);
      float two = (0.3 + 0.7 * smoothstep(0.45, 0.85, abs(lb.y))) * max(dot(n, lb) * 0.9 + 0.1, 0.0) / (0.3 + b2 * 1.5);
      if (one > 0.002) one *= deskShade(p, a);
      if (two > 0.002) two *= bedShade(p, b);
      sum += vec3(1.0, 0.66, 0.33) * uLamps * (one * 0.85 + two * 0.62);
    }
    float seen = 0.0;
    ${WINDOWS.map((w) => { const c = new THREE.Vector3(w.x, w.y, -0.12).applyMatrix4(w.wall.frame), n = new THREE.Vector3(0, 0, -1).transformDirection(w.wall.frame); return `seen += skyThrough(p, n, vec3(${[c.x, c.y, c.z].map(f).join(', ')}), vec3(${[n.x, n.y, n.z].map((v) => f(Math.round(v))).join(', ')}), ${f(w.w * w.h * 0.72)});` }).join('\n    ')}
    float corner = corners(p, n), above = mix(1.0, overhead(p, self), 0.35 + 0.65 * max(n.y, 0.0));
    sum = sum * mix(1.0, corner, 0.35) + (uSkyIn * seen * 3.2 * mix(0.5, 1.0, above) + uBounce * (1.0 + n.y * 0.1)) * corner * above;
    // His jets, on the boards below him.
    vec3 j = uBot + vec3(0.0, 0.42, 0.0) - p;
    return sum + vec3(0.1, 0.5, 0.68) * uJets * max(normalize(j).y, 0.0) * max(n.y, 0.0) / (0.5 + dot(j, j) * 16.0);
  }
  // A lamp or flame caught in something smooth.
  vec3 roomGleam(vec3 p, vec3 n, vec3 eye, float tight) {
    vec3 back = reflect(eye, n), d = uFlame - p, b = vec3(${BED_LAMP.light.map(f).join(', ')}) - p;
    return vec3(1.0, 0.42, 0.12) * uBlaze * pow(max(dot(back, normalize(d)), 0.0), tight) + vec3(1.0, 0.66, 0.33) * uLamps * 0.4 * pow(max(dot(back, normalize(b)), 0.0), tight);
  }
`

// three's own light code, with the outdoors shut out: only the sun or moon, and only through a window.
const SHUT = THREE.ShaderChunk.lights_fragment_begin
  .replace('#if ( NUM_POINT_LIGHTS > 0 )', '#if 0')
  .replace('getDirectionalLightInfo( directionalLight, directLight );', `$&
        vec3 sunward = normalize((vec4(directLight.direction, 0.0) * viewMatrix).xyz);
        directLight.color *= sunGate(roomAt, sunward) * moonlit();
        if (directLight.color.r + directLight.color.b > 0.001) directLight.color *= sunShade(roomAt, sunward, 0.0);`)

// Makes a material belong to the room. `wears` adds a surface to it, as shader code: see cabin/roomSkins.js. That code can set
// `roomOpen`, how much light gets into the grain, `roomShine`, how much of a lamp it catches, and `roomSheer`, how much
// daylight comes through from behind.
export function indoor(material, wears = {}) {
  const { key = 'plain', vertex = '', vertexHead = '', head = '', color = '', normal = '', uniforms = {} } = wears
  material.fog = false
  material.customProgramCacheKey = () => `indoors-${key}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, indoors, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoom;\nuniform vec3 uRoomAt;\n${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${vertex}
        vec4 stands = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          stands = instanceMatrix * stands;
        #endif
        vRoom = (modelMatrix * stands).xyz - uRoomAt;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRoom;\nfloat roomOpen = 1.0, roomShine = 0.0, roomSheer = 0.0;\nfloat roomWet = 0.0;\nvec3 roomGlow = vec3(0.0);\n${ROOM_GLSL}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <lights_fragment_begin>', `vec3 roomAt = vRoom;\n${SHUT}`)
      .replace('#include <lights_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', '') // that's where the sky outside would have been added
      .replace('#include <opaque_fragment>', `
        vec3 facing = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        outgoingLight = outgoingLight * mix(1.0, roomOpen, 0.5) + diffuseColor.rgb * roomLight(vRoom, facing, 0.0) * roomOpen;
        if (roomShine > 0.005) outgoingLight += roomGleam(vRoom, facing, normalize(vRoom + uRoomAt - cameraPosition), mix(60.0, 9.0, roughnessFactor)) * roomShine;
        outgoingLight += diffuseColor.rgb * uSkyIn * roomSheer;
        // Standing water holds a little of the windows.
        if (roomWet > 0.005) { float low_ = 1.0 - max(dot(facing, normalize(cameraPosition - uRoomAt - vRoom)), 0.0); outgoingLight += (uSkyIn * 0.75 + vec3(0.1, 0.045, 0.014) * uBlaze) * roomWet * (0.012 + 0.5 * low_ * low_ * low_); }
        // A soft warm edge, round whatever can be used from here.
        if (roomGlow.r > 0.002) { float edge_ = 1.0 - abs(dot(facing, normalize(cameraPosition - uRoomAt - vRoom))); outgoingLight += roomGlow * (0.07 + edge_ * edge_ * 0.5 + diffuseColor.rgb * 0.5); }
        #include <opaque_fragment>`)
  }
  return material
}

// The panes from inside: frost growing in from the corners in winter, lit from behind, and a little of the room after dark.
export const innerPane = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uSnow: indoors.uSnow, uSnowMap: indoors.uSnowMap, uSkyIn: indoors.uSkyIn, uBlaze: indoors.uBlaze, uLamps: indoors.uLamps },
  vertexShader: 'varying vec2 vPane;\nvarying vec3 vAt;\nvoid main() { vPane = uv * 2.0 - 1.0; vAt = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform vec3 uSkyIn;
    uniform float uSnow, uBlaze, uLamps;
    varying vec2 vPane;
    varying vec3 vAt;
    void main() {
      vec2 at = vAt.xy + vAt.zz;
      vec3 coarse = texture2D(uSnowMap, at * 0.9).rgb, fine = texture2D(uSnowMap, at.yx * 4.3).rgb;
      vec2 pane = abs(vec2(abs(vPane.x) * 2.0 - 1.0, vPane.y > 0.18 ? (vPane.y - 0.18) / 0.41 - 1.0 : (vPane.y + 1.0) / 0.59 - 1.0));
      float corner = pane.x * pane.y + 0.2 * max(pane.x, pane.y) + 0.1 - vPane.y * 0.14;
      float frost = smoothstep(0.62, 1.12, corner + (coarse.b - 0.4) * 0.42 + (fine.b - 0.4) * 0.5) * uSnow;
      vec3 rime = (uSkyIn * 0.95 + vec3(0.16, 0.075, 0.03) * uBlaze * (0.4 + uLamps * 0.6)) * (0.6 + 0.8 * fine.b);
      // The fire and lamps hang faintly in the dark glass.
      vec3 held = vec3(0.05, 0.022, 0.007) * uLamps * uBlaze * (0.5 + 0.5 * coarse.b);
      gl_FragColor = vec4(mix(held, rime * 0.75, frost), frost * 0.75);
      #include <colorspace_fragment>
    }`,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
})

const sky = new THREE.Color(), warm = new THREE.Color()
export function updateIndoors() {
  const u = indoors, t = world.uTime.value, { light } = env, winter = env.seasonMix.winter
  // Low sky, high sky and the ground outside, all of which the windows look out on. Snow throws back far more than grass.
  sky.copy(env.sky).lerp(world.uHorizon.value, 0.45).lerp(env.ground, 0.16 * (1 - winter)).multiplyScalar(env.skyI * (1 - env.night * 0.42) * (1 + winter * 0.12 * (1 - env.night)))
  sky.addScalar(env.flash * 1.6)
  u.uSkyIn.value.copy(sky)
  // The sun's patch on the floor lights the rest of the room too, when it's round on the side with windows.
  const entering = light.intensity * Math.max(Math.abs(light.dir.z), Math.max(0, light.dir.x) * 0.5) * (1 - env.night)
  u.uBounce.value.copy(sky).multiplyScalar(0.18 - env.night * 0.04).add(warm.copy(light.color).multiplyScalar(entering * 0.03))
  const wild = 0.5 + Math.sin(t * 7.3) * 0.22 + Math.sin(t * 11.9 + 1) * 0.16 + Math.sin(t * 19.1 + 2) * 0.12
  u.uBlaze.value = (0.74 + (life.fire - 0.92) * 2.1 + wild * 0.34) * (0.3 + env.dark * 0.7) // someone builds it up at night
  u.uFlame.value.set(DOOR_OF_STOVE[0], DOOR_OF_STOVE[1] + Math.sin(t * 6.1) * 0.022 + Math.sin(t * 9.7 + 1) * 0.014, DOOR_OF_STOVE[2] + Math.sin(t * 5.2 + 2) * 0.03 + Math.sin(t * 8.3) * 0.016)
  u.uLamps.value = THREE.MathUtils.smoothstep(env.dark, 0.15, 0.7)
  if (player.indoors) u.uBot.value.set(player.position.x, player.position.y + player.raise, player.position.z).sub(u.uRoomAt.value)
  else u.uBot.value.set(0, -99, 0)
  u.uDamp.value = Math.max(env.wet, winter * (0.4 + env.rain * 0.6))
  u.uJets.value = player.indoors && !player.sleeping ? 0.3 + env.dark * 0.5 : 0
}
export const ROOM_BOX = new THREE.Vector4(HOUSE.x, HOUSE.z, HOUSE.halfW, HOUSE.halfD)
