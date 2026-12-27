import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { player } from '../player/playerState'
import { NOT_REFLECTED } from '../world/mirror'

// Name tags that stay readable: always whole, on screen, clear of the HUD and of each other. Each is
// placed at the moment it's drawn, from the camera that's drawing it, so it never lags or shivers.
const MARGIN = 10, GAP = 6 // pixels
const HUD_CHECK_MS = 300, EASE = 9

let hud = [], checked = -1e9
function hudBoxes(now) {
  if (now - checked > HUD_CHECK_MS) {
    checked = now
    hud = [...document.querySelectorAll('.hud-safe .hud, .hud-safe .btn-primary, .hud-safe [data-cover]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
  }
  return hud
}
let placed = [], frame = -1

// Drawn over everything, and marked as being right in front of the lens. The haze is painted on by
// distance afterwards, and would otherwise wash the words out.
const upFront = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nif (sampledDiffuseColor.a < 0.5) discard;\ngl_FragDepth = 0.965;')
}

const clamp = THREE.MathUtils.clamp
const anchor = new THREE.Vector3(), view = new THREE.Vector3(), him = new THREE.Vector3()

// Where the robot is on screen, so nothing is ever written across him.
function robotBox(camera, W, H) {
  him.copy(player.position)
  him.y += player.raise + 1
  him.applyMatrix4(camera.matrixWorldInverse)
  if (him.z > -0.5) return []
  const scale = H / (2 * -him.z * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)), x = W / 2 + him.x * scale, y = H / 2 - him.y * scale
  return [{ left: x - 0.75 * scale, right: x + 0.75 * scale, top: y - 1.25 * scale, bottom: y + 0.9 * scale }]
}

// The nearest spot to (x, y) where a tag of this half size touches nothing. Null if there isn't one.
// The best spot always lines up with the side of something in the way, so only those are tried:
// straight up and down first, then sideways, then both.
function clearSpot(x, y, hw, hh, W, H, boxes) {
  const free = (px, py) => px >= hw + MARGIN - 1 && px <= W - hw - MARGIN + 1 && py >= hh + MARGIN - 1 && py <= H - hh - MARGIN + 1
    && !boxes.some((r) => px + hw > r.left - GAP && px - hw < r.right + GAP && py + hh > r.top - GAP && py - hh < r.bottom + GAP)
  if (free(x, y)) return [x, y]
  const ys = boxes.flatMap((r) => [r.bottom + GAP + hh + 1, r.top - GAP - hh - 1]), xs = boxes.flatMap((r) => [r.right + GAP + hw + 1, r.left - GAP - hw - 1])
  let best = null, least = Infinity
  const attempt = (px, py) => { const d = Math.hypot(px - x, py - y); if (d < least && free(px, py)) { least = d; best = [px, py] } }
  for (const py of ys) attempt(x, py)
  for (const px of xs) attempt(px, y)
  if (!best) for (const py of ys) for (const px of xs) attempt(px, py)
  // Better hidden than so far off that it no longer says what it's naming.
  return least < H * 0.36 ? best : null
}

// `size` is its height in metres, or a function of distance. `opacity` is a function of distance too.
export default function Label({ texture, aspect, position, size, opacity = () => 1 }) {
  const state = useRef({ dx: 0, dy: 0, shown: 0, at: 0 })
  const live = useRef()
  live.current = { aspect, size, opacity }

  const draw = useMemo(() => function draw(renderer, scene, camera) {
    const s = state.current, { aspect, size, opacity } = live.current, now = performance.now(), dt = Math.min(0.1, (now - s.at) / 1000)
    s.at = now
    if (renderer.info.render.frame !== frame) { frame = renderer.info.render.frame; placed = robotBox(camera, window.innerWidth, window.innerHeight) }
    // Where it belongs, before being moved. Its own matrix is rewritten below, so start from its parent.
    anchor.copy(this.position).applyMatrix4(this.parent.matrixWorld)
    view.copy(anchor).applyMatrix4(camera.matrixWorldInverse)
    const depth = -view.z, distance = view.length(), W = window.innerWidth, H = window.innerHeight
    let alpha = player.indoors || depth < 0.5 ? 0 : opacity(distance), h = 0.001, x = 0, y = 0
    if (alpha > 0) {
      const scale = H / (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) // pixels to a metre, out there
      h = typeof size === 'function' ? size(distance) : size
      h = Math.min(h, (W * 0.84) / (aspect * scale)) // never wider than the screen
      const hw = (h * aspect * scale) / 2, hh = (h * scale) / 2, cx = W / 2 + view.x * scale, cy = H / 2 - view.y * scale
      // Things out of sight don't get a tag pinned to the edge: it fades as they leave the view.
      const gone = Math.max(-cx, cx - W, cy - H, -cy - H * 0.7)
      alpha *= 1 - clamp(gone / 50, 0, 1)
      if (alpha > 0) {
        const spot = clearSpot(clamp(cx, hw + MARGIN, Math.max(hw + MARGIN, W - hw - MARGIN)), clamp(cy, hh + MARGIN, H - hh - MARGIN), hw, hh, W, H, [...hudBoxes(now), ...placed])
        if (spot) {
          const k = s.shown < 0.02 ? 1 : 1 - Math.exp(-EASE * dt)
          s.dx += (spot[0] - cx - s.dx) * k
          s.dy += (spot[1] - cy - s.dy) * k
          placed.push({ left: spot[0] - hw, right: spot[0] + hw, top: spot[1] - hh, bottom: spot[1] + hh })
        } else alpha = 0
        x = (cx + s.dx - W / 2) / scale
        y = (H / 2 - cy - s.dy) / scale
      }
    }
    s.shown += (alpha - s.shown) * (1 - Math.exp(-12 * dt))
    this.material.opacity = s.shown > 0.03 ? s.shown : 0 // the last of a fade is only an outline
    if (alpha <= 0) { x = view.x; y = view.y }
    view.set(x, y, view.z).applyMatrix4(camera.matrixWorld)
    this.matrixWorld.makeScale(h * aspect, h, 1).setPosition(view)
  }, [])

  return (
    <sprite position={position} renderOrder={10} frustumCulled={false} layers={NOT_REFLECTED} onBeforeRender={draw}>
      <spriteMaterial map={texture} transparent depthFunc={THREE.AlwaysDepth} fog={false} onBeforeCompile={upFront} />
    </sprite>
  )
}
