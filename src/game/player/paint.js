import * as THREE from 'three'
import { MIRROR_GLSL, mirror } from '../world/mirror'
import { CAMP_GLSL, campfire } from '../world/campfire'
import { env } from '../world/environment'
import { scratchMap, snowMap } from '../world/textures'
import { indoors, ROOM_GLSL } from '../zones/cabin/indoors'
import { jetUniforms } from './thrust'

// The robot's finish: painted metal under a clear coat, with seams, wear only where the model's colour alpha
// marks it, his own jets' glow, frost in winter and drops of rain. Nothing else on the island pays for any of it.
export const skin = {
  uPorch: { value: new THREE.Vector4() }, uFill: { value: 0 }, // the porch lantern, and a faint fill so his dark side stays readable at night
  uBeads: { value: 0 }, uChill: { value: 0 }, // how wet and how frosted he is
  uInside: { value: new THREE.Vector3() }, // his middle, in the world
  uHome: { value: 0 }, // 1 while he's in the cabin
  uRestAt: { value: new THREE.Matrix4() }, // from the model file's packed numbers to metres, standing at rest
}

const REST = /* glsl */ `
  uniform mat4 uRestAt;
  varying vec3 vRest, vRestN;`
const REST_AT = 'vRest = (uRestAt * vec4(position, 1.0)).xyz;\nvRestN = normal;'

const DROPS = /* glsl */ `
  uniform float uBeads, uTime;
  uniform sampler2D uSnowMap;
  vec3 dropHash(vec2 p) { return fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))) * 43758.5453); }
  // How high water stands here, in metres. Beads that gather and dry where they land, and on anything upright a few that run.
  float drops(vec2 p, float upright, float pixel) {
    if (uBeads < 0.01 || pixel > 0.012) return 0.0;
    float high = 0.0;
    for (int k = 0; k < 2; k++) {
      float size = k == 0 ? 0.046 : 0.021;
      vec2 q = p / size + float(k) * 7.3, id = floor(q);
      vec3 h = dropHash(id);
      float life = fract(uTime * (0.05 + h.x * 0.08) + h.y * 7.0), r = (0.12 + fract(h.z * 7.7) * 0.2) * smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.8, 1.0, life));
      vec2 d = fract(q) - 0.5 - (h.xy - 0.5) * 0.34; // never far enough off to be cut by its neighbour
      d.y *= 1.0 - 0.22 * upright * step(0.0, d.y);
      if (h.z < uBeads * (k == 0 ? 0.42 : 0.3)) high = max(high, sqrt(max(r * r - dot(d, d), 0.0)) * size);
    }
    if (upright > 0.3) {
      float wide = 0.062, col = floor(p.x / wide);
      vec3 h = dropHash(vec2(col, 3.0));
      float fall = fract(uTime * (0.09 + h.x * 0.12) + h.y), run = floor(uTime * (0.09 + h.x * 0.12) + h.y);
      vec3 j = dropHash(vec2(col, run));
      float head = 1.9 - fall * 1.7, x = p.x - (col + 0.3 + j.x * 0.4) * wide - sin(p.y * 34.0 + j.y * 9.0) * 0.004;
      if (j.z < uBeads * 0.5) {
        vec2 d = vec2(x, (p.y - head) * 0.72);
        high = max(high, sqrt(max(0.000085 - dot(d, d), 0.0)));
        float behind = p.y - head; // the wet line it leaves, broken up as it dries
        high = max(high, step(0.0, behind) * (1.0 - smoothstep(0.1, 0.42, behind)) * sqrt(max(0.000012 - x * x, 0.0)) * 0.7);
      }
    }
    return high * upright + high * (1.0 - upright) * 0.8;
  }
  // Leans a normal by a height that changes across the screen.
  vec3 raised(vec3 n, vec3 at, float h) {
    vec3 px = dFdx(at), py = dFdy(at), r1 = cross(py, n), r2 = cross(n, px);
    float det = dot(px, r1);
    vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    return normalize(max(abs(det), 1e-9) * n - slope);
  }`

