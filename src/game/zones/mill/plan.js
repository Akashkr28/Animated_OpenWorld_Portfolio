// The tower's measurements, shared by its shape and the shader on its walls. Heights are from the
// ground, and angles run round from the door at 0.
export const TOP = 8.4, DECK = 3.5
export const radius = (y) => 1.7 + 1.02 * (1 - Math.min(1, Math.max(0, y / TOP))) ** 1.15
export const RADIUS_GLSL = `(1.7 + 1.02 * pow(clamp(1.0 - up_ / ${TOP.toFixed(1)}, 0.0, 1.0), 1.15))`
// Small deep windows, arched at the top: angle, height of the middle, width, and height up to the arch.
const TAU = Math.PI * 2
export const WINDOWS = [
  [-0.4, 5.15, 0.46, 0.5], [-1.12, 6.75, 0.42, 0.44], [-1.3, 2.0, 0.44, 0.46], [0.52, 6.35, 0.42, 0.46],
  [1.4, 5.3, 0.44, 0.48], [1.75, 2.1, 0.44, 0.46], [2.75, 6.6, 0.42, 0.46], [-2.35, 5.2, 0.44, 0.48],
].map(([a, ...rest]) => [(a + TAU) % TAU, ...rest])
// Positions round the wall are stored as metres at this radius, so patterns meet up behind the door.
export const WRAP = 2.2, AROUND = TAU * WRAP
