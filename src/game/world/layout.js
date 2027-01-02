import { CatmullRomCurve3, Vector3 } from 'three'
import { contact, milestones, projects } from '../../data/portfolio'
import { homeOf, village } from '../../data/village'

// Island coordinates: -Z is north. Heights come from terrain.js.
export const SPAWN = { x: 0, z: 19 }

// `arrival` is where the minimap teleport drops the player.
export const ZONES = {
  spawn: { x: 0, z: 16, radius: 12, color: '#ffc27a', arrival: [0, 19] },
  about: { x: -37, z: 3, radius: 13, color: '#ff7a59', arrival: [-29, 4] },
  projects: { x: 37, z: 1, radius: 14, color: '#7ad7f0', arrival: [28, 2] },
  // Beside the road to the pier. `late` keeps it from shaping the ground, or moving any tree, that was there before it.
  // `site` is where its building stands and which way it faces.
  kaanha: { x: 0.2, z: 62.6, radius: 11.5, color: '#ff9a3d', arrival: [-6.7, 55.8], look: { x: 1.6, z: 63.4 }, late: true, site: { x: 3.5, z: 66, turn: -2.53 } },
  journey: { x: -1, z: -17, radius: 0, color: '#c8b6ff', arrival: [0, 7] },
  contact: { x: 3, z: -46, radius: 11, color: '#2fb7a8', arrival: [2, -37] },
}