// `body` and `trim` repaint what's teal and what's coral on the visitor's own robot, for anyone else built like him.
// `vehicle` is for anything else in the same paint: no seams, no jets, and its own weather. There an alpha of 1 marks rubber.
export function paintRobot(standard, { body, trim, vehicle } = {}) {
  const dye = { uBody: { value: new THREE.Color(body ?? '#ffffff') }, uTrim: { value: new THREE.Color(trim ?? '#ffffff') }, uDyed: { value: new THREE.Vector2(body ? 1 : 0, trim ? 1 : 0) } }
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.08, clearcoat: 0.75, clearcoatRoughness: 0.1 })
  m.name = standard?.name ?? 'shell'
  if (vehicle) m.defines = { ...m.defines, VEHICLE: '' }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, skin, mirror, scratchMap, snowMap, campfire, jetUniforms, indoors, dye, vehicle)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${REST}\nflat varying float vPart;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${REST_AT}\nvPart = 0.0;\n#ifdef USE_SKINNING\nvPart = skinIndex.x;\n#endif`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uPorch;
        uniform vec3 uInside, uBody, uTrim;
        uniform vec2 uDyed;
        uniform float uFill, uChill, uPower;
        #ifdef VEHICLE
          uniform float uNight;
        #endif
        uniform sampler2D uScratches;
        varying vec3 vRest, vRestN;
        flat varying float vPart;
        float worn = 0.0, chipped = 0.0, seam = 0.0, seamHigh = 0.0, frost = 0.0, bead = 0.0, steel = 0.0;
        ${MIRROR_GLSL}
        ${CAMP_GLSL}
        #ifndef VEHICLE
          ${ROOM_GLSL}
        #endif
        float atHome = 0.0; // in the cabin, where he's lit as the room is
        vec3 roomAt = vec3(0.0);
        ${DROPS}
        // Where one panel of his shell meets the next. Only the white parts have any.
        float panels(vec3 p, float part) {
          float d = 9.0;
          if (part > 0.5 && part < 1.5) {
            d = abs(p.z + 0.075); // over the top of the head, from ear to ear
            if (p.z < -0.075) d = min(d, abs(p.y - 1.215)); // and round the back of it
          } else if (part < 0.5) {
            if (p.z > 0.12) { vec2 q = abs(p.xy - vec2(0.0, 0.77)) - vec2(0.172, 0.143) + 0.035; d = abs(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.035); } // the chest panel
            if (p.y > 0.6) d = min(d, abs(p.z + 0.03)); // down each side
            else d = min(d, min(abs(p.x - p.z), abs(p.x + p.z)) * 0.707); // four below the belt
          } else d = abs(p.y - 0.605 + abs(p.x) * 0.05);
          return d;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float rubber = 0.0, rub = vColor.a, light0 = min(vColor.r, min(vColor.g, vColor.b)), pixel = length(fwidth(vRest));
        vec3 side = abs(vRestN);
        vec2 on = side.x > side.y && side.x > side.z ? vRest.zy : side.y > side.z ? vRest.xz : vRest.xy;
        float upright = side.y > max(side.x, side.z) ? 0.0 : 1.0;
        float teal = step(vColor.r * 3.0, vColor.g) * step(0.12, vColor.g), coral = step(vColor.g * 3.0, vColor.r) * step(0.5, vColor.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, uBody * smoothstep(0.0, 0.37, vColor.g), teal * uDyed.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, coral * uDyed.y);
        steel = 1.0 - smoothstep(0.1, 0.16, max(vColor.r, max(vColor.g, vColor.b))); // joints and nozzles are bare dark metal
        // Paint is never perfectly even, but you have to look for it.
        #ifdef VEHICLE
          rubber = step(0.95, rub); rub *= 1.0 - rubber; steel = 0.0; light0 = 0.0;
        #endif
        float cloud = texture2D(uSnowMap, on * 0.9).b, grit = texture2D(uSnowMap, on * 5.3 + 0.4).b;
        diffuseColor.rgb *= 0.975 + cloud * 0.05;
        if (rub > 0.02) {
          float fine = min(texture2D(uScratches, on * 1.6).r * 2.0 + texture2D(uScratches, on.yx * 2.7 + 0.3).r * 1.2, 1.0) * (1.0 - smoothstep(0.004, 0.014, pixel));
          worn = fine * rub * 0.55 + rub * rub * 0.16 * smoothstep(0.35, 0.6, grit);
          chipped = smoothstep(0.0, 0.035 + pixel * 2.0, grit * 0.62 + cloud * 0.26 + rub * 0.36 - 0.705) * smoothstep(0.25, 0.6, rub);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - worn * 0.42), vec3(0.33, 0.345, 0.37), chipped * 0.8);
        }
        if (light0 > 0.55) {
          float d = panels(vRest, vPart), soft = max(fwidth(d), 0.0006), near = clamp(0.0062 / soft, 0.0, 1.0);
          seam = (1.0 - smoothstep(0.0016, 0.0016 + soft * 1.2, d)) * near;
          seamHigh = -0.0022 * (1.0 - smoothstep(0.0012, 0.0056, d)) * smoothstep(0.0, 0.5, near);
          diffuseColor.rgb *= 1.0 - seam * 0.66;
          diffuseColor.rgb *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.013, d)) * near; // dust along the edge
        }
        roughnessFactor = mix(clamp(0.4 + worn * 0.35, 0.05, 1.0), 0.44, max(steel, chipped));
        roughnessFactor = mix(roughnessFactor, 0.92, rubber);
        // Frost creeps over whatever faces up.
        frost = uChill * smoothstep(0.5, 0.95, vRestN.y + (grit - 0.45) * 0.7 + (cloud - 0.45) * 0.4) * step(1.0, vPart + step(0.9, vRest.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.84, 0.93), frost * 0.55);
        roughnessFactor = mix(roughnessFactor, 0.7, frost);`)
      // Bare metal only shines where there's a real sky to reflect. On phones it's treated as grey paint.
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.75 * uMirrorOn, max(steel, chipped * 0.8));`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        float water = drops(on, upright, pixel);
        bead = smoothstep(0.0004, 0.0016, water);
        normal = raised(normal, -vViewPosition, seamHigh * 1.4 + water * 0.8);
        #ifdef USE_CLEARCOAT
          clearcoatNormal = raised(clearcoatNormal, -vViewPosition, seamHigh + water * 1.3);
        #endif
        diffuseColor.rgb *= 1.0 - bead * 0.1;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat *= (1.0 - chipped) * (1.0 - rubber) * (1.0 - frost * 0.85) * (1.0 - steel * 0.7) * (1.0 - seam);
        material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.035, bead);
        material.clearcoatRoughness += worn * 0.25;`)
      // The light his jets throw on the ground shines from inside him, and must not light him up from within.
      .replace('#include <lights_fragment_begin>', `
        #ifndef VEHICLE
          roomAt = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz - uRoomAt;
          atHome = inRoom(roomAt) ? 1.0 : 0.0;
        #endif
        ${THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `$&
        #ifndef VEHICLE
          if (atHome > 0.5) { vec3 sunward = normalize((vec4(directLight.direction, 0.0) * viewMatrix).xyz); directLight.color *= sunGate(roomAt, sunward) * mix(moonlit() * vec3(0.72, 0.68, 0.62), vec3(0.62, 0.5, 0.36), uNight) * sunShade(roomAt, sunward, 1.0); }
        #endif`).replaceAll('( directLight.visible && receiveShadow )', '( directLight.visible && receiveShadow && atHome < 0.5 )').replace('getPointLightInfo( pointLight, geometryPosition, directLight );', `$&
        directLight.color *= smoothstep(0.35, 0.8, distance(pointLight.position, (viewMatrix * vec4(uInside, 1.0)).xyz)) * (1.0 - atHome);`)}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 1.0 - atHome;
        reflectedLight.indirectSpecular *= 1.0 - atHome;`)
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition), to = (viewMatrix * vec4(uPorch.xyz, 1.0)).xyz + vViewPosition, coatN = clearcoatNormal;
        float away = length(to), power = uPorch.w * (1.0 - smoothstep(3.0, 8.0, away)) / (0.6 + away * away * 0.45);
        to /= away;
        outgoingLight += vec3(1.0, 0.56, 0.22) * power * (diffuseColor.rgb * max(dot(normal, to) * 0.7 + 0.3, 0.0) + pow(max(dot(coatN, normalize(to + eye)), 0.0), 90.0) * 0.6);
        outgoingLight += diffuseColor.rgb * vec3(0.6, 0.78, 1.0) * uFill * (0.35 + 0.65 * max(dot(normal, eye), 0.0));
        vec3 worldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        #ifndef VEHICLE
        if (atHome > 0.5) outgoingLight += diffuseColor.rgb * (roomLight(roomAt, worldN, 1.0) * mix(vec3(1.0, 0.9, 0.75), vec3(1.12, 0.94, 0.74), uNight) + vec3(0.15, 0.085, 0.042) * uBlaze * uLamps) + roomGleam(roomAt, normalize((vec4(coatN, 0.0) * viewMatrix).xyz), -normalize((vec4(eye, 0.0) * viewMatrix).xyz), 40.0) * 0.5;
        else
        #endif
        outgoingLight += diffuseColor.rgb * campLight(cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, worldN);
        // His jets, seen only on what's low and faces down, and gone by the belt.
        float under = (1.0 - smoothstep(0.32, 0.62, vRest.y)) * clamp(0.35 - vRestN.y * 0.75, 0.0, 1.0);
        outgoingLight += diffuseColor.rgb * vec3(0.12, 0.62, 0.85) * under * under * uPower * mix(0.12, 0.5, uNight) * (1.0 - atHome * 0.6);
        // The clear coat: what's around him, softly, and mostly where he curves away. Drops hold a sharper picture.
        vec3 back = normalize((vec4(reflect(-eye, coatN), 0.0) * viewMatrix).xyz);
        float slant = pow(1.0 - clamp(dot(coatN, eye), 0.0, 1.0), 4.0), coat = (1.0 - rubber) * (1.0 - chipped * 0.7) * (1.0 - frost) * (1.0 - seam) * (1.0 - steel * 0.5);
        outgoingLight += surroundings(back, mix(2.3, 0.6, bead)) * mix(vec3(1.0), vec3(0.95, 0.72, 0.5), atHome) * coat * (0.045 + slant * 0.42 + bead * 0.13);
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => (vehicle ? 'vehicle-paint' : 'robot-paint')
  return m
}

// The visor lights itself, so it needs its own glass: the surroundings over the glow, strongest where
// it curves away, one crisp highlight from the moon or sun, and rain standing on it.
export function glassVisor(material) {
  const light = { uLightDir: { value: env.light.dir }, uLightColor: { value: env.light.color } }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mirror, light, skin, snowMap, jetUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFace, vFrom;\n${REST}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${REST_AT}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFace = transformedNormal;\nvFrom = -mvPosition.xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFace, vFrom, vRest, vRestN;
        uniform vec3 uLightDir, uLightColor;
        uniform float uPower, uHome;
        ${MIRROR_GLSL}
        ${DROPS}`)
      .replace('#include <opaque_fragment>', `
        float glassy = smoothstep(0.05, 0.3, vColor.b - vColor.g * 1.2) * step(vColor.r, vColor.b * 0.6);
        float water = drops(vRest.xy, 1.0, length(fwidth(vRest))), bead = smoothstep(0.0004, 0.0016, water) * step(0.3, vRestN.z);
        vec3 eye = normalize(vFrom), n = raised(normalize(vFace), -vFrom, water * 1.2), back = normalize((vec4(reflect(-eye, n), 0.0) * viewMatrix).xyz);
        float slant = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 3.0);
        vec3 seen = surroundings(back, 0.0) * (0.16 + slant * 0.9 + bead * 0.16) + uLightColor * pow(max(dot(back, uLightDir), 0.0), 350.0) * 3.0 * (1.0 - uHome);
        // A deeper colour under the glass keeps the reflections readable.
        if (vRest.y < 0.5) outgoingLight *= clamp(uPower * 1.8, 0.05, 1.0); // the nozzles go dark with his jets
        outgoingLight = mix(outgoingLight, outgoingLight * (0.72 - bead * 0.1) + seen, glassy);
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'visor'
  material.needsUpdate = true
}
