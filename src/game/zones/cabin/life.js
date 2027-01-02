import * as THREE from 'three'
import { env } from '../../world/environment'
import { world } from '../../world/uniforms'
import { HOUSE } from '../../world/layout'
import { player } from '../../player/playerState'
import { D, LANTERN, W } from './cabin'

// Everything about the cabin that changes from moment to moment, updated once a frame.
export const life = {
  door: 0, // radians
  fire: 1,
  greet: 0, // 0 to 1 as the robot comes near
  lamp: new THREE.Vector3(), // where the swaying lantern is, in the house
  lampPower: 1,
  sway: [0, 0],
  walker: new THREE.Vector4(0, 1, 0, 0),
}

const NOTICES_AT = 6
const AT_THE_STEP = 2.1
const AT_THE_MAT = 1.45 // the same, from the inside
const AJAR = 0.5
const WIDE = 1.75 // clears the doorway, so the robot never walks through the leaf

const walk = { wait: 9, from: 0, to: 0, time: 0, length: 0 }
const swing = new THREE.Vector3(), tilt = new THREE.Euler()

function passBy(dt) {
  if (walk.time < walk.length) {
    walk.time += dt
    const t = walk.time / walk.length
    life.walker.z = THREE.MathUtils.lerp(walk.from, walk.to, t)
    life.walker.w = 0.72 * Math.min(1, t * 8, (1 - t) * 8)
    return
  }
  life.walker.w = 0
  // Nobody's home to cast a shadow while the visitor is the one inside.
  if (!player.indoors) walk.wait -= dt
  if (walk.wait > 0) return
  walk.wait = 14 + Math.random() * 26
  const across = Math.random() < 0.3 // along the front, rather than a side
  const reach = (across ? D : W) / 2 - 0.4, way = Math.random() < 0.5 ? 1 : -1
  life.walker.set(across ? 1 : 0, across || Math.random() < 0.5 ? 1 : -1, 0, 0)
  Object.assign(walk, { from: -reach * way, to: reach * way, time: 0, length: (reach * 2) / (0.8 + Math.random() * 0.4) })
}

// Returns true on the frame the door starts to open or close.
export function updateLife(dt) {
  const t = world.uTime.value, ease = (rate) => Math.min(1, dt * rate)
  const away = Math.hypot(player.position.x - HOUSE.doorX, player.position.z - HOUSE.doorZ)
  const near = away < NOTICES_AT && !player.indoors
  life.greet += ((near ? 1 : 0) - life.greet) * ease(2.2)

  const target = away < (player.indoors ? AT_THE_MAT : AT_THE_STEP) ? WIDE : near ? AJAR : 0
  const moved = target !== life.target && life.target !== undefined
  life.target = target
  life.door += (target - life.door) * ease(target > AJAR ? 7 : 3.2)
  if (life.door < 0.004 && !target) life.door = 0

  // Two slow swings that never quite repeat, wider in a wind.
  const wide = 0.03 + env.wind * 0.085
  life.sway[0] = (Math.sin(t * 1.55) + Math.sin(t * 2.3 + 1) * 0.35) * wide
  life.sway[1] = Math.sin(t * 1.23 + 2) * wide * 0.6
  swing.set(0, -LANTERN.drop, 0).applyEuler(tilt.set(life.sway[0], 0, life.sway[1]))
  life.lamp.copy(LANTERN.hook).add(swing)
  const flame = 0.96 + Math.sin(t * 9.1) * 0.02 + Math.sin(t * 14.7 + 2) * 0.02
  life.lampPower = flame * (0.95 + life.greet * 0.85)

  // A fire's flicker is a few uneven rhythms on top of a slow swell.
  life.fire = 0.92 + Math.sin(t * 1.1) * 0.04 + Math.sin(t * 5.3 + 1) * 0.035 + Math.sin(t * 8.9) * Math.sin(t * 3.1) * 0.06

  passBy(dt)
  return moved
}