// The project village: four plots in a half circle behind the gallery, open toward the way in, with a gap for the trail
// east. Trees are cleared and the ground levelled for all four, whether or not anything stands there yet.
export const VILLAGE = { x: ZONES.projects.x, z: ZONES.projects.z, ring: 17.5, plots: [-0.9, -0.2, 0.74, 1.3], pad: 4.6 }
export const plots = VILLAGE.plots.map((a) => { const x = VILLAGE.x + Math.cos(a) * VILLAGE.ring, z = VILLAGE.z + Math.sin(a) * VILLAGE.ring; return { a, x, z, turn: Math.atan2(VILLAGE.x - x, VILLAGE.z - z) } })
// What each kind of building needs from the island: its footprint, the lamp by its door, and where its keeper stands.
// Measured in metres from the middle of its floor, with +z out of the front.
export const PLANS = {
  factory: { w: 5.4, d: 4.4, door: -0.75, lamp: [0.52, 2.12, 2.62], keeper: [1.75, 4.05] },
  // The tailor's shop. `board` is where its checking board stands, and `spool` its giant reel of thread.
  tailor: { w: 5, d: 4.2, door: 1.55, lamp: [0.72, 2.0, 2.56], keeper: [2.75, 4.2], board: [-3.45, 3.0, 0.42], spool: [3.5, 1.7], mown: 6, drips: [[-2.5, 2.5, 2.3, 2.42]] },
  // The travel office. `paths` are its forecourt, and `beams` the light thrown by its vehicles and its counter. `parked` is
  // the ground its vehicles cover, as [x, z, half width, half depth], and `drips` where rain runs off, as [from x, to x, y, z].
  travel: {
    w: 6, d: 4, door: -2.05, lamp: [-1.4, 2.1, 2.42], keeper: [0.9, 4.5],
    paths: [[[8.6, 8.4], [5, 6.7], [1.4, 5.3], [-2.05, 4.3]], [[1, 5.4], [-3, 5.2], [-6.2, 4.2], [-6.35, 0.6]]], wide: 2.5,
    car: [5.0, 5.0], van: [-6.35, 0.9], post: [-1.4, 11], beams: [[8.2, 0.8, 5.0], [-6.35, 0.85, 4.9], [1.5, 1.9, 2.75, 0.5]],
    parked: [[5.0, 5.0, 2.15, 0.9], [-6.35, 0.9, 1.0, 2.7]], drips: [[-3.4, 3.4, 2.6, 2.56], [-3.4, 3.4, 2.6, -2.56], [0.1, 2.9, 2.0, 3.2]],
  },
}
export const homes = village.map((v) => {
  const project = projects.find((p) => p.id === v.id), plan = PLANS[v.model], plot = project.zone ? ZONES[project.zone].site : plots[v.plot], c = Math.cos(plot.turn), s = Math.sin(plot.turn), at = (x, z) => [plot.x + x * c + z * s, plot.z - x * s + z * c]
  const [kx, kz] = at(...plan.keeper)
  return { ...v, project, ...plot, plan, at, stands: { x: kx, z: kz } }
})
// How far outside the nearest building's walls, or whatever is parked by it, a point is.
export const covers = (plan) => [[0, 0, plan.w / 2, plan.d / 2], ...(plan.parked ?? [])]
export const fromHomes = (x, z) => homes.reduce((gap, h) => {
  const dx = x - h.x, dz = z - h.z, c = Math.cos(h.turn), s = Math.sin(h.turn), u = dx * c - dz * s, v = dx * s + dz * c
  return covers(h.plan).reduce((g, [cx, cz, w, d]) => Math.min(g, Math.max(Math.abs(u - cx) - w, Math.abs(v - cz) - d)), gap)
}, Infinity)
// Beside the pier road, trees are cleared round the travel stop and along the line of sight to its sign from the plaza.
function roadsideGreen(x, z) {
  const { site } = ZONES.kaanha, from = { x: 0.5, z: 25 }, dx = site.x - 0.8 - from.x, dz = site.z - 2 - from.z, t = Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - ZONES.kaanha.x, z - ZONES.kaanha.z) < 11.5 || Math.hypot(x - site.x, z - site.z) < 6.8 || Math.hypot(from.x + dx * t - x, from.z + dz * t - z) < 3 + t * 2.6 ? 1 : 0
}
// The grass round it is kept short, so nothing on the forecourt is lost in it, and round any building whose plan says how far
// it's `mown`. What's left of the grass's height, from 0 to 1.
const MOWN = [[ZONES.kaanha.x, ZONES.kaanha.z, 10], ...homes.filter((h) => h.plan.mown).map((h) => [h.x, h.z, h.plan.mown])]
export const mownGrass = (x, z) => MOWN.reduce((left, [cx, cz, r]) => { const t = Math.min(1, Math.max(0, (Math.hypot(x - cx, z - cz) - r) / 4.5)); return Math.min(left, 0.26 + 0.74 * t * t * (3 - 2 * t)) }, 1)
// Open ground: none of the forest inside the half circle, a thin edge round the back of it, and all of it beyond.
export function villageGreen(x, z) {
  const dx = x - VILLAGE.x, dz = z - VILLAGE.z, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx)
  if (plots.some((p) => Math.hypot(x - p.x, z - p.z) < 6.6)) return 1
  if (r > 30) return roadsideGreen(x, z)
  if (a < -1.4 || a > 1.4) return 0
  return r < 21 ? 1 : r < 25 ? 0.5 : 0
}

const curve = (points) => new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), false, 'catmullrom', 0.5)

export const journeyCurve = curve([[0, 6], [-9, -2], [6, -11], [-9, -21], [6, -30], [2, -39]])

const trail = (points, samples) => ({ curve: curve(points), samples, width: 1.35 })

export const PATHS = [
  { curve: curve([[-7, 13], [-16, 12], [-23, 5], [-30, 4], [-33.6, 3.1]]), samples: 32 },
  { curve: curve([[7, 13], [15, 8], [23, 8], [28, 2]]), samples: 28 },
  { curve: journeyCurve, samples: 70, width: 2.3 },
  // Wilderness trails beyond the portfolio zones.
  trail([[46, 2], [58, 6], [66, 8], [82, 8], [92, 9], [108, 12]], 44),
  trail([[110, 6], [102, -20], [91, -42], [85, -56]], 46),
  trail([[85, -56], [100, -60], [118, -68], [122, -86], [108, -90]], 54),
  trail([[-46, 2], [-68, -10], [-86, -30], [-100, -42]], 50),
  trail([[-86, -30], [-78, -60], [-64, -94]], 50),
  trail([[-46, 9], [-68, 32], [-90, 58], [-103, 72]], 56),
  trail([[0, 27], [-6, 52], [-10, 84], [-12, 136]], 70),
  trail([[-2, -52], [-25, -74], [-52, -94]], 50),
  // To each building's door. `late` keeps a path out of the way of trees and rocks that were placed before it.
  ...homes.flatMap((h) => (h.plan.paths ?? [[[h.plan.door, 5.6], [h.plan.door, 4], [h.plan.door, h.plan.d / 2 + 0.1]]]).map((path) => ({ ...trail(path.map((p) => h.at(...p)), h.plan.paths ? 12 : 3), width: h.plan.wide ?? 1.15, late: true }))),
  // The last few steps to the very top.
  { ...trail([[108, -90], [105.6, -86.6], [102.6, -82.6]], 3), width: 1, late: true },
].map((p) => ({ width: 1.7, ...p, points: p.curve.getSpacedPoints(p.samples) }))

