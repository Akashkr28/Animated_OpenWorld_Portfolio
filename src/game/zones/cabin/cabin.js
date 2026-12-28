import * as THREE from 'three'
import { HOUSE, PORCH } from '../../world/layout'
import { METAL, PLAIN, SHAKE, STONE, WOOD } from '../../world/textures'
import { chamfered, Mesher } from './Mesher'

// The cabin's shape. The walls sit exactly on the footprint in layout.js, and the colliders in
// AboutHouse.jsx use the same W, D and H, so looks can change here without touching movement.
export const W = HOUSE.halfW * 2, D = HOUSE.halfD * 2, H = 3.6, T = 0.25
export const DOOR_W = 1.6, DOOR_H = 2.5
export const HINGE = { x: W / 2 - 0.06, z: -DOOR_W / 2 + 0.06 }

const PLANK = '#b98763', PLANK_DARK = '#9f7050', TRIM = '#6a4532', CREAM = '#f0dcbc'
const STONES = ['#8f887e', '#9c958a', '#7b746b', '#a69d90']
const SHINGLES = ['#b9503c', '#c65d45', '#a74435', '#cf6b4d']
const BRICKS = ['#a5563f', '#b5654a', '#934a38', '#a96a55']
const TEAL = '#2b9488'
const IRON = '#2a2438', BRASS = '#c98f3d', BRASS_PALE = '#ffc27a'

// Which texture each colour wears, and how much it's painted. Anything else stays plain.
const SURFACES = new Map([
  ...[PLANK, PLANK_DARK, TRIM].map((c) => [c, [WOOD, 0]]),
  ...[TEAL, CREAM, '#23786f', '#2fb7a8', '#259a8d', '#34c2b2'].map((c) => [c, [WOOD, 1]]),
  ...[...SHINGLES, '#7a5238', '#6a4630', '#dfb986'].map((c) => [c, [SHAKE, 0]]),
  ...[...STONES, ...BRICKS, '#6c665e', '#cdbfb2', '#8f4b39'].map((c) => [c, [STONE, 0]]),
  ...[IRON, BRASS, BRASS_PALE].map((c) => [c, [METAL, 0]]),
])
export const BRICKWORK = BRICKS
export const surfaceOf = (hex) => SURFACES.get(hex) ?? [PLAIN, 0]

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const pick = (m, list) => list[Math.floor(m.rand() * list.length)]

// Each wall as a flat drawing: x runs along it, y is up, z points out of the house.
const onWall = (x, z, turn) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z)
const SOUTH = { frame: onWall(0, D / 2, 0), half: W / 2 }
const NORTH = { frame: onWall(0, -D / 2, Math.PI), half: W / 2 }
const WEST = { frame: onWall(-W / 2, 0, -Math.PI / 2), half: D / 2 }
const EAST = { frame: onWall(W / 2, 0, Math.PI / 2), half: D / 2 } // the front: x here is -z in the house

// No two windows quite match. `open` is how far each shutter hangs from the wall.
export const WINDOWS = [
  { wall: SOUTH, x: -1.8, y: 1.98, w: 1.16, h: 1.16, open: [0.1, 0.05], view: 'lamp' },
  { wall: SOUTH, x: 1.8, y: 1.94, w: 1.06, h: 1.22, open: [0.04, 0.3], view: 'chair' },
  { wall: NORTH, x: -1.8, y: 1.94, w: 1.06, h: 1.18, open: [0.2, 0.05], view: 'shelf' },
  { wall: NORTH, x: 1.8, y: 1.98, w: 1.16, h: 1.16, open: [0.05, 0.12], view: 'plant' },
  { wall: EAST, x: 2.16, y: 1.95, w: 0.98, h: 1.16, open: [0.06, 0.05], view: 'plant', front: true },
  { wall: EAST, x: -2.16, y: 1.95, w: 0.98, h: 1.16, open: [0.05, 0.16], view: 'lamp', front: true },
]
const SHUTTER = 0.36

const DOORWAY = { x: 0, y: DOOR_H / 2, w: DOOR_W, h: DOOR_H }
const holesIn = (wall) => [...WINDOWS.filter((w) => w.wall === wall), ...(wall === EAST ? [DOORWAY] : [])]

// ---- Roofs ---------------------------------------------------------------------------------

// Both roofs have their ridge along x. `at(x, d, n, side)` is the point d metres down the slope and
// n metres above the roof boards. The ridge sags a touch in the middle, as old ones do.
export function roofShape({ x0, x1, half, ridge, eave, sag }) {
  const pitch = Math.atan2(ridge - eave, half)
  const sin = Math.sin(pitch), cos = Math.cos(pitch), length = half / cos, middle = (x0 + x1) / 2
  const dip = (x) => sag * (1 - ((x - middle) / ((x1 - x0) / 2)) ** 2)
  return {
    x0, x1, half, ridge, eave, length, sin, cos, pitch,
    at: (x, d, n, side) => V(x, ridge - d * sin + n * cos - dip(x), side * (d * cos + n * sin)),
  }
}
export const ROOF = roofShape({ x0: -W / 2 - 0.62, x1: W / 2 + 0.72, half: D / 2 + 0.72, ridge: 6.3, eave: 3.04, sag: 0.09 })
export const PORCH_ROOF = roofShape({ x0: W / 2 - 0.05, x1: W / 2 + 2.12, half: 2.02, ridge: 3.62, eave: 2.72, sag: 0.02 })

