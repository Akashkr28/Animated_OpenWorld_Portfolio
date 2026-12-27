import * as THREE from 'three'
import { heightAt } from './heightfield'
import { CAMP } from './layout'
import { env } from './environment'
import { lampUniforms, POSTS_GLSL } from './lamps'
import { world } from './uniforms'

// Light from the campfire and from the lamp in the tent. Like the cabin's, it's worked out inside the
// materials it falls on, so it costs nothing anywhere else and adds no real light.
const ground = heightAt(CAMP.x, CAMP.z)
const { tent } = CAMP
export const LAMP = { along: 0.12, height: 0.98 } // the tent lamp, in the tent
export const campfire = {
  uCampfire: { value: new THREE.Vector4(CAMP.x, ground + 0.55, CAMP.z, 0) },
  uTentLamp: { value: new THREE.Vector4(CAMP.x + tent.x + tent.face[0] * LAMP.along, ground + LAMP.height, CAMP.z + tent.z + tent.face[1] * LAMP.along, 0) },
  uTentFace: { value: new THREE.Vector2(...tent.face) },
  ...lampUniforms, // every lantern's pool of light comes along, so whatever calls campLight gets both
}
export const fire = { heat: 1, flicker: 1 }

export function updateCampfire(dt) {
  const t = world.uTime.value
  // Heavy rain puts it out. Snow only hisses.
  const wet = env.rain * (1 - env.seasonMix.winter)
  fire.heat += ((wet > 0.55 ? 0.12 : 1) - fire.heat) * Math.min(1, dt * 0.8)
  fire.flicker = 0.86 + Math.sin(t * 2.1) * 0.05 + Math.sin(t * 7.3 + 1) * 0.06 + Math.sin(t * 12.7) * Math.sin(t * 4.1) * 0.1 + env.wind * Math.sin(t * 9.7 + 2) * 0.05
  campfire.uCampfire.value.w = fire.heat * fire.flicker * (0.1 + env.dark * 0.9)
  campfire.uTentLamp.value.w = env.dark * (0.95 + Math.sin(t * 8.3) * 0.02)
}

export const CAMP_GLSL = /* glsl */ `
  uniform vec4 uCampfire, uTentLamp;
  uniform vec2 uTentFace;
  vec3 fireLight(vec3 at, vec3 n) {
    vec3 to = uCampfire.xyz - at;
    float d2 = dot(to, to);
    if (d2 > 170.0) return vec3(0.0);
    float d = sqrt(d2), power = uCampfire.w * 4.3 * (0.16 + 0.84 * max(dot(n, to / d), 0.0)) / (0.9 + d2 * 0.4) * (1.0 - smoothstep(7.5, 13.0, d));
    return vec3(1.0, 0.44, 0.12) * power;
  }
  // The lamp fills the tent and leaves only through its open end, in the shape of the opening.
  vec3 lampLight(vec3 at, vec3 n) {
    vec3 q = at - uTentLamp.xyz;
    float d2 = dot(q, q);
    if (d2 > 60.0) return vec3(0.0);
    float along = dot(q.xz, uTentFace), across = abs(dot(q.xz, vec2(-uTentFace.y, uTentFace.x))), end = ${(CAMP.tent.half - LAMP.along).toFixed(2)};
    float seen = step(along, end) * step(-${(CAMP.tent.half + LAMP.along + 0.05).toFixed(2)}, along) * step(across, ${(CAMP.tent.wide + 0.02).toFixed(2)});
    if (along > end) {
      float k = end / along, high = ${LAMP.height.toFixed(2)} + q.y * k, room = ${CAMP.tent.wide.toFixed(2)} * (1.0 - high / ${CAMP.tent.high.toFixed(2)}) - across * k;
      seen = smoothstep(-0.02, 0.05 + along * 0.05, room) * smoothstep(-0.12, 0.02, high);
    }
    return vec3(1.0, 0.62, 0.27) * uTentLamp.w * 1.25 * seen * (0.2 + 0.8 * max(dot(n, -q / sqrt(d2)), 0.0)) / (0.3 + d2 * 0.8) * (1.0 - smoothstep(4.5, 7.5, sqrt(d2)));
  }
  ${POSTS_GLSL}
  vec3 campLight(vec3 at, vec3 n) {
    vec2 away = at.xz - uCampfire.xz;
    vec3 posts = postLight(at, n) + groveLight(at, n);
    return dot(away, away) > 180.0 ? posts : posts + fireLight(at, n) + lampLight(at, n);
  }
`