export const MOUNTAIN = { x: 105, z: -85, height: 40, radius: 44 }
export const ISLET = { x: -176, z: 130, radius: 24 }

// River spine: x, z, surface height, half width. The steep pair of points is the waterfall.
const RIVER_POINTS = [
  [96, -88, 30, 1.5], [86, -80, 26.5, 2], [78, -72, 23.5, 2.4], [75.5, -69.5, 22.8, 2.6],
  [71.5, -65.5, 6, 3.2], [68, -62, 5, 5.5], [66, -50, 4.6, 3.5], [72, -32, 3.9, 3.5],
  [80, -12, 3.1, 4], [74, 8, 2.5, 4.5], [84, 30, 1.8, 5], [78, 54, 1.2, 5.5],
  [92, 78, 0.6, 6.5], [110, 98, 0.1, 8], [130, 118, -0.1, 10],
]
const riverCurve = new CatmullRomCurve3(RIVER_POINTS.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal')
const PER_SEGMENT = 14
export const RIVER = Array.from({ length: (RIVER_POINTS.length - 1) * PER_SEGMENT + 1 }, (_, i) => {
  const u = i / PER_SEGMENT
  const a = Math.min(Math.floor(u), RIVER_POINTS.length - 2)
  const f = u - a
  const p = riverCurve.getPoint(u / (RIVER_POINTS.length - 1))
  return {
    x: p.x, z: p.z,
    y: RIVER_POINTS[a][2] + (RIVER_POINTS[a + 1][2] - RIVER_POINTS[a][2]) * f,
    w: RIVER_POINTS[a][3] + (RIVER_POINTS[a + 1][3] - RIVER_POINTS[a][3]) * f,
  }
})
export const LIP = [PER_SEGMENT * 3, PER_SEGMENT * 4] // where in RIVER the falls start and land
export const WATERFALL = { x: 71, z: -65, y: 5.2 }

// Hidden places. `flat` levels the ground around them; `radius` is the discovery range.
export const LANDMARKS = [
  { id: 'summit', x: 100.3, z: -80, radius: 9, flat: 0, arrival: [103.4, -83.2], look: { x: 30, z: -10 } },
  { id: 'falls', x: 79, z: -57, radius: 13, flat: 0 },
  { id: 'windmill', x: 114, z: 12, radius: 12, flat: 9 },
  { id: 'grove', x: -105, z: -45, radius: 12, flat: 10 },
  { id: 'ruins', x: -64, z: -102, radius: 13, flat: 12, arrival: [-64, -92.8] },
  { id: 'cove', x: -108, z: 76, radius: 11, flat: 8 },
  { id: 'pier', x: -12, z: 150, radius: 9, flat: 0 },
  { id: 'isle', x: -176, z: 130, radius: 13, flat: 0 },
]
export const landmark = (id) => LANDMARKS.find((l) => l.id === id)

// The campsite, measured from its fire. The tent's open end looks at the fire. `half` is half its
// length, `wide` half its width at the ground, `high` its ridge.
export const CAMP = {
  x: landmark('cove').x, z: landmark('cove').z,
  tent: { x: 3.4, z: -2, face: [-0.862, 0.507], half: 1.5, wide: 1.42, high: 1.78 },
  seat: { x: -2.2, z: 1.2 }, wood: { x: -1.5, z: -2.6 },
}

// The windmill's yard, measured from the middle of the tower with +z out of the door, before turning.
export const MILL = {
  x: landmark('windmill').x, z: landmark('windmill').z, turn: -0.5,
  cart: { x: 3.0, z: 4.15, turn: -1.95 }, sacks: { x: 1.75, z: 3.0 }, fence: 5.75,
  walk: [[-5.4, 2.9], [-4, 3.3], [-2.5, 3.95], [-1, 4.4], [0, 4.1]], // trodden from the end of the path to the door
}
export function fromMill(x, z) {
  const c = Math.cos(MILL.turn), s = Math.sin(MILL.turn)
  return [MILL.x + x * c + z * s, MILL.z - x * s + z * c]
}
const millWalk = MILL.walk.map(([x, z]) => fromMill(x, z)), millCart = fromMill(MILL.cart.x, MILL.cart.z), millSacks = fromMill(MILL.sacks.x, MILL.sacks.z)
// How far the grass round the mill has been left alone: 0 where it's trodden or built on, 1 where it grows.
export function millGrass(x, z) {
  const away = Math.hypot(x - MILL.x, z - MILL.z)
  if (away > 9) return 1
  let gap = Math.min(away - 2.95, Math.hypot(x - millCart[0], z - millCart[1]) - 1.25, Math.hypot(x - millSacks[0], z - millSacks[1]) - 0.75)
  for (let i = 1; i < millWalk.length; i++) {
    const [ax, az] = millWalk[i - 1], dx = millWalk[i][0] - ax, dz = millWalk[i][1] - az
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    gap = Math.min(gap, Math.hypot(ax + dx * t - x, az + dz * t - z) - 0.7)
  }
  return Math.min(1, Math.max(0, gap / 0.8))
}

// The ring of standing stones in the grove, evenly spaced, with the way in from the path between the first two.
export const GROVE = { x: landmark('grove').x, z: landmark('grove').z, ring: 6.5, count: 8, fallen: 3, broken: 6 }
export const groveStones = Array.from({ length: GROVE.count }, (_, i) => {
  const a = (i / GROVE.count) * Math.PI * 2
  return { i, a, x: GROVE.x + Math.cos(a) * GROVE.ring, z: GROVE.z + Math.sin(a) * GROVE.ring, high: 1.9 + (i % 3) * 0.5 }
})
// Grass is worn away right beside the stones and short around them, and thin in the middle under the crystal.
export function groveGrass(x, z) {
  const out = Math.hypot(x - GROVE.x, z - GROVE.z)
  if (out > 11) return 1
  let gap = Infinity
  for (const s of groveStones) {
    let d = Math.hypot(x - s.x, z - s.z)
    if (s.i === GROVE.fallen) for (const k of [-0.9, 0.9]) d = Math.min(d, Math.hypot(x - s.x - Math.cos(s.a + 0.45) * k, z - s.z - Math.sin(s.a + 0.45) * k))
    gap = Math.min(gap, d)
  }
  if (gap < 0.62) return 0
  const by = 0.24 + 0.76 * Math.min(1, Math.max(0, (gap - 0.8) / 1.5)), middle = 0.42 + 0.58 * Math.min(1, Math.max(0, (out - 2.2) / 3))
  return Math.min(by, middle)
}

// The ruined temple, measured from the middle of its floor, with the way in at +z. `floor` is how high it stands
// above the ground in front, and the island itself is raised to `soil` underneath, so grass, snow and earth
// lie between its slabs. Columns stand on a grid of four by four, round the outside only.
export const RUINS = {
  x: landmark('ruins').x, z: landmark('ruins').z, floor: 0.45, soil: 0.38, x0: -7.1, x1: 7.1, z0: -7, z1: 6,
  steps: { rise: 0.15, front: 0.42, side: 0.3 }, altar: { x: 0, z: -1.3 },
  // [x, z, height of the shaft]. A whole one is 4.9 and carries a capital. At 0 only the base is left.
  columns: [
    [-6, -6, 4.9], [-2, -6, 4.9], [2, -6, 4.9], [6, -6, 1.75], [-6, -2.25, 0.8], [6, -2.25, 0],
    [-6, 1.5, 3.95], [6, 1.5, 4.9], [-6, 5.25, 0.45], [-2, 5.25, 1.25], [2, 5.25, 2.65], [6, 5.25, 0],
  ],
  // What's left of the inner room: [from x, from z, to x, to z, courses still standing from one end to the other].
  walls: [[-3.3, -4, 0.7, -4, [4, 3, 2, 1, 1]], [1.7, -4, 3.3, -4, [1, 2]], [-3.3, -3.6, -3.3, -0.9, [3, 2, 1, 1]], [3.3, -3.6, 3.3, -2.2, [2, 1]]],
  drums: [[-2.75, 3.95], [-3.25, 3.05], [-3.78, 2.05], [-4.4, 0.75]], // where a front column came down, in pieces
}
// The slabs of its floor, laid in rows of uneven lengths. Whole groups have gone, and grass grows there now.
const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v) }
export const templeSlabs = Array.from({ length: 10 }, (_, row) => {
  const z0 = -6.1 + row * 1.12, list = []
  for (let x = -6.2, k = 0; x < 6.1; k++) {
    let to = x + 1 + chance(k, row + 3) * 0.75
    if (to > 5.5) to = 6.2
    const mx = (x + to) / 2, mz = z0 + 0.56, wild = Math.sin(mx * 0.9 + 1.3) * Math.cos(mz * 0.8 - 0.6) + Math.sin(mx * 0.37 - mz * 0.5 + 2) * 0.6
    const altar = Math.abs(mx) < 2.1 && mz > -3 && mz < 0.6, aisle = Math.abs(mx) < 1.3 && mz > 0
    list.push({ x0: x, x1: to, z0, z1: z0 + 1.12, id: row * 20 + k, gone: !altar && wild + (chance(k + 9, row) - 0.5) * 0.9 > (aisle ? 1.1 : 0.5) })
    x = to
  }
  return list
}).flat()
const templeSolid = [
  ...RUINS.columns.map(([x, z]) => [x, z, x, z, 0.72]), ...RUINS.walls.map(([ax, az, bx, bz]) => [ax, az, bx, bz, 0.36]),
  [RUINS.altar.x - 0.5, RUINS.altar.z, RUINS.altar.x + 0.5, RUINS.altar.z, 1.05], ...RUINS.drums.map(([x, z]) => [x, z, x, z, 0.5]),
]
// Grass on the temple: none on stone, tufts in the joints, and a good stand of it where slabs have gone.
export function ruinGrass(x, z) {
  const lx = x - RUINS.x, lz = z - RUINS.z
  if (Math.abs(lx) > 9 || Math.abs(lz) > 9) return 1
  const { x0, x1, z0, z1, steps } = RUINS
  if (lx < x0 || lx > x1 || lz < z0 || lz > z1) {
    const out = Math.max(x0 - lx, lx - x1, z0 - lz, (lz - z1) * (steps.side / steps.front)) - steps.side * 2
    return out < 0.03 ? 0 : Math.min(1, 0.5 + out * 0.6)
  }
  for (const [ax, az, bx, bz, r] of templeSolid) {
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((lx - ax) * dx + (lz - az) * dz) / (dx * dx + dz * dz || 1)))
    if (Math.hypot(ax + dx * t - lx, az + dz * t - lz) < r) return 0
  }
  const slab = templeSlabs.find((s) => lx >= s.x0 && lx < s.x1 && lz >= s.z0 && lz < s.z1)
  if (!slab) return 0
  return slab.gone ? 0.72 : Math.min(lx - slab.x0, slab.x1 - lx, lz - slab.z0, slab.z1 - lz) < 0.07 ? 0.42 : 0
}