export const CHIMNEY = { x: -1.6, z: 1.5, size: 0.86, top: 7.25 }

export function roof(m, shape, { row, thick, rafters, tones = SHINGLES }) {
  const { x0, x1, length, at } = shape
  const cells = Math.max(2, Math.round((x1 - x0) / 1.2))
  for (const side of [-1, 1]) {
    // Boards underneath, seen from below at the eaves.
    for (let i = 0; i < cells; i++) {
      const xa = x0 + ((x1 - x0) * i) / cells, xb = x0 + ((x1 - x0) * (i + 1)) / cells
      m.beam([[0, 0], [length, 0], [length, thick], [0, thick]], (d, n, end) => at(end ? xb : xa, d, n, side), TRIM, 0.05)
    }
    // Shingles, overlapping from the eave up. Widths, lengths and colours all wander.
    const rows = Math.ceil(length / row)
    for (let r = 0; r < rows; r++) {
      const low = length + 0.07 - r * row
      for (let x = x0 - 0.04 - m.rand() * 0.3; x < x1 + 0.04;) {
        const wide = 0.36 + m.rand() * 0.26
        const xa = Math.max(x0 - 0.05, x), xb = Math.min(x1 + 0.05, x + wide - 0.014)
        x += wide
        if (xb - xa < 0.08) continue
        const end = low + (m.rand() - 0.5) * 0.07, start = Math.max(0.02, end - row * 1.35), lift = thick + 0.015 + m.rand() * 0.014
        // Split by hand and nailed by eye: each one hangs a little crooked and curls at a corner.
        const crooked = (m.pick() - 0.5) * 0.05, curl = m.pick() ** 3 * 0.045 * (m.pick() < 0.5 ? -1 : 1)
        const low1 = (d, e) => (d > end - 0.05 ? d + crooked * (e ? 1 : -1) : d), up1 = (d, n, e) => n + (d > end - 0.05 ? Math.max(0, curl * (e ? 1 : -1)) : 0)
        m.beam(
          [[start, lift], [start, lift + 0.02], [end - 0.035, lift + 0.085], [end, lift + 0.06], [end, lift + 0.025]],
          (d, n, e) => at(e ? xb : xa, low1(d, e), up1(d, n, e), side), pick(m, tones), 0.16, true,
        )
      }
    }
    m.rim = 1
    // Fascia along the eave, in lengths that follow the sag.
    for (let i = 0; i < cells; i++) {
      const xa = x0 - 0.03 + ((x1 - x0 + 0.06) * i) / cells, xb = x0 - 0.03 + ((x1 - x0 + 0.06) * (i + 1)) / cells
      m.beam(chamfered(-0.13, thick + 0.01, 0, 0.055, 0.014), (n, o, e) => {
        const p = at(e ? xb - 0.004 : xa, length, 0, side)
        return V(p.x, p.y + n, p.z + side * o)
      }, TRIM, 0.07)
    }
    m.rim = 0
    // Rafter tails poking out below.
    for (let x = x0 + 0.35; rafters && x < x1 - 0.2; x += rafters) {
      m.beam(chamfered(-0.045, 0.045, -0.13, 0, 0.012), (u, n, e) => at(x + u, e ? length - 0.05 : length - 0.85, n, side), PLANK_DARK)
    }
    m.rim = 1
    // Barge boards down each gable end, deliberately a little different in depth.
    for (const [x, dir] of [[x0, -1], [x1, 1]]) {
      m.beam(chamfered(-0.2 - (dir + side) * 0.012, thick + 0.03, 0, 0.07, 0.016), (n, o, e) => at(x + dir * o, e ? length + 0.05 : 0, n, side), TRIM, 0.05)
    }
    m.rim = 0
  }
  // Ridge caps, one board folded over each side.
  m.rim = 1
  for (let x = x0 - 0.06; x < x1 + 0.02; x += 0.46) {
    const xb = Math.min(x + 0.49, x1 + 0.07), up = thick + 0.05 + m.rand() * 0.02
    for (const side of [-1, 1]) m.beam([[-0.03, up], [0.2, up - 0.01], [0.23, up + 0.03], [0.19, up + 0.05], [-0.03, up + 0.055]], (d, n, e) => at(e ? xb : x, d, n, side), pick(m, tones), 0.1)
  }
  m.rim = 0
}

// ---- Walls ---------------------------------------------------------------------------------

