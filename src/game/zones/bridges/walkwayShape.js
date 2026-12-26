import * as THREE from 'three'
import { heightAt, mulberry32 } from '../../world/heightfield'
import { WOOD } from '../../world/textures'
import { chamfered } from '../cabin/Mesher'
import { cap, drape, hangIcicles, Snow, straightEdge } from '../cabin/snow'
import { IRON, mesher, rod, rope, STONES, V } from '../shapes'
import { boulder } from '../Yard'
import { POST_OUT, RAIL, RAIL_LOW, SAG } from './frame'

// A timber bridge or pier, built round the deck line that visitors have always walked on. The
// colliders don't come from here, so nothing about how it looks can change how it's crossed.
const DECK = ['#a08468', '#8d735a', '#7c654f', '#ab9074'], BEAM = '#6f5a48', POST = '#675343'
const SURFACES = [...DECK, BEAM, POST].map((c) => [c, [WOOD, 0]])

export function buildWalkway(f) {
  const { length: L, width: W, bays, spacing, top, at } = f, rand = mulberry32(Math.round(L * 7)), m = mesher(Math.round(L), SURFACES), s = new Snow(), icy = []
  const land = (x, z) => heightAt(...at(x, z)), slope = (x) => Math.atan2(top(Math.min(L, x + 0.1)) - top(Math.max(0, x - 0.1)), 0.2)
  const edge = W + POST_OUT, gaps = []

  // Planks, no two quite alike: widths, gaps, ends and tilts all wander, and each has its nails.
  for (let x = -0.06; x < L + 0.02;) {
    const wide = 0.19 + rand() * 0.1, gap = 0.012 + rand() ** 3 * 0.032, mid = x + wide / 2, on = Math.min(L, Math.max(0, mid))
    const short = rand() < 0.07 ? 0.14 + rand() * 0.16 : 0, long = W * 2 + 0.05 + rand() * 0.11 - short, shift = (rand() - 0.5) * 0.05 + (rand() < 0.5 ? -1 : 1) * short * 0.5
    const y = top(on) - 0.034 + (rand() - 0.5) * 0.014, tilt = (rand() - 0.5) * 0.045, turn = [(rand() - 0.5) * 0.008, (rand() - 0.5) * 0.014, slope(on) + tilt]
    m.box([wide, 0.062, long], [mid, y - 0.031, shift], DECK[Math.floor(rand() ** 1.4 * DECK.length)], { bevel: 0.012, wobble: 0.007, turn, shade: 0.12 })
    for (const z of [-1, 1]) for (const n of [-1, 1]) {
      const px = mid + n * wide * 0.24 + (rand() - 0.5) * 0.015, pz = z * (W - 0.17) + (rand() - 0.5) * 0.03, py = y + Math.sin(turn[2]) * (px - mid) + 0.0035, r = 0.011
      m.begin(IRON, V(px, py, pz), V(1, 0, 0), 0.03)
      m.face(Array.from({ length: 6 }, (_, k) => V(px + Math.cos(k * 1.047) * r, py, pz + Math.sin(k * 1.047) * r)), V(px, py - 1, pz), m.vary(IRON, 0.2))
    }
    x += wide + gap
    gaps.push(x - gap / 2)
  }

  // Three long beams carry the planks, resting on a cross-beam at every pair of posts.
  const hung = 0.1, deep = 0.19
  for (let i = 0; i < bays; i++) {
    const x0 = i * spacing, x1 = (i + 1) * spacing
    for (const z of [-W * 0.8, 0, W * 0.8]) m.beam(chamfered(-deep, 0, -0.06, 0.06, 0.014), (y, w, e) => V(e ? x1 + 0.09 : x0 - 0.09, top(e ? x1 : x0) - hung + y, z + w + (i % 2 ? 0.008 : -0.008)), BEAM, 0.1)
  }
  for (let i = 0; i <= bays; i++) {
    const x = i * spacing, y = top(x), under = y - hung - deep, posts = []
    for (const side of [-1, 1]) {
      const z = side * edge, ground = Math.max(land(x, z), -3), foot = Math.min(ground, y - 0.3) - 0.5, lean = [(rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03]
      const head = V(x + lean[0], y + 1.0 + (rand() - 0.5) * 0.05, z + lean[1]), base = V(x - lean[0] * 2, foot, z + side * 0.05)
      rod(m, base, head, 0.108, 0.088, POST, { sides: 10, shade: 0.12 })
      rod(m, head.clone().add(V(0, -0.004, 0)), head.clone().add(V(0, 0.03, 0)), 0.088, 0.062, POST, { sides: 10 })
      posts.push({ x, z, ground, head })
      // Rope lashed twice round the post at each rail.
      for (const h of [RAIL, RAIL_LOW]) for (const k of [-0.022, 0.018]) m.add(new THREE.TorusGeometry(0.102, 0.021, 5, 11), '#c9b184', { at: [x, y + h + k, z], turn: [Math.PI / 2 + (rand() - 0.5) * 0.12, 0, 0], shade: 0.05 })
      cap(s, { at: [head.x, head.y + 0.018, head.z], size: [0.235, 0.235], depth: 0.1 + rand() * 0.07, seed: 400 + i * 2 + side })
    }
    const drop = under - Math.max(posts[0].ground, posts[1].ground)
    // Pairs of planks bolted either side of the posts.
    if (drop > 0.12) for (const k of [-1, 1]) m.box([0.07, 0.19, edge * 2 + 0.42], [x + k * 0.118, under - 0.1, 0], BEAM, { bevel: 0.016, wobble: 0.01, shade: 0.12 })
    for (const { z } of posts) if (drop > 0.12) rod(m, V(x - 0.18, under - 0.1, z), V(x + 0.18, under - 0.1, z), 0.017, 0.017, IRON, { sides: 6 })
    if (drop > 0.95) {
      // Crossed braces between the pair, and knees out to the beams on either side.
      const low = Math.max(Math.max(posts[0].ground, posts[1].ground) + 0.15, under - 2.1)
      for (const k of [-1, 1]) {
        const a = V(x + k * 0.125, under - 0.24, -k * edge), b = V(x + k * 0.125, low, k * edge)
        brace(m, a, b, 0.055, 0.022, V(1, 0, 0))
        for (const p of [a, b]) rod(m, p.clone().add(V(-0.05, 0, 0)), p.clone().add(V(0.05, 0, 0)), 0.016, 0.016, IRON, { sides: 6 })
      }
      for (const side of [-1, 1]) for (const k of [-1, 1]) {
        const reach = x + k * 0.82
        if (reach < 0 || reach > L) continue
        brace(m, V(x + k * 0.05, under - 0.78, side * edge), V(reach, top(reach) - hung - 0.08, side * (W * 0.8 + 0.09)), 0.045, 0.028, V(0, 0, 1))
      }
    }
    if (i < bays) for (const side of [-1, 1]) {
      const x1 = x + spacing, z = side * edge, y1 = top(x1)
      rope(m, V(x, y + RAIL, z), V(x1, y1 + RAIL, z), SAG * (0.85 + rand() * 0.3), { r: 0.021, parts: 7 })
      rope(m, V(x, y + RAIL_LOW, z), V(x1, y1 + RAIL_LOW, z), SAG * (0.6 + rand() * 0.3), { r: 0.017, parts: 6 })
      // Snow has blown up against the rails and been walked off the middle.
      const from = x + 0.1 + rand() * 0.5, to = x1 - 0.1 - rand() * 0.5, wide = W * (0.34 + rand() * 0.3)
      drape(s, {
        columns: Math.round((to - from) * 15), rows: 7, depth: 0.05, seed: 500 + i * 2 + side,
        place: (u, w) => { const px = from + (to - from) * u, pz = side * (W - 0.03 - wide / 2 - w * side * (wide / 2) * (0.62 + 0.24 * Math.sin(px * 3.1 + side) + 0.16 * Math.sin(px * 8.3 + side * 2 + i))); return { point: V(px, top(px) - 0.032, pz), up: V(0, 1, 0), uv: [px, pz] } },
        shape: (u) => { const px = from + (to - from) * u; return 1 - 0.6 * Math.exp(-((Math.min(...gaps.filter((g) => Math.abs(g - px) < 0.3).map((g) => Math.abs(g - px)), 1) / 0.03) ** 2)) },
      })
      if (Math.min(land(x, z), land(x1, z)) < under - 0.5) icy.push(straightEdge(V(x + 0.15, y - 0.09, side * (W + 0.03)), V(x1 - 0.15, y1 - 0.09, side * (W + 0.03)), i * 3 + side))
    }
  }

  for (const [x, out] of [[0, -1], [L, 1]]) if (land(x + out * 0.6, 0) > 0.25) landing(m, s, f, x, out, rand)
  return { wood: m.geometry(), snow: s.geometry(), ice: icy.length ? hangIcicles(icy, { seed: Math.round(L) + 3, gap: 0.2, longest: 0.34 }) : null }
}

// A plank set on edge between two points. `face` is the way its broad side looks.
function brace(m, a, b, half, thick, face) {
  const dir = b.clone().sub(a).normalize(), q = dir.clone().cross(face).normalize()
  m.beam(chamfered(-half, half, -thick, thick, 0.008), (u, v, e) => (e ? b : a).clone().addScaledVector(dir, e ? 0.09 : -0.09).addScaledVector(q, u).addScaledVector(face, v), BEAM, 0.14)
}

// Where the deck comes ashore: a heavy sill, stone steps as tall as the rise needs, boulders holding
// the bank, and a few slabs leading off.
function landing(m, s, f, x, out, rand) {
  const { width: W, top, at } = f, ground = (px, pz) => heightAt(...at(px, pz)), deck = top(x)
  m.box([0.24, 0.42, W * 2 + 0.5], [x + out * 0.13, deck - 0.27, 0], BEAM, { bevel: 0.03, wobble: 0.02 })
  const rise = deck - 0.03 - ground(x + out * 0.9, 0), steps = Math.max(1, Math.min(3, Math.round(rise / 0.15)))
  for (let k = 0; k < steps; k++) {
    const mid = x + out * (0.44 + k * 0.38), high = deck - 0.05 - (rise * (k + 1)) / (steps + 0.6)
    // Each step is two or three stones, never the same width.
    const cuts = rand() < 0.5 ? [-1, -0.25, 0.38, 1] : [-1, 0.12, 1]
    for (let c = 0; c < cuts.length - 1; c++) {
      const a = cuts[c] * (W + 0.05), b = cuts[c + 1] * (W + 0.05), y = Math.max(high, ground(mid, (a + b) / 2) + 0.025)
      m.box([0.42, 0.42, b - a - 0.03], [mid + (rand() - 0.5) * 0.04, y - 0.21 + (rand() - 0.5) * 0.014, (a + b) / 2], STONES[Math.floor(rand() * 4)], { bevel: 0.05, wobble: 0.026, shade: 0.12, turn: [0, (rand() - 0.5) * 0.05, 0] })
    }
  }
  const past = 0.44 + steps * 0.38
  for (let k = 0; k < 6; k++) {
    const px = x + out * (past + 0.12 + k * 0.33), pz = (k % 2 ? 1 : -1) * (0.18 + rand() * W * 0.35), w = 0.36 + rand() * 0.24
    m.box([w, 0.2, w * (0.8 + rand() * 0.5)], [px, ground(px, pz) - 0.065 + rand() * 0.012, pz], STONES[Math.floor(rand() * 4)], { bevel: 0.055, wobble: 0.04, turn: [0, rand() * 3, 0], shade: 0.12 })
  }
  const shapes = [boulder(7, 2), boulder(21, 2), boulder(35, 2)]
  for (const side of [-1, 1]) for (let k = 0; k < 7; k++) {
    const px = x - out * (1.15 - k * 0.36) + (rand() - 0.5) * 0.2, pz = side * (W + 0.36 + rand() * 0.34), size = 0.19 + rand() * 0.2, y = ground(px, pz)
    if (y < -0.4) continue
    m.add(shapes[k % 3], STONES[Math.floor(rand() * 4)], { at: [px, y + size * 0.12, pz], turn: [rand(), rand() * 6, rand()], scale: [size * 1.15, size, size], shade: 0.16 })
    if (y > 0.3 && k % 2 === 0) cap(s, { at: [px, y + size * 0.72, pz], size: [size * 1.1, size * 0.95], depth: 0.1, seed: 700 + k + side })
  }
}
