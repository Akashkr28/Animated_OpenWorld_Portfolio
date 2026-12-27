import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { Cloth } from '../camp/camp'
import { chamfered } from '../cabin/Mesher'
import { bumps, drape, Snow } from '../cabin/snow'
import { IRON, mesher, rod, rope, V } from '../shapes'
import { BOARDS, OAK, OAK_DARK, SURFACES } from './millShape'

// Four matching sails on one hub, measured from its middle, with the axle along z and one sail up.
// Each is a long stock, a lattice of laths on its trailing side, and canvas tied behind the laths.
const LONG = 5.35, FROM = 1.12, TO = 5.18, OUT = 1.22, LEAD = 0.27, GAP = 0.45
const CANVAS = '#d8c7a3', HEM = '#a98f66', PATCH = '#b9976a', RUST = '#a8694a'
const quarter = (k) => new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2)
// The sail twists as it goes out, as real ones do, to catch the wind evenly. x runs across it.
const twist = (y) => 0.2 - 0.17 * ((y - FROM) / (TO - FROM))
const on = (x, y, z) => { const a = twist(y); return V(x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a) + 0.02) }

export function buildSails() {
  const m = mesher(401, SURFACES), cloth = new Cloth(), s = new Snow(), rand = mulberry32(401), wander = bumps(402)
  const pick = (list) => list[Math.floor(rand() * list.length)]

  // The hub: an iron-bound block with both stocks passing right through it, wedged tight.
  m.box([0.56, 0.56, 0.5], [0, 0, -0.02], OAK_DARK, { bevel: 0.07 })
  for (const z of [-0.23, 0.2]) for (let k = 0; k < 4; k++) m.at(quarter(k), () => m.box([0.5, 0.03, 0.08], [0, 0.285, z], IRON, { bevel: 0.008 }))
  rod(m, V(0, 0, 0.2), V(0, 0, 0.33), 0.17, 0.15, IRON, { sides: 14 })
  rod(m, V(0, 0, 0.33), V(0, 0, 0.4), 0.08, 0.06, IRON, { sides: 10 })
  for (let k = 0; k < 4; k++) m.at(quarter(k), () => { m.add(new THREE.IcosahedronGeometry(0.03, 0), IRON, { at: [0.115, 0, 0.335] }); for (const x of [-1, 1]) m.box([0.05, 0.3, 0.05], [x * 0.125, 0.3, 0.1], OAK, { bevel: 0.012, turn: [0, 0, x * 0.05] }) })

  const bars = []
  for (let y = FROM; y <= TO + 0.01; y += GAP) bars.push(y)
  for (let k = 0; k < 4; k++) {
    const turn = quarter(k), depth = k % 2 ? 0.08 : -0.06 // the two stocks cross one behind the other
    const at = (x, y, z) => on(x, y, z)
    m.at(turn, () => {
      const tip = LONG + (rand() - 0.5) * 0.04
      m.beam(chamfered(-0.5, 0.5, -0.5, 0.5, 0.14), (u, v, e) => { const w = e ? 0.105 : 0.21; return V(u * w, e ? tip : 0.1, v * w * 0.9 + depth * (e ? 0.25 : 1)) }, OAK, 0.06)
      for (const y of [0.62, 0.92]) m.box([0.225, 0.05, 0.215], [0, y, depth * 0.85], IRON, { bevel: 0.01 })
      // Laths across, uprights along, all pegged where they cross.
      bars.forEach((y, i) => {
        const x0 = -LEAD, x1 = OUT + 0.05 + (rand() - 0.5) * 0.05, z = 0.05, tone = pick(BOARDS), drop = (rand() - 0.5) * 0.02
        m.beam(chamfered(-0.03, 0.03, -0.016, 0.016, 0.007), (u, v, e) => at(e ? x1 : x0, y + u + (e ? drop : 0), z + v), tone, 0.14)
        if (i % 2) for (const x of [0, OUT]) m.add(new THREE.IcosahedronGeometry(0.014, 0), IRON, { at: at(x, y, z + 0.02).toArray() })
      })
      for (const [x, w, z] of [[-LEAD + 0.02, 0.05, 0.022], [OUT * 0.36, 0.036, 0.082], [OUT * 0.68, 0.036, 0.082], [OUT, 0.055, 0.022]]) for (let i = 0; i < 4; i++) {
        const y0 = FROM - 0.05 + ((TO - FROM + 0.1) * i) / 4, y1 = FROM - 0.05 + ((TO - FROM + 0.1) * (i + 1)) / 4
        m.beam(chamfered(-w / 2, w / 2, -0.015, 0.015, 0.006), (u, v, e) => at(x + u, e ? y1 : y0, z + v), x > 0.9 || x < 0 ? OAK : BOARDS[k % 3], 0.08)
      }
      // A narrow board on the leading edge, in lengths.
      for (let i = 0; i < 3; i++) { const y0 = FROM + 0.02 + i * 1.35, y1 = y0 + 1.33; m.beam(chamfered(-LEAD + 0.05, -0.07, -0.01, 0.012, 0.006), (u, v, e) => at(u, e ? y1 : y0, 0.02 + v), pick(BOARDS), 0.12) }
      // Cords lace the canvas to the frame.
      for (let i = 0; i < 9; i++) { const y = FROM + 0.2 + i * GAP + 0.03; rope(m, at(OUT - 0.09, y, 0.0), at(OUT + 0.03, y + 0.04, 0.05), 0, { r: 0.007, parts: 1 }) }
    })

    // The cloth sags back between the laths. One corner of each has torn loose, never the same way twice.
    const torn = 0.12 + rand() * 0.2, bite = rand(), across = OUT - 0.11, tall = TO - FROM - 0.14, notch = 0.25 + rand() * 0.5
    const place = (lift, u0, u1, v0, v1, ragged) => (u, v) => {
      const a = u0 + (u1 - u0) * u, b = v0 + (v1 - v0) * v, y0 = FROM + 0.08 + a * tall
      let x = 0.07 + b * across, y = y0
      if (ragged) {
        // The outer end is frayed, and a slit runs in from the free edge.
        y -= Math.max(0, a - 0.86) / 0.14 * (torn * b * b * 1.6 + wander(b * 9 + k * 5, 3) * 0.09)
        x -= Math.exp(-(((a - notch) / 0.018) ** 2)) * 0.32 * Math.max(0, b - 0.35) * (0.4 + bite) + (b > 0.98 ? wander(a * 34, k * 7) * 0.035 : 0)
      }
      const phase = (y - FROM) / GAP, sag = Math.abs(Math.sin(phase * Math.PI)) ** 0.8 * Math.sin(Math.PI * Math.min(1, b * 0.8 + 0.15))
      const loose = ragged ? Math.max(0, a - 0.88) * b * 1.3 : 0
      return on(x, y, -0.004 + lift - sag * 0.07 - loose + (wander(a * 14 + k * 9, b * 5) - 0.5) * 0.022).applyMatrix4(turn)
    }
    const away = V(0, 3, 5).applyMatrix4(turn).setZ(5)
    cloth.sheet(54, 8, place(0, 0, 1, 0, 1, true), { color: CANVAS, trim: HEM, size: [tall, across], away })
    // Patches sewn over old holes.
    const spots = [[0.14 + rand() * 0.12, 0.3], [0.62 + rand() * 0.1, 0.55]]
    spots.forEach(([a, b], i) => cloth.sheet(8, 6, place(0.012, a, a + 0.1 + rand() * 0.05, b - 0.15, b + 0.2, false), { color: (k + i) % 3 ? PATCH : RUST, trim: HEM, size: [0.44, 0.38], seams: 0, away }))

    // Wind-packed snow along the stock, on some laths, and in the corners of the cloth.
    const face = V(0, 0, 1)
    s.frame = turn
    drape(s, { columns: 60, rows: 6, depth: 0.075, seed: 410 + k, place: (u, w) => { const y = 1.0 + u * 4.2, wide = 0.052 + (1 - u) * 0.03; return { point: V(w * wide + 0.012, y, 0.055 + (1 - u) * 0.03 + depth * (1 - u) * 0.6), up: face, uv: [y, w * 0.08] } }, shape: (u) => 0.25 + wander(u * 9 + k * 3, 6) * 1.1 })
    bars.forEach((y, i) => {
      if (rand() < 0.22) return
      const x0 = 0.06 + rand() * 0.12, x1 = OUT - 0.04 - rand() * 0.3, piled = 0.05 + rand() * 0.045
      drape(s, { columns: 12, rows: 4, depth: 0.075, seed: 420 + k * 12 + i, place: (u, w) => { const x = x0 + (x1 - x0) * u, t = (w + 1) / 2; return { point: on(x, y + 0.02 + t * piled * (0.75 + wander(x * 5, i) * 0.5), 0.066 - t * 0.085), up: V(0, 0.35, 1).normalize(), uv: [x, t * piled] } } })
    })
    s.frame = new THREE.Matrix4()
  }
  s.thick = s.thick.map((t) => t * 2.4) // thin, but packed hard, so it shouldn't glow blue
  return { solid: m.geometry(), canvas: cloth.geometry(), snow: s.geometry() }
}