// Splits a wall strip into the rectangles left around its openings.
export function around(holes, x0, x1, y0, y1, emit) {
  const cuts = [x0, x1]
  for (const h of holes) if (h.y + h.h / 2 > y0 && h.y - h.h / 2 < y1) cuts.push(h.x - h.w / 2, h.x + h.w / 2)
  const xs = [...new Set(cuts)].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b)
  for (let i = 0; i < xs.length - 1; i++) {
    const mid = (xs[i] + xs[i + 1]) / 2
    const hole = holes.find((h) => Math.abs(mid - h.x) < h.w / 2 && h.y + h.h / 2 > y0 && h.y - h.h / 2 < y1)
    if (!hole) emit(xs[i], xs[i + 1], y0, y1)
    else {
      if (hole.y - hole.h / 2 - y0 > 0.03) emit(xs[i], xs[i + 1], y0, hole.y - hole.h / 2)
      if (y1 - hole.y - hole.h / 2 > 0.03) emit(xs[i], xs[i + 1], hole.y + hole.h / 2, y1)
    }
  }
}

const BASE = 0.52
function timberWall(m, { frame, half }, holes) {
  m.at(frame, () => {
    // A dark core gives the wall its real thickness behind the boards.
    around(holes, -half, half, 0, H, (xa, xb, ya, yb) => m.box([xb - xa, yb - ya, T - 0.02], [(xa + xb) / 2, (ya + yb) / 2, -T / 2], TRIM, { bevel: 0.001, shade: 0 }))
    // Lapped boards, each leaning out slightly at the bottom, with joints that never line up.
    for (let y = BASE - 0.02; y < H - 0.02;) {
      const tall = Math.min(0.25 + m.rand() * 0.08, H - y)
      const joint = (m.rand() - 0.5) * half * 1.3
      for (const [a, b] of [[-half + 0.05, joint], [joint, half - 0.05]]) {
        const hex = m.rand() < 0.3 ? PLANK_DARK : PLANK, proud = 0.045 + m.rand() * 0.014
        around(holes, a, b, y, y + tall, (xa, xb, ya, yb) => {
          if (xb - xa < 0.03) return
          m.beam([[ya + 0.004, 0], [ya + 0.004, proud + 0.012], [ya + 0.024, proud + 0.026], [yb - 0.02, proud], [yb - 0.004, proud - 0.016], [yb - 0.004, 0]],
            (v, o, e) => V(e ? xb - 0.006 : xa + 0.006, v, o), hex, 0.11)
        })
      }
      y += tall
    }
    // Rubble base in two rough courses, running down into the ground.
    for (const [y, tall] of [[0.02, 0.42], [0.36, 0.26]]) {
      for (let x = -half - 0.1 + m.rand() * 0.1; x < half + 0.06;) {
        const wide = Math.min(0.34 + m.rand() * 0.38, half + 0.12 - x)
        const clear = !holes.some((h) => h === DOORWAY && x + wide > -h.w / 2 - 0.08 && x < h.w / 2 + 0.08)
        if (wide > 0.12 && clear) m.box([wide - 0.02, tall + m.rand() * 0.07, 0.24 + m.rand() * 0.07], [x + wide / 2, y + (m.rand() - 0.5) * 0.03, 0.02], pick(m, STONES), { bevel: 0.055, wobble: 0.035, shade: 0.1 })
        x += wide
      }
    }
  })
}

function gable(m, { frame, half }) {
  m.at(frame, () => {
    const slope = (ROOF.ridge - ROOF.eave) / ROOF.half
    const reach = (y) => Math.max(0.02, Math.min(half, (ROOF.ridge - y) / slope))
    m.beam([[-half, H], [half, H], [0, ROOF.ridge - 0.06]], (x, y, e) => V(x, y, e ? 0 : -0.1), TRIM, 0)
    for (let y = H; y < ROOF.ridge - 0.14;) {
      const tall = 0.25 + m.rand() * 0.07, top = Math.min(y + tall, ROOF.ridge - 0.1), joint = (m.rand() - 0.5) * reach(y) * 0.9
      const proud = 0.05 + m.rand() * 0.012
      const section = [[y + 0.004, 0], [y + 0.004, proud + 0.012], [y + 0.024, proud + 0.026], [top - 0.02, proud], [top - 0.004, 0]]
      for (const s of [-1, 1]) m.beam(section, (v, o, e) => V(e ? s * reach(v) : joint * (Math.abs(joint) < reach(top) ? 1 : 0) + s * 0.003, v, o), m.rand() < 0.3 ? PLANK_DARK : PLANK, 0.11)
      y += tall
    }
    // Tie beam and king post.
    m.box([half * 2 + 0.24, 0.2, 0.13], [0, H + 0.02, 0.09], TRIM, { bevel: 0.03 })
    m.box([0.17, ROOF.ridge - H - 0.3, 0.1], [0.03, (H + ROOF.ridge) / 2 - 0.1, 0.085], TRIM, { bevel: 0.025 })
  })
}

