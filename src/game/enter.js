import { camera, player } from './player/playerState'
import { HOUSE } from './world/layout'
import { useGameStore } from '../store/useGameStore'

// The cabin's room is only fetched and built once someone walks up to the door (zones/cabin/LazyInterior.jsx).
export const interior = { ready: false }
const FADE_MS = 280, PATIENCE = 6000

// Steps inside, behind a short fade. If the room is still being built, the fade waits for it.
export function enter() {
  const game = useGameStore.getState(), since = performance.now()
  if (game.fading) return
  game.setFading(true)
  const step = () => {
    if (!interior.ready && performance.now() - since < PATIENCE) { setTimeout(step, 60); return }
    player.teleport = { x: HOUSE.x + 0.75, z: HOUSE.z + 0.1 }
    player.yaw = -Math.PI / 2
    camera.yaw = Math.PI / 2
    setTimeout(() => useGameStore.getState().setFading(false), 160)
  }
  setTimeout(step, FADE_MS)
}
