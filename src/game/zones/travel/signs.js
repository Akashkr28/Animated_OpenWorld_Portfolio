import * as THREE from 'three'
import { DISPLAY } from '../../world/labels'

// Everything painted at the travel stop is on one sheet: the name over the office, the route map, and the signpost's arms.
export const DESTINATIONS = ['Puri', 'Darjeeling', 'Deoghar', 'Digha']
const SIZE = 2048
const PLACES = { title: [0, 0, 2048, 340], map: [0, 360, 900, 1240], ...Object.fromEntries(DESTINATIONS.map((name, i) => [name, [960, 360 + i * 230, 1060, 212]])) }

// A flat rectangle showing one part of the sheet, `w` by `h`, set down by `matrix`.
export function painted(name, w, h, matrix) {
  const [x, y, pw, ph] = PLACES[name], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv
  for (let i = 0; i < 4; i++) uv.setXY(i, (x + uv.getX(i) * pw) / SIZE, 1 - (y + (1 - uv.getY(i)) * ph) / SIZE)
  return g.applyMatrix4(matrix)
}

// Real places, laid out from their latitudes and longitudes, so the map is a true one.
const AT = { Jamshedpur: [22.8, 86.2], Puri: [19.81, 85.83], Darjeeling: [27.04, 88.26], Deoghar: [24.48, 86.7], Digha: [21.63, 87.51] }
const COAST = [[18.9, 84.6], [19.3, 85.1], [19.75, 85.75], [20.0, 86.4], [20.5, 86.8], [21.1, 86.9], [21.55, 87.2], [21.62, 87.6], [21.75, 88.1], [21.65, 88.6], [21.8, 89.2], [21.8, 89.9]]
const GANGES = [[25.5, 84.2], [25.6, 85.1], [25.35, 86.4], [25.25, 87.3], [24.85, 87.95], [24.0, 88.6], [23.8, 89.6]]
function routeMap(c, [X, Y, W, H]) {
  const at = ([lat, lon]) => [X + W * (0.1 + ((lon - 84.7) / 4.6) * 0.8), Y + H * (0.95 - ((lat - 19.2) / 8.5) * 0.83)]
  const run = (points, bend = 0) => {
    c.beginPath()
    const p = points.map(at)
    c.moveTo(...p[0])
    if (bend) { const [a, b] = p; c.quadraticCurveTo((a[0] + b[0]) / 2 + bend, (a[1] + b[1]) / 2, ...b) } else for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2)
  }
  c.save()
  c.beginPath(); c.rect(X, Y, W, H); c.clip()
  c.fillStyle = '#f3e4c3'; c.fillRect(X, Y, W, H)
  run(COAST); c.lineTo(X + W + 60, Y + H + 60); c.lineTo(X - 60, Y + H + 60); c.closePath()
  c.fillStyle = '#a9cfc9'; c.fill(); c.strokeStyle = '#4c8d8a'; c.lineWidth = 7; c.stroke()
  run(GANGES); c.strokeStyle = '#7fb8b6'; c.lineWidth = 11; c.lineCap = 'round'; c.stroke()
  // The hills in the north.
  c.fillStyle = '#c9b78c'
  for (let i = 0; i < 9; i++) { const x = X + W * (0.12 + i * 0.1), y = Y + H * (0.2 - (i % 3) * 0.012); c.beginPath(); c.moveTo(x - 46, y); c.lineTo(x, y - 62 - (i % 2) * 16); c.lineTo(x + 46, y); c.fill() }
  c.lineCap = 'round'
  const bends = { Puri: -46, Darjeeling: 60, Deoghar: -34, Digha: 30 }
  for (const [name, bend] of Object.entries(bends)) { run([AT.Jamshedpur, AT[name]], bend); c.strokeStyle = '#fff6e2'; c.lineWidth = 20; c.stroke(); c.setLineDash([26, 20]); c.strokeStyle = '#d9731f'; c.lineWidth = 11; c.stroke(); c.setLineDash([]) }
  c.textBaseline = 'middle'
  for (const [name, spot] of Object.entries(AT)) {
    const [x, y] = at(spot), home = name === 'Jamshedpur', size = home ? 78 : 72, left = name === 'Darjeeling'
    c.fillStyle = home ? '#0e3b3c' : '#d9731f'
    c.beginPath(); c.arc(x, y, home ? 25 : 18, 0, 7); c.fill()
    c.fillStyle = '#fff6e2'; c.beginPath(); c.arc(x, y, home ? 10 : 7, 0, 7); c.fill()
    c.font = `800 ${size}px ${DISPLAY}`; c.textAlign = left ? 'right' : 'left'
    const tx = x + (left ? -40 : 36), ty = y + (name === 'Puri' ? -40 : home ? 4 : 0)
    c.lineWidth = 16; c.strokeStyle = '#f3e4c3'; c.lineJoin = 'round'; c.strokeText(name, tx, ty); c.fillStyle = '#0e3b3c'; c.fillText(name, tx, ty)
  }
  c.fillStyle = '#0e3b3c'; c.fillRect(X, Y, W, 128)
  c.fillStyle = '#f6b26a'; c.font = `800 74px ${DISPLAY}`; c.textAlign = 'center'; c.fillText('Our routes', X + W / 2, Y + 68)
  c.restore()
}

export function signSheet(title, touch) {
  const canvas = document.createElement('canvas'), k = touch ? 0.5 : 1
  canvas.width = canvas.height = SIZE * k
  const c = canvas.getContext('2d')
  c.scale(k, k)
  c.textAlign = 'center'; c.textBaseline = 'middle'
  const words = (text, [x, y, w, h], most, hex) => {
    let size = most + 4
    do { size -= 4; c.font = `800 ${size}px ${DISPLAY}` } while (c.measureText(text).width > w - 70)
    c.fillStyle = 'rgba(2,14,15,.55)'; c.fillText(text, x + w / 2 + 4, y + h / 2 + 6)
    c.fillStyle = hex; c.fillText(text, x + w / 2, y + h / 2)
  }
  words(title, PLACES.title, 250, '#fff1da')
  for (const name of DESTINATIONS) words(name, PLACES[name], 158, '#fff1da')
  routeMap(c, PLACES.map)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