const post = (m, x, z) => m.box([0.34, H - BASE + 0.12, 0.34], [x, (H + BASE) / 2 + 0.02, z], TRIM, { bevel: 0.045, wobble: 0.012 })
const quoin = (m, x, z) => {
  for (const [y, s] of [[0.1, 0.46], [0.44, 0.4]]) m.box([s + m.rand() * 0.03, 0.4, s + m.rand() * 0.03], [x, y, z], pick(m, STONES), { bevel: 0.07, wobble: 0.04, shade: 0.1 })
}

// ---- Windows -------------------------------------------------------------------------------

const atWindow = (win, build) => (m) => m.at(win.wall.frame, () => m.at(new THREE.Matrix4().makeTranslation(win.x, win.y, 0), () => build(m)))

export function windowWood(m, win) {
  const { w, h, open } = win
  atWindow(win, () => {
    // Reveal: the depth of the wall around the glass.
    for (const s of [-1, 1]) {
      m.box([0.05, h, 0.25], [s * (w / 2 - 0.022), 0, -0.09], PLANK_DARK, { bevel: 0.008 })
      m.box([w, 0.05, 0.25], [0, s * (h / 2 - 0.022), -0.09], PLANK_DARK, { bevel: 0.008 })
      // Sash and glazing bars, well back from the wall face.
      m.box([0.075, h - 0.06, 0.05], [s * (w / 2 - 0.08), 0, -0.1], CREAM, { bevel: 0.014, shade: 0.03 })
      m.box([w - 0.1, 0.075, 0.05], [0, s * (h / 2 - 0.08), -0.1], CREAM, { bevel: 0.014, shade: 0.03 })
      // Casing on the boards.
      m.box([0.12, h + 0.06, 0.06], [s * (w / 2 + 0.05), 0, 0.075], TRIM, { bevel: 0.018 })
    }
    m.box([0.042, h - 0.12, 0.042], [0, 0, -0.1], CREAM, { bevel: 0.01, shade: 0.03 })
    m.box([w - 0.12, 0.042, 0.042], [0, h * 0.09, -0.1], CREAM, { bevel: 0.01, shade: 0.03 })
    m.box([w + 0.36, 0.15, 0.085], [0, h / 2 + 0.09, 0.085], TRIM, { bevel: 0.026 })
    m.box([w + 0.34, 0.085, 0.25], [0, -h / 2 - 0.045, 0.1], TRIM, { bevel: 0.024 })
    // Shutters: three boards and two battens, hung a little open.
    if (open) for (const [i, s] of [[0, -1], [1, 1]]) {
      const hinge = new THREE.Matrix4().makeRotationY(-s * open[i]).setPosition(s * (w / 2 + 0.115), 0, 0.105)
      m.at(hinge, () => {
        for (let k = 0; k < 3; k++) m.box([SHUTTER / 3 - 0.008, h + 0.04 - m.rand() * 0.03, 0.045], [s * (SHUTTER / 6 + (k * SHUTTER) / 3), 0, 0], TEAL, { bevel: 0.012, shade: 0.09 })
        for (const y of [-0.33, 0.31]) m.box([SHUTTER - 0.03, 0.09, 0.035], [(s * SHUTTER) / 2, y * h, 0.034], '#23786f', { bevel: 0.01, shade: 0.05 })
      })
    }
  })(m)
}

