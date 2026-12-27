import * as THREE from 'three'
import { heightAt } from '../../world/heightfield'
import { LIP, RIVER } from '../../world/layout'

// The waterfall's own frame: `s` runs across it, `h` is metres fallen from the lip, and `out` points
// downstream, away from the cliff. The cliff, the water, the ice and the pool are all placed in it.
export const lip = RIVER[LIP[0]], foot = RIVER[LIP[1]]
const run = Math.hypot(foot.x - lip.x, foot.z - lip.z)
export const out = [(foot.x - lip.x) / run, (foot.z - lip.z) / run], across = [-out[1], out[0]]
export const FALL = lip.y - foot.y + 0.25 // metres, down to the pool
export const wide = (h) => lip.w + (foot.w - lip.w) * Math.min(1, h / FALL)
export const spot = (s, d) => [lip.x + across[0] * s + out[0] * d, lip.z + across[1] * s + out[1] * d]
export const inFrame = (x, z) => ({ s: (x - lip.x) * across[0] + (z - lip.z) * across[1], d: (x - lip.x) * out[0] + (z - lip.z) * out[1] })

// How far out the rock face is at each height, down the middle and to either side.
const STEP = 0.25, ROWS = Math.ceil(FALL / STEP) + 2, LANES = 9
const face = Array.from({ length: LANES }, (_, k) => {
  const s = (k / (LANES - 1) * 2 - 1) * 3.4, line = []
  let d = -1.5
  for (let r = 0; r < ROWS; r++) {
    const y = lip.y - 0.4 - r * STEP
    while (d < 11 && heightAt(...spot(s, d)) > y) d += 0.08
    line.push(d)
  }
  return line
})
export function faceAt(s, h) {
  const k = THREE.MathUtils.clamp(((s / 3.4 + 1) / 2) * (LANES - 1), 0, LANES - 1.001), r = THREE.MathUtils.clamp(h / STEP, 0, ROWS - 1.001)
  const i = Math.floor(k), j = Math.floor(r), at = (a, b) => face[a][b] + (face[a][b + 1] - face[a][b]) * (r - j)
  return at(i, j) + (at(i + 1, j) - at(i, j)) * (k - i)
}
// The path the water takes: thrown clear of the lip, then down just in front of the rock.
const middle = Array.from({ length: ROWS }, (_, r) => {
  const h = r * STEP
  let rock = 0
  for (const s of [-2, -1, 0, 1, 2]) rock += faceAt(s, h) / 5
  return Math.max(rock + 0.55, -0.5 + 1.15 * Math.sqrt(h))
})
for (let pass = 0; pass < 6; pass++) for (let r = 1; r < ROWS - 1; r++) middle[r] = (middle[r - 1] + middle[r] * 2 + middle[r + 1]) / 4
for (let r = 1; r < ROWS; r++) middle[r] = Math.max(middle[r], middle[r - 1])
export function waterAt(h) {
  const r = THREE.MathUtils.clamp(h / STEP, 0, ROWS - 1.001), j = Math.floor(r)
  return middle[j] + (middle[j + 1] - middle[j]) * (r - j)
}
export const LANDS = waterAt(FALL) // how far out the water hits the pool

// Rocks standing out through the falling water, as [s, h, radius]. The sheets part around them.
export const SPLITS = [[-0.75, 4.6, 0.72], [1.35, 7.4, 0.86], [-1.65, 10.4, 0.8], [0.35, 13.1, 0.92]]
