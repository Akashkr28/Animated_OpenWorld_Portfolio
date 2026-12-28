import * as THREE from 'three'
import { player } from '../player/playerState'

// The wind on the mountain top. One gust drives the flag, the sound and the blowing snow, so they rise together.
export const summit = {
  here: 0, // 0 to 1 as the visitor climbs out above the trees
  gust: 0, // 0 to 1
  wind: 0.3, // up there, on the same scale as `env.wind`
}
if (import.meta.env.DEV) window.__summit = summit // for checking gusts
export const summitUniforms = { uHere: { value: 0 }, uGust: { value: 0 }, uFlow: { value: new THREE.Vector2() } } // the last is how far the wind up there has carried things
const smooth = THREE.MathUtils.smoothstep

export function updateSummit(dt, t, wind, angle) {
  summit.here = player.indoors ? 0 : smooth(player.position.y, 25, 37)
  // Three slow rhythms that rarely line up, so gusts come at odd times and some are much stronger.
  summit.gust = smooth(Math.sin(t * 0.41) * 0.5 + Math.sin(t * 0.97 + 1.3) * 0.35 + Math.sin(t * 2.3 + 0.4) * 0.15, 0.05, 0.85)
  summit.wind = Math.min(1.3, wind * 0.7 + 0.24 + summit.gust * 0.66)
  summitUniforms.uHere.value = summit.here
  summitUniforms.uGust.value = summit.gust
  summitUniforms.uFlow.value.x += Math.cos(angle) * summit.wind * dt
  summitUniforms.uFlow.value.y += Math.sin(angle) * summit.wind * dt
}