// What shows through the glass: a warm wall, plain dark furniture and drawn-back curtains.
const DIM = '#7a3f1c', DIMMER = '#5a2c14'
const VIEWS = {
  lamp: (m, w, h) => {
    m.box([0.46, 0.05, 0.02], [-0.12, -h / 2 + 0.3, 0], DIMMER, { bevel: 0.01 })
    m.box([0.04, 0.3, 0.02], [-0.28, -h / 2 + 0.14, 0], DIMMER)
    m.box([0.04, 0.3, 0.02], [0.06, -h / 2 + 0.14, 0], DIMMER)
    m.box([0.03, 0.2, 0.02], [-0.12, -h / 2 + 0.42, 0], DIMMER)
    m.beam([[-0.27, -h / 2 + 0.5], [0.03, -h / 2 + 0.5], [-0.04, -h / 2 + 0.72], [-0.2, -h / 2 + 0.72]], (x, y, e) => V(x, y, e * 0.02), '#fff0b8', 0)
  },
  chair: (m, w, h) => {
    m.box([0.34, 0.5, 0.02], [0.06, -h / 2 + 0.34, 0], DIM, { bevel: 0.05 })
    m.box([0.1, 0.32, 0.03], [-0.14, -h / 2 + 0.18, 0], DIMMER, { bevel: 0.03 })
    m.box([0.1, 0.32, 0.03], [0.26, -h / 2 + 0.18, 0], DIMMER, { bevel: 0.03 })
    m.box([0.22, 0.17, 0.015], [0.06, 0.26, -0.01], DIM, { bevel: 0.01 }) // a picture above it
  },
  shelf: (m, w, h) => {
    for (const y of [0.04, 0.4]) {
      m.box([0.66, 0.035, 0.02], [0, -h / 2 + 0.2 + y, 0], DIMMER)
      for (let x = -0.28; x < 0.28; x += 0.075) if (m.rand() > 0.2) m.box([0.055, 0.17 + m.rand() * 0.1, 0.02], [x, -h / 2 + 0.31 + y, 0], m.rand() > 0.5 ? DIM : '#94502a', { bevel: 0.004 })
    }
  },
  plant: (m, w, h) => {
    m.beam([[-0.08, -h / 2 + 0.05], [0.08, -h / 2 + 0.05], [0.12, -h / 2 + 0.26], [-0.12, -h / 2 + 0.26]], (x, y, e) => V(x + 0.1, y, e * 0.02), DIM, 0)
    for (const [x, y, r] of [[0.1, 0.42, 0.16], [-0.03, 0.36, 0.11], [0.23, 0.37, 0.12]]) m.add(new THREE.IcosahedronGeometry(r, 0), DIMMER, { at: [x, -h / 2 + y, 0], scale: [1, 1.1, 0.08] })
  },
}
export function windowRoom(m, win) {
  const { w, h, view, open } = win
  atWindow(win, () => {
    const back = -0.215, top = new THREE.Color('#ffb45c'), low = new THREE.Color('#ff9440'), hot = new THREE.Color('#ffd28a')
    // Light falls off from a bright spot, so the room doesn't read as a flat card.
    const cols = 6, rows = 6, spot = view === 'lamp' ? [-0.12, 0.05] : [0.1, 0.35]
    const shade = (x, y) => low.clone().lerp(top, y / h + 0.5).lerp(hot, Math.max(0, 1 - Math.hypot(x - spot[0], y - spot[1]) / 0.55))
    const quad = (x0, y0, x1, y1) => {
      const c = shade((x0 + x1) / 2, (y0 + y1) / 2)
      m.tri(V(x0, y0, back), V(x1, y0, back), V(x1, y1, back), c)
      m.tri(V(x0, y0, back), V(x1, y1, back), V(x0, y1, back), c)
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) quad(-w / 2 + (w * i) / cols, -h / 2 + (h * j) / rows, -w / 2 + (w * (i + 1)) / cols, -h / 2 + (h * (j + 1)) / rows)
    m.at(new THREE.Matrix4().makeTranslation(0, 0, back + 0.02), () => VIEWS[view]?.(m, w, h))
    if (!open) return // only homes have curtains
    // Curtains in soft folds, tied back, with a short valance.
    for (const s of [-1, 1]) {
      const folds = 5
      for (let k = 0; k < folds; k++) for (let j = 0; j < 5; j++) {
        const width = (y) => 0.17 + 0.13 * Math.abs(y / h + 0.12) ** 0.8 * (y > -h * 0.12 ? 1.7 : 1)
        const edge = (i, y) => V(s * (w / 2 - 0.03 - (i / folds) * width(y)), y, -0.15 + (i % 2 ? 0.022 : 0))
        const y0 = -h / 2 + (h * j) / 5, y1 = -h / 2 + (h * (j + 1)) / 5
        const c = new THREE.Color(k % 2 ? '#d9553a' : '#ee6e4c').multiplyScalar(0.85 + 0.2 * (j / 5))
        const p = [edge(k, y0), edge(k + 1, y0), edge(k + 1, y1), edge(k, y1)]
        m.face(p, V(p[0].x, p[0].y, -1), c)
      }
    }
    for (let k = 0; k < 9; k++) {
      const x = -w / 2 + (w * k) / 9, drop = h / 2 - 0.17 - (k % 2 ? 0.02 : 0)
      m.face([V(x, drop, -0.128), V(x + w / 9, drop, -0.128), V(x + w / 9, h / 2, -0.128), V(x, h / 2, -0.128)], V(0, 0, -1), new THREE.Color(k % 2 ? '#c94a32' : '#df6243'))
    }
  })(m)
}
export function windowGlass(m, win) {
  atWindow(win, () => {
    const w = win.w / 2 - 0.04, h = win.h / 2 - 0.04, z = -0.085
    m.uvAt = (p) => [p.x / w, p.y / h] // from the middle of the window, so frost can gather in the corners
    m.begin('', V(0, 0, z), V(1, 0, 0), 1)
    m.face([V(-w, -h, z), V(w, -h, z), V(w, h, z), V(-w, h, z)], V(0, 0, -1), new THREE.Color('#ffffff'))
  })(m)
}

// ---- Chimney, door, porch ------------------------------------------------------------------

