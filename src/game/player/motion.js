import * as THREE from 'three'
import { heightAt } from '../world/heightfield'
import { interactables, stones } from '../world/layout'
import { LAMPS } from '../world/lamps'
import { useGameStore } from '../../store/useGameStore'
import { player } from './playerState'

// Movement laid over the robot's clips: weight, arms and antenna that lag behind, and a head that takes notice.
// Every part is a spring. How stiff says how fast it answers, and how little it's damped how much it swings.
class Spring {
  constructor(rate, damping) { this.k = (rate * Math.PI * 2) ** 2; this.c = damping * 2 * rate * Math.PI * 2; this.at = 0; this.go = 0 }
  step(to, dt) { this.go += ((to - this.at) * this.k - this.go * this.c) * dt; this.at += this.go * dt; return this.at }
}
const clamp = THREE.MathUtils.clamp, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const euler = new THREE.Euler(), extra = new THREE.Quaternion()

// What he might look at, as [x, height, z].
const SIGHTS = [
  ...interactables.map((i) => [i.x, heightAt(i.x, i.z) + 1.1, i.z]), ...stones.map((s) => [s.x, heightAt(s.x, s.z) + 1.3, s.z]), ...LAMPS.map((l) => l.head),
]
const SEES = 6.5, LETS_GO = 8 // metres

export function createMotion(scene) {
  const names = ['root', 'head', 'antenna', 'armL', 'armR']
  // A clip only writes a joint when its pose changes, so ours is kept apart and never added twice.
  const joints = Object.fromEntries(names.map((n) => [n, { bone: scene.getObjectByName(n), base: new THREE.Quaternion(), wrote: new THREE.Quaternion(9, 9, 9, 9) }]))
  const root = joints.root.bone, high = { base: root.position.y, wrote: NaN }
  const pitch = new Spring(1.9, 0.34), roll = new Spring(1.8, 0.5), dip = new Spring(2.5, 0.27), trail = new Spring(1.5, 0.34), wideArms = new Spring(1.7, 0.4)
  const whipX = new Spring(3.1, 0.13), whipZ = new Spring(3.1, 0.13), lookX = new Spring(1.5, 0.85), lookY = new Spring(1.5, 0.85)
  let speed = 0, push = 0, turning = 0, yaw = player.yaw, sight = null, wait = 0, falling = 0, lastY = player.position.y

  const bend = (name, x, y, z) => {
    const j = joints[name]
    if (!j.bone.quaternion.equals(j.wrote)) j.base.copy(j.bone.quaternion)
    j.bone.quaternion.copy(j.base).multiply(extra.setFromEuler(euler.set(x, y, z)))
    j.wrote.copy(j.bone.quaternion)
  }
  const choose = () => {
    const { x, z } = player.position, facing = (s) => Math.abs(turn(Math.atan2(s[0] - x, s[2] - z) - player.yaw))
    const { bots } = useGameStore.getState().guestbook ?? {}
    if (sight && Math.hypot(sight[0] - x, sight[2] - z) < LETS_GO && facing(sight) < 1.9 && Math.random() > 0.12) return
    let best = SEES
    sight = null
    const weigh = (s) => { const d = Math.hypot(s[0] - x, s[2] - z), f = facing(s); if (d > 0.7 && f < 1.6 && d + f * 1.2 < best) { best = d + f * 1.2; sight = s } }
    SIGHTS.forEach(weigh)
    bots?.forEach((b) => weigh([b.x, player.position.y + 1.3, b.z]))
  }

  return function move(rawDt, still) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05)
    if (still) { for (const n of names) if (n !== 'root') bend(n, 0, 0, 0); return }
    if (dt === 0) return
    const ease = 1 - Math.exp(-dt * 12), before = speed
    speed += (player.speed - speed) * ease
    push += ((speed - before) / dt - push) * ease
    turning += (turn(player.yaw - yaw) / dt - turning) * ease
    yaw = player.yaw
    falling += ((player.position.y - lastY) / dt - falling) * ease
    lastY = player.position.y
    push = clamp(push, -30, 30); turning = clamp(turning, -7, 7); falling = clamp(falling, -9, 9)

    if ((wait -= dt) < 0) { wait = 0.35; choose() }
    let tx = 0, ty = 0
    const free = player.anim === 'idle' || player.anim === 'walk' || player.anim === 'run'
    if (sight && free && !player.sleeping) {
      const { x, y, z } = player.position, far = Math.hypot(sight[0] - x, sight[2] - z), share = (player.anim === 'idle' ? 1 : 0.6) * (1 - THREE.MathUtils.smoothstep(far, SEES - 1, LETS_GO))
      ty = clamp(turn(Math.atan2(sight[0] - x, sight[2] - z) - player.yaw), -0.8, 0.8) * share
      tx = clamp(-Math.atan2(sight[1] - y - 1.4, Math.max(far, 0.8)), -0.34, 0.3) * share
    }
    // Two short steps are steadier than one long one when frames are slow.
    for (let k = 0; k < 2; k++) {
      const h = dt / 2
      pitch.step(clamp(push * 0.016, -0.28, 0.18), h)
      roll.step(clamp(-turning * speed * 0.011, -0.24, 0.24), h)
      dip.step(clamp(push * 0.0035 - falling * 0.004, -0.075, 0.06), h) // sinks as he brakes, then bobs back up
      trail.step(clamp(speed * 0.022 + push * 0.015, -0.7, 0.6), h)
      wideArms.step(clamp(speed * 0.012 + Math.abs(turning) * 0.03 - falling * 0.03, -0.1, 0.4), h)
      whipX.step(clamp(-push * 0.03 - speed * 0.02 + falling * 0.03, -0.75, 0.75), h)
      whipZ.step(clamp(turning * 0.09 + turning * speed * 0.012, -0.7, 0.7), h)
      lookX.step(tx, h); lookY.step(ty, h)
    }
    const swing = clamp(turning * 0.05, -0.25, 0.25)
    bend('root', pitch.at, 0, roll.at)
    bend('head', lookX.at - pitch.at * 0.5, lookY.at, -roll.at * 0.6 - lookY.at * 0.08)
    bend('antenna', whipX.at, 0, whipZ.at)
    bend('armL', trail.at + swing, 0, wideArms.at)
    bend('armR', trail.at - swing, 0, -wideArms.at)
    if (root.position.y !== high.wrote) high.base = root.position.y
    root.position.y = high.wrote = Math.max(high.base + dip.at, 0.78)
  }
}