export const PLAZA_LAMPS = [0.5, 1.6, 2.5, 3.65, 4.6, 5.6].map((a) => [ZONES.spawn.x + Math.cos(a) * 10, ZONES.spawn.z + Math.sin(a) * 10])

// Lantern posts every so often along the wilderness trails.
export const LANTERNS = PATHS.slice(3).filter((p) => !p.late).flatMap((p) => p.points
  .filter((_, i) => i % 9 === 4)
  .map((pt, i) => [pt.x + (i % 2 ? 2.6 : -2.6), pt.z + (i % 2 ? -1 : 1)]))

// The house door faces east, toward the path from the plaza.
export const HOUSE = { x: -40, z: 3, doorX: -36, doorZ: 3, halfW: 4, halfD: 3.5 }
// The covered porch in front of the door, measured outward from the front wall. It's only looks: the
// ground underneath stays flat for movement, and characters are raised visually by `porchHeight`.
export const PORCH = {
  reach: 1.8, half: 1.75, height: 0.3,
  steps: [{ from: 1.8, to: 2.16, top: 0.2, half: 1.15 }, { from: 2.16, to: 2.54, top: 0.1, half: 1.3 }],
}
export function porchHeight(x, z) {
  const out = x - HOUSE.x - HOUSE.halfW, across = Math.abs(z - HOUSE.z)
  if (out < -0.25 || out > 2.54) return 0
  if (out <= PORCH.reach) return across < PORCH.half ? PORCH.height : 0
  const step = PORCH.steps.find((s) => out <= s.to)
  return across < step.half ? step.top : 0
}
export const insideHouse = (x, z, margin = 0) => Math.abs(x - HOUSE.x) < HOUSE.halfW + margin && Math.abs(z - HOUSE.z) < HOUSE.halfD + margin