function chimney(m) { brickStack(m, CHIMNEY) }
// A square stack laid brick by brick, from height `from` up to a stone cap at `top`, with two pots on it.
export function brickStack(m, { x, z, size, top, from = 4 }) {
  m.box([size - 0.07, top - from, size - 0.07], [x, (top + from) / 2, z], '#cdbfb2', { bevel: 0.01 }) // mortar
  const tall = 0.165
  for (let course = 0, y = from + 0.2; y < top - 0.1; y += tall, course++) {
    for (let face = 0; face < 4; face++) {
      m.at(new THREE.Matrix4().makeRotationY((face * Math.PI) / 2).setPosition(x, 0, z), () => {
        const cuts = course % 2 === face % 2 ? [0, 0.36, 0.72, 1] : [0, 0.28, 0.64, 1]
        for (let i = 0; i < 3; i++) {
          const a = (cuts[i] - 0.5) * size, b = (cuts[i + 1] - 0.5) * size
          m.box([b - a - 0.018, tall - 0.018, 0.09], [(a + b) / 2, y + tall / 2, size / 2 - 0.03 + m.rand() * 0.014], pick(m, BRICKS), { bevel: 0.018, shade: 0.12 })
        }
      })
    }
  }
  m.box([size + 0.22, 0.13, size + 0.2], [x, top, z], '#8f887e', { bevel: 0.035, wobble: 0.015 })
  m.add(new THREE.CylinderGeometry(0.13, 0.17, 0.42, 8), '#a5563f', { at: [x - 0.16, top + 0.25, z + 0.05] })
  m.add(new THREE.CylinderGeometry(0.11, 0.14, 0.3, 8), '#8f4b39', { at: [x + 0.2, top + 0.2, z - 0.08] })
}

function doorway(m) {
  const x = W / 2
  for (const s of [-1, 1]) {
    m.box([0.3, DOOR_H - PORCH.height, 0.07], [x - 0.09, (DOOR_H + PORCH.height) / 2, s * (DOOR_W / 2 - 0.03)], PLANK_DARK, { bevel: 0.012 })
    m.box([0.1, DOOR_H - PORCH.height + 0.05, 0.17], [x + 0.07, (DOOR_H + PORCH.height) / 2, s * (DOOR_W / 2 + 0.07)], TRIM, { bevel: 0.028 })
  }
  m.box([0.3, 0.07, DOOR_W], [x - 0.09, DOOR_H - 0.03, 0], PLANK_DARK, { bevel: 0.012 })
  m.box([0.13, 0.19, DOOR_W + 0.44], [x + 0.08, DOOR_H + 0.07, 0.02], TRIM, { bevel: 0.035 })
  m.box([0.36, PORCH.height + 0.02, DOOR_W], [x - 0.09, PORCH.height / 2, 0], '#7b746b', { bevel: 0.02 }) // threshold
}

function porch(m) {
  const x = W / 2, { height, half, reach } = PORCH
  // Deck: loose boards over a stone footing.
  m.box([reach - 0.16, height - 0.02, half * 2 - 0.2], [x + reach / 2 - 0.04, height / 2 - 0.05, 0], '#6c665e', { bevel: 0.03 })
  const boards = 8
  for (let i = 0; i < boards; i++) m.box([reach / boards - 0.014, 0.075, half * 2 + (m.rand() - 0.5) * 0.09], [x + (reach * (i + 0.5)) / boards, height - 0.038, (m.rand() - 0.5) * 0.03], i % 3 === 1 ? PLANK_DARK : PLANK, { bevel: 0.018, shade: 0.1 })
  // Two stone steps set into the ground, each made of a few slabs.
  PORCH.steps.forEach(({ from, to, top, half: wide }, i) => {
    const cuts = i ? [-1, -0.28, 0.42, 1] : [-1, -0.45, 0.25, 1]
    for (let k = 0; k < 3; k++) {
      const a = cuts[k] * wide, b = cuts[k + 1] * wide
      m.box([to - from + 0.1, top + 0.25, b - a - 0.02], [x + (from + to) / 2 - 0.03, (top - 0.25) / 2 + (m.rand() - 0.5) * 0.012, (a + b) / 2], pick(m, STONES), { bevel: 0.045, wobble: 0.02, shade: 0.09 })
    }
  })
  // Posts on stone feet, braces and beams.
  const front = x + reach - 0.2
  for (const s of [-1, 1]) {
    const z = s * (half - 0.18)
    m.box([0.34, 0.2, 0.34], [front, height + 0.07, z], pick(m, STONES), { bevel: 0.05, wobble: 0.02 })
    m.box([0.19, 2.62 - height, 0.19], [front, (2.7 + height) / 2, z], TRIM, { bevel: 0.035, wobble: 0.012 })
    m.box([0.1, 0.6, 0.1], [front, 2.36, z - s * 0.23], TRIM, { bevel: 0.02, turn: [s * 0.78, 0, 0] })
    m.box([0.1, 0.62, 0.1], [front - 0.24, 2.36, z], TRIM, { bevel: 0.02, turn: [0, 0, 0.78] })
    m.box([reach + 0.1, 0.17, 0.17], [x + reach / 2 + 0.05, 2.72, z], TRIM, { bevel: 0.03 })
  }
  m.box([0.17, 0.18, half * 2 + 0.16], [front, 2.76, 0.03], TRIM, { bevel: 0.032 })
  // Boarded gable over the entrance.
  const slope = (PORCH_ROOF.ridge - PORCH_ROOF.eave) / PORCH_ROOF.half
  for (let i = -5; i <= 5; i++) {
    const z = i * 0.31, tall = PORCH_ROOF.ridge - 2.84 - (Math.abs(z) + 0.15) * slope
    if (tall > 0.06) m.box([0.05, tall, 0.295], [front, 2.84 + tall / 2, z], i % 3 ? PLANK : PLANK_DARK, { bevel: 0.014, shade: 0.12 })
  }
  // A small stack of firewood keeps the porch from being symmetrical.
  const log = new THREE.CylinderGeometry(0.085, 0.085, 0.46, 7)
  for (const [row, n] of [[0, 4], [1, 3], [2, 2]]) for (let k = 0; k < n; k++) {
    const at = [x + 0.36 + m.rand() * 0.05, height + 0.09 + row * 0.15, -half + 0.18 + k * 0.175 + row * 0.088]
    m.add(log, m.rand() > 0.5 ? '#7a5238' : '#6a4630', { at, turn: [0, 0, Math.PI / 2], shade: 0.1 })
    m.add(new THREE.CylinderGeometry(0.066, 0.066, 0.012, 7), '#dfb986', { at: [at[0] + 0.234, at[1], at[2]], turn: [0, 0, Math.PI / 2] })
  }
}

