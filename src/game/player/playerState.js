import { Vector3 } from 'three'

// Per-frame values live outside React so reading them never causes a re-render.
export const player = {
  position: new Vector3(),
  yaw: Math.PI, // spawns facing north, away from the camera
  speed: 0,
  grounded: true,
  indoors: false,
  raise: 0, // how far a porch step lifts the model above the ground
  sleeping: false,
  anim: 'idle',
  teleport: null, // { x, z } consumed by Player on the next frame
  body: null, // rapier body, excluded from the camera's obstacle ray
}

export const camera = { yaw: 0, inside: false } // `inside` is the camera itself being in the cabin, which may be a moment after the robot

// Colliders the camera looks past. Trees clear themselves out of the way instead (see trees.js), and the cabin's furniture fades.
export const seeThrough = new Set()