// Furniture, as [x, z] from the middle of the room.
export const ROOM = {
  stove: [-3.2, 2.72], desk: [-3.3, 1], stool: [-2.5, 1], bed: [-1, -2.6], shelf: [0, 3.04], certificate: [-3.72, -1.5], plant: [-3.3, -2.9] }
const inRoom = ([x, z]) => ({ x: HOUSE.x + x, z: HOUSE.z + z })

// Projects with no building in the village yet have a kiosk, on an arc round the gallery that opens west toward the plaza.
export const pedestals = projects.filter((p) => !p.zone).map((project, i) => {
  const angle = VILLAGE.plots[i] // in front of the plot its building will have
  return {
    project,
    x: ZONES.projects.x + Math.cos(angle) * 9.5,
    z: ZONES.projects.z + Math.sin(angle) * 9.5,
    facing: -angle - Math.PI / 2,
  }
}).filter(({ project }) => !homeOf(project.id))

// Stones sit just off the road at even spacing, alternating sides.
export const stones = milestones.map((milestone, i) => {
  const t = (i + 0.6) / (milestones.length + 0.2)
  const p = journeyCurve.getPointAt(t)
  const tangent = journeyCurve.getTangentAt(t)
  const side = i % 2 === 0 ? 1 : -1
  return {
    milestone,
    index: i,
    x: p.x - tangent.z * 3.4 * side,
    z: p.z + tangent.x * 3.4 * side,
    triggerX: p.x,
    triggerZ: p.z,
  }
})