// Hangs on a chain from the porch roof, beside the door. Built around its hook so it can swing.
export const LANTERN = { hook: V(W / 2 + 0.98, 3.2, 0.7), drop: 0.92 }
export function lantern(m, drop = LANTERN.drop) {
  for (let k = 0; k * 0.085 < drop - 0.42; k++) m.box(k % 2 ? [0.012, 0.09, 0.034] : [0.034, 0.09, 0.012], [0, -0.04 - k * 0.085, 0], IRON, { bevel: 0.004 })
  lanternBody(m, -drop)
}
// Every lantern on the island is this one, scaled: six panes, a vented roof and a brass burner. `y` is
// its middle. The flame and glass come from lamps/flame.js.
export function lanternBody(m, y) {
  const iron = IRON, ring = (r0, r1, h, at) => m.add(new THREE.CylinderGeometry(r0, r1, h, 6), iron, { at: [0, y + at, 0] })
  ring(0.15, 0.162, 0.03, -0.168)
  ring(0.13, 0.1, 0.022, -0.193)
  ring(0.08, 0.03, 0.02, -0.213)
  m.add(new THREE.IcosahedronGeometry(0.021, 0), BRASS, { at: [0, y - 0.235, 0] })
  ring(0.142, 0.142, 0.022, 0.183)
  const roof = [[0.13, 0.186], [0.182, 0.184], [0.186, 0.202], [0.13, 0.252], [0.074, 0.284], [0.054, 0.3], [0.052, 0.334], [0.08, 0.338], [0.078, 0.354], [0.03, 0.378], [0, 0.388]]
  m.add(new THREE.LatheGeometry(roof.map(([r, h]) => new THREE.Vector2(r, h)), 6), iron, { at: [0, y, 0] })
  m.add(new THREE.TorusGeometry(0.036, 0.0075, 5, 10), iron, { at: [0, y + 0.42, 0] })
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6, side = a + Math.PI / 6
    m.box([0.02, 0.345, 0.02], [Math.cos(a) * 0.115, y + 0.009, Math.sin(a) * 0.115], iron, { bevel: 0.004, turn: [0, -a, 0] })
    m.box([0.009, 0.011, 0.112], [Math.cos(side) * 0.105, y + 0.085, Math.sin(side) * 0.105], iron, { bevel: 0.003, turn: [0, -side, 0] })
  }
  m.add(new THREE.CylinderGeometry(0.04, 0.058, 0.036, 10), BRASS, { at: [0, y - 0.135, 0] })
  m.add(new THREE.CylinderGeometry(0.014, 0.026, 0.022, 8), BRASS, { at: [0, y - 0.108, 0] })
}

// Built around the hinge: the leaf runs along +z and faces +x. Its bottom clears the deck.
function door(m) {
  const wide = DOOR_W - 0.12, low = PORCH.height + 0.03, high = DOOR_H - 0.075, tall = high - low, mid = (low + high) / 2, teal = '#2fb7a8', deep = '#259a8d'
  m.box([0.045, tall - 0.04, wide - 0.04], [0, mid, wide / 2], deep, { bevel: 0.008, shade: 0 })
  for (const z of [0.09, wide - 0.09]) m.box([0.085, tall, 0.18], [0, mid, z], teal, { bevel: 0.018, shade: 0.05 })
  for (const [y, h] of [[low + 0.11, 0.22], [low + 0.86, 0.16], [high - 0.62, 0.13], [high - 0.08, 0.16]]) m.box([0.085, h, wide - 0.34], [0, y, wide / 2], teal, { bevel: 0.018, shade: 0.05 })
  m.box([0.085, 0.62, 0.13], [0, low + 0.5, wide / 2], teal, { bevel: 0.018, shade: 0.05 })
  for (const s of [-1, 1]) m.box([0.07, 0.46, 0.39], [0, low + 0.5, wide / 2 + s * 0.27], '#34c2b2', { bevel: 0.03, shade: 0.03 })
  m.box([0.1, 0.4, 0.045], [0, high - 0.35, wide / 2], CREAM, { bevel: 0.01 })
  for (const s of [-1, 1]) {
    const y = low + 0.98
    m.box([0.02, 0.24, 0.085], [s * 0.05, y, wide - 0.09], BRASS, { bevel: 0.008 })
    m.add(new THREE.IcosahedronGeometry(0.055, 1), BRASS_PALE, { at: [s * 0.1, y + 0.01, wide - 0.09] })
    m.box([0.05, 0.022, 0.022], [s * 0.07, y + 0.01, wide - 0.09], BRASS)
  }
}
const doorLight = (m) => {
  const wide = DOOR_W - 0.12, high = DOOR_H - 0.075
  for (const s of [-1, 1]) {
    const x = s * 0.027
    m.face([V(x, high - 0.56, 0.17), V(x, high - 0.56, wide - 0.17), V(x, high - 0.15, wide - 0.17), V(x, high - 0.15, 0.17)], V(0, high - 0.3, wide / 2), new THREE.Color('#ffb860'))
  }
}
function wreath(m) {
  const wide = DOOR_W - 0.12, y = PORCH.height + 1.21, z = wide / 2 - 0.01
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2, r = 0.225 + (m.rand() - 0.5) * 0.03
    m.add(new THREE.IcosahedronGeometry(0.085 + m.rand() * 0.02, 0), i % 3 ? '#2f7a4a' : '#3f9a5a', { at: [0.085, y + Math.sin(a) * r, z + Math.cos(a) * r], turn: [a, a * 2, 0], scale: [0.7, 1, 1], shade: 0.15 })
  }
  for (const a of [0.5, 1.9, 2.7, 3.6, 5.5]) m.add(new THREE.IcosahedronGeometry(0.032, 0), '#ff5a48', { at: [0.155, y + Math.sin(a) * 0.23, z + Math.cos(a) * 0.23] })
  for (const s of [-1, 1]) {
    m.beam([[0, 0], [0.13, 0.07], [0.13, -0.06]], (u, v, e) => V(0.14 + e * 0.035, y - 0.23 + v, z + s * u), '#ff7a59', 0.04)
    m.beam([[0.01, 0], [0.05, 0], [0.11, -0.2], [0.06, -0.19]], (u, v, e) => V(0.13 + e * 0.02, y - 0.25 + v, z + s * u), '#e8623f', 0.04)
  }
  m.box([0.05, 0.06, 0.06], [0.165, y - 0.23, z], '#ff9a78', { bevel: 0.015 })
}

// Everything on the front of the house is separate, because it hides while the visitor is indoors.
export function buildCabin() {
  const shell = new Mesher(11), front = new Mesher(23), leaf = new Mesher(31), leaves = new Mesher(37), lamp = new Mesher(61)
  const room = new Mesher(41), roomFront = new Mesher(43), leafLight = new Mesher(47), glass = new Mesher(53), glassFront = new Mesher(59)

  for (const m of [shell, front, leaf, lamp]) m.surfaceOf = surfaceOf

  timberWall(shell, SOUTH, holesIn(SOUTH))
  timberWall(shell, NORTH, holesIn(NORTH))
  timberWall(shell, WEST, [])
  timberWall(front, EAST, holesIn(EAST))
  gable(shell, WEST)
  gable(shell, EAST)
  const px = W / 2 - 0.08, pz = D / 2 - 0.08
  for (const s of [-1, 1]) {
    post(shell, -px, s * pz); quoin(shell, -W / 2, (s * D) / 2)
    post(front, px, s * pz); quoin(front, W / 2, (s * D) / 2)
  }
  roof(shell, ROOF, { row: 0.42, thick: 0.13, rafters: 0.92 })
  chimney(shell)
  doorway(front)
  porch(front)
  roof(front, PORCH_ROOF, { row: 0.36, thick: 0.09 })
  lantern(lamp)
  for (const win of WINDOWS) {
    windowWood(win.front ? front : shell, win)
    windowRoom(win.front ? roomFront : room, win)
    windowGlass(win.front ? glassFront : glass, win)
  }
  door(leaf)
  doorLight(leafLight)
  wreath(leaves)
  return Object.fromEntries(Object.entries({ shell, front, leaf, leaves, lamp, room, roomFront, leafLight, glass, glassFront }).map(([k, m]) => [k, m.geometry()]))
}