// Travelling to the Journey Path lands on the path just short of its first stone, looking along it.
{
  const [first] = stones, t = 0.6 / (milestones.length + 0.2), before = journeyCurve.getPointAt(Math.max(0, t - 0.035)), ahead = journeyCurve.getPointAt(t + 0.06)
  Object.assign(ZONES.journey, { arrival: [before.x, before.z], look: { x: (ahead.x + first.triggerX) / 2, z: (ahead.z + first.triggerZ) / 2 } })
}

export const GUESTBOOK = { x: 5.2, z: 8.4, yaw: -0.5 }
export const MAILBOX = { x: -2.4, z: -41.5 }
export const TOWER = { x: 3, z: -48 }

// A paved circle beside the Contact Tower with each profile carved as a stone monument.
export const SOCIAL = { x: 20.5, z: -46.5, radius: 9 }
export const socialStones = [
  { kind: 'linkedin', label: 'LinkedIn', href: contact.linkedin, color: '#4aa3ff' },
  { kind: 'github', label: 'GitHub', href: contact.github, color: '#fff4e3' },
  { kind: 'email', label: 'Email', href: `mailto:${contact.email}`, color: '#ff7a59' },
  { kind: 'resume', label: 'Resume', href: contact.resume, color: '#ffc27a' },
].map((stone, i, all) => {
  // An arc on the far side, so they all face back toward the tower.
  const angle = -1.2 + (i / (all.length - 1)) * 2.4
  const x = SOCIAL.x + Math.cos(angle) * 6.2, z = SOCIAL.z + Math.sin(angle) * 6.2
  return { ...stone, x, z, yaw: Math.atan2(SOCIAL.x - x, SOCIAL.z - z) }
})
// Lanterns stand between the stones and at both ends of the arc.
export const socialLamps = [-1.6, -0.8, 0, 0.8, 1.6].map((angle) => [SOCIAL.x + Math.cos(angle) * 7.6, SOCIAL.z + Math.sin(angle) * 7.6])
export const nearSocial = (x, z, margin = 0) => Math.hypot(x - SOCIAL.x, z - SOCIAL.z) < SOCIAL.radius + margin

// Paved ground, and the colour of its stone. Slabs run in rings, in long courses, or as broken flags.
export const FLOORS = [
  { ...ZONES.spawn, radius: 10.5, kind: 'ring', tone: [0.68, 0.57, 0.43] },
  { ...ZONES.projects, radius: 12.5, kind: 'course', tone: [0.55, 0.51, 0.46] },
  { ...ZONES.contact, radius: 8.5, kind: 'flag', tone: [0.62, 0.53, 0.42] },
  { ...SOCIAL, kind: 'ring', tone: [0.56, 0.52, 0.5] },
]

// Everything the player can press E on.
export const interactables = [
  { id: 'door', x: HOUSE.doorX + 1.8, z: HOUSE.doorZ, radius: 2.2, prompt: 'Go inside', action: 'enter' },
  { id: 'about', ...inRoom([-2.1, 1]), radius: 1.7, prompt: 'Use the laptop', panel: { type: 'about' } },
  { id: 'bed', ...inRoom([-1, -1.5]), radius: 1.5, prompt: 'Sleep until morning', action: 'sleep' },
  { id: 'shelf', ...inRoom([0, 2.2]), radius: 1.5, prompt: 'Browse the bookshelf', panel: { type: 'skills' } },
  { id: 'certificate', ...inRoom([-2.9, -1.2]), radius: 1.2, prompt: 'Read the certificate', panel: { type: 'education' } },
  ...pedestals.map(({ project, x, z }) => ({
    id: `project-${project.id}`, x, z, radius: 3.2, prompt: `View ${project.title}`, panel: { type: 'project', id: project.id },
  })),
  ...homes.map((h) => ({ id: `talk-${h.id}`, x: h.stands.x, z: h.stands.z, radius: 3, prompt: `Talk to the ${h.keeper.role.toLowerCase()}`, panel: { type: 'talk', id: h.id } })),
  { id: 'altar', x: RUINS.x + RUINS.altar.x, z: RUINS.z + RUINS.altar.z + 1.4, radius: 2, prompt: 'Light the altar', action: 'kindle' },
  { id: 'guestbook', x: GUESTBOOK.x - 0.6, z: GUESTBOOK.z + 1.6, radius: 3, prompt: 'Read the guestbook', panel: { type: 'guestbook' } },
  { id: 'contact', x: MAILBOX.x, z: MAILBOX.z, radius: 3.4, prompt: 'Open the mailbox', panel: { type: 'contact' } },
  ...socialStones.map(({ kind, label, href, x, z, yaw }) => ({
    // The trigger sits in front of the stone, where the visitor stands to read it.
    id: `social-${kind}`, x: x + Math.sin(yaw) * 1.6, z: z + Math.cos(yaw) * 1.6, radius: 1.5,
    prompt: kind === 'resume' ? 'Download my resume' : kind === 'email' ? 'Email me' : `Open my ${label}`, link: href,
  })),
]
