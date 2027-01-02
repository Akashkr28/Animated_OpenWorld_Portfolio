import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three'
import { camera as cameraState, player, seeThrough } from './playerState'
import { arrival } from '../Arrival'
import { heightAt } from '../world/heightfield'
import { homes, HOUSE, insideHouse } from '../world/layout'
import { life } from '../zones/cabin/life'
import { coverDepth } from '../world/snowCover'
import { summit } from '../world/summit'
import { world as shared } from '../world/uniforms'
import { useGameStore } from '../../store/useGameStore'
import { prefersReducedMotion } from '../../lib/device'

const HEAD = 1.45
const MIN_DIST = 3.2
const MAX_DIST = 12
const PITCH_MIN = 0.08
const PITCH_MAX = 1.05
// Indoors it comes in low and close behind him. It's a ball, not a point, so it can't put a corner of the view through a wall,
// and where a wall leaves it no room it climbs toward the ceiling and looks down instead. Furniture doesn't stop it: that fades
// (HouseInterior.jsx). It looks over one shoulder, or he'd stand in front of whatever he's facing.
const INDOOR = { head: 1.22, reach: 3.35, pitch: 0.26, shoulder: 0.5, ball: 0.24, climbs: [0.4, 0.56, 0.74, 0.92], turns: [0.5, -0.5, 1, -1, 1.5, -1.5] }
// A lens of 50 degrees from top to bottom, but never more than 68 across, past which whatever is at the sides looks stretched.
const OUTDOOR_FOV = 52, INDOOR_FOV = 50, WIDEST = (68 * Math.PI) / 180
const indoorFov = (aspect) => Math.min(INDOOR_FOV, (2 * Math.atan(Math.tan(WIDEST / 2) / aspect) * 180) / Math.PI)
// What he can stop and use, as [x, z] in the room. The camera comes round a little, so he isn't in front of it.
const USES = { about: [-3.28, 1], certificate: [-3.7, -1.5], shelf: [0, 3] }, ROUND = 0.56
const MOST_X = HOUSE.halfW - 0.45, MOST_Z = HOUSE.halfD - 0.45
const NO_TURN = { x: 0, y: 0, z: 0, w: 1 }
const lookAt = new THREE.Vector3()
const scratch = new THREE.Vector3(), from = new THREE.Vector3() // `from` is the point it turns about: the robot, or indoors just beside him

export default function FollowCamera() {
  const { rapier, world } = useRapier()
  const three = useThree((s) => s.camera)
  const dom = useThree((s) => s.gl.domElement)
  const orbit = useRef({ pitch: 0.34, zoom: 7.6, dist: 7.6, indoor: 0, tilt: 0.34, still: 0, shown: false, aside: 0, talk: 0, side: 0, dragging: false, lastX: 0, lastY: 0, id: null, touchedAt: -10 })
  const focus = useRef(new THREE.Vector3())
  const started = useRef(false)
  const reduced = useRef(prefersReducedMotion())
  const ball = useMemo(() => new rapier.Ball(INDOOR.ball), [rapier])

  useEffect(() => {
    const o = orbit.current
    const down = (e) => {
      if (o.id !== null) return
      o.id = e.pointerId
      o.dragging = true
      o.lastX = e.clientX
      o.lastY = e.clientY
    }
    const move = (e) => {
      if (e.pointerId !== o.id) return
      cameraState.yaw -= (e.clientX - o.lastX) * 0.0055
      o.pitch = THREE.MathUtils.clamp(o.pitch + (e.clientY - o.lastY) * 0.0035, PITCH_MIN, PITCH_MAX)
      o.lastX = e.clientX
      o.lastY = e.clientY
    }
    const up = (e) => {
      if (e.pointerId !== o.id) return
      o.id = null
      o.dragging = false
    }
    const wheel = (e) => {
      e.preventDefault()
      o.zoom = THREE.MathUtils.clamp(o.zoom + e.deltaY * 0.008, MIN_DIST, MAX_DIST)
    }
    dom.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    dom.addEventListener('wheel', wheel, { passive: false })
    return () => {
      dom.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      dom.removeEventListener('wheel', wheel)
    }
  }, [dom])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const o = orbit.current
    const { x, y, z } = player.position
    const paused = !!useGameStore.getState().panel

    if (!started.current) {
      focus.current.set(x, y + HEAD, z)
      started.current = true
    }

    // Swings gently behind the direction of travel. sin() leaves straight-back movement alone.
    const blend = reduced.current ? 1 : 1 - Math.exp(-5 * dt)
    o.indoor += ((player.indoors ? 1 : 0) - o.indoor) * blend
    if (!reduced.current && !o.dragging && !paused && player.speed > 1) {
      const behind = player.yaw + Math.PI
      const side = Math.sin(behind - cameraState.yaw)
      cameraState.yaw += side * 0.75 * dt * Math.min(1, player.speed / 4)
    }

    const follow = reduced.current ? 1 : 1 - Math.exp(-7 * dt)
    // Through a door or across the map in one step, it goes along at once rather than flying through what's between.
    const jumped = Math.hypot(x - focus.current.x, z - focus.current.z) > 3
    if (jumped) { focus.current.set(x, y + HEAD, z); o.dist = Math.min(o.dist, player.indoors ? 1.2 : o.dist); if (player.indoors) o.indoor = 1 }
    focus.current.x += (x - focus.current.x) * follow
    focus.current.z += (z - focus.current.z) * follow
    focus.current.y += (y + player.raise * 0.8 + THREE.MathUtils.lerp(HEAD, INDOOR.head, o.indoor) - focus.current.y) * (reduced.current ? 1 : 1 - Math.exp(-4.5 * dt))

    const solid = (c) => !seeThrough.has(c.handle)
    let allowed, tilt = o.pitch
    if (player.indoors) {
      const tall = three.aspect < 0.8 ? 1.22 : 1, reach = INDOOR.reach * tall * THREE.MathUtils.clamp(o.zoom / 7.6, 0.7, 1.2)
      // The doorway is open to a collider, but once the door has swung to, it's a wall like the rest.
      const shut = life.door < 0.9, wall = HOUSE.x + HOUSE.halfW - 0.25 - INDOOR.ball
      const clear = (from, d, far) => {
        const hit = world.castShape(from, NO_TURN, d, ball, 0, far, true, undefined, undefined, undefined, player.body, solid), room = hit ? Math.max(0, hit.time_of_impact ?? hit.timeOfImpact ?? hit.toi) : far
        return shut && d.x > 0.01 ? Math.max(0, Math.min(room, (wall - from.x) / d.x)) : room
      }
      // Out to one side first, as far as there's space and only when he isn't talking or turning in, then back from there.
      const wants = player.sleeping ? 0 : INDOOR.shoulder * (three.aspect < 0.8 ? 0.45 : 1), sx = Math.cos(cameraState.yaw), sz = -Math.sin(cameraState.yaw)
      const aside = Math.max(0, Math.min(wants, clear(focus.current, { x: sx, y: 0, z: sz }, wants)))
      o.aside += (aside - o.aside) * (1 - Math.exp(-4 * dt))
      o.aside = Math.min(o.aside, aside + 0.02)
      from.set(focus.current.x + sx * o.aside, focus.current.y, focus.current.z + sz * o.aside)
      const free = (yaw, pitch) => {
        const c = Math.cos(pitch)
        return clear(from, { x: Math.sin(yaw) * c, y: Math.sin(pitch), z: Math.cos(yaw) * c }, reach)
      }
      // The visitor's own tilt still counts, measured from where it rests outdoors.
      const rest = THREE.MathUtils.clamp(INDOOR.pitch + (o.pitch - 0.34), 0.05, 1.2)
      allowed = free(cameraState.yaw, rest)
      tilt = rest
      if (allowed < reach * 0.82) for (const climb of INDOOR.climbs) {
        if (climb <= rest) continue
        const room = free(cameraState.yaw, climb)
        if (room - (climb - rest) * 0.95 > allowed - (tilt - rest) * 0.95) { allowed = room; tilt = climb }
      }
      // Backed right up against a wall and standing still, it comes round to whichever side has space.
      o.still = player.speed < 0.4 && !o.dragging && !paused ? o.still + dt : 0
      const use = USES[useGameStore.getState().nearby?.id]
      if (o.dragging || player.speed > 0.4) o.shown = o.dragging
      if (use && o.still > 0.3 && !o.shown && !reduced.current) {
        const ahead = Math.atan2(x - HOUSE.x - use[0], z - HOUSE.z - use[1]), right = free(ahead + ROUND, rest), left = free(ahead - ROUND, rest) - 0.4, goal = ahead + (right >= left ? ROUND : -ROUND)
        const off = Math.atan2(Math.sin(goal - cameraState.yaw), Math.cos(goal - cameraState.yaw))
        cameraState.yaw += off * (1 - Math.exp(-2.6 * dt))
      } else if (o.still > 0.5 && !o.shown && allowed < 1.9 && !reduced.current) {
        let best = allowed + 0.5, turn = 0
        for (const t of INDOOR.turns) { const room = free(cameraState.yaw + t, rest) - Math.abs(t) * 0.3; if (room > best) { best = room; turn = t } }
        cameraState.yaw += Math.sign(turn) * Math.min(1.1 * dt, Math.abs(turn))
      }
      allowed = Math.max(0.75, allowed)
      o.clear = clear
    } else {
      o.aside *= Math.exp(-6 * dt)
      from.set(focus.current.x + Math.cos(cameraState.yaw) * o.aside, focus.current.y, focus.current.z - Math.sin(cameraState.yaw) * o.aside)
      // Shortens the boom when something solid sits between the character and the camera.
      const reach = o.zoom + summit.here * 2.4, c = Math.cos(o.pitch) // stands back on the summit, to take in the view
      allowed = reach
      const ray = new rapier.Ray(focus.current, { x: Math.sin(cameraState.yaw) * c, y: Math.sin(o.pitch), z: Math.cos(cameraState.yaw) * c })
      const hit = world.castRay(ray, reach + 0.4, true, undefined, undefined, undefined, player.body, solid)
      if (hit) allowed = Math.max(1.1, (hit.timeOfImpact ?? hit.toi) - 0.35)
    }
    o.tilt += (tilt - o.tilt) * (player.indoors && !reduced.current ? 1 - Math.exp(-5 * dt) : o.indoor > 0.02 && !reduced.current ? 1 - Math.exp(-8 * dt) : 1)
    const cp = Math.cos(o.tilt)
    const dirX = Math.sin(cameraState.yaw) * cp
    const dirY = Math.sin(o.tilt)
    const dirZ = Math.cos(cameraState.yaw) * cp
    // While the tilt is still on its way, what matters is the room there is along the line it's on now.
    if (player.indoors) {
      allowed = Math.max(0.6, o.clear(from, { x: dirX, y: dirY, z: dirZ }, allowed))
      o.dist = Math.min(o.dist, allowed)
    }

    const rate = allowed < o.dist ? 22 : 3
    o.dist += (allowed - o.dist) * (1 - Math.exp(-rate * dt))

    shared.uFocus.value = o.dist

    let cx = from.x + dirX * o.dist, cz = from.z + dirZ * o.dist
    // And whatever else happens, it stays off the boards.
    if (player.indoors) { cz = HOUSE.z + THREE.MathUtils.clamp(cz - HOUSE.z, -MOST_Z, MOST_Z); cx = Math.max(HOUSE.x - MOST_X, life.door < 0.9 ? Math.min(cx, HOUSE.x + MOST_X) : cx) }
    const cy = Math.max(focus.current.y + dirY * o.dist, Math.max(heightAt(cx, cz) + coverDepth(cx, cz, heightAt(cx, cz)), 0) + 0.45)
    three.position.set(cx, cy, cz)
    lookAt.copy(from)
    cameraState.inside = insideHouse(cx, cz) && cy < heightAt(HOUSE.x, HOUSE.z) + 3.6
    const fov = THREE.MathUtils.lerp(OUTDOOR_FOV, indoorFov(three.aspect), o.indoor)
    if (Math.abs(three.fov - fov) > 0.02) { three.fov = fov; three.updateProjectionMatrix() }
    // In conversation it moves round beside the two of them, and low in the frame there's room left for the words.
    const { panel } = useGameStore.getState(), other = panel?.type === 'talk' ? homes.find((h) => h.id === panel.id)?.stands : null
    o.talk += ((other ? 1 : 0) - o.talk) * (reduced.current ? 1 : 1 - Math.exp(-(other ? 3.4 : 5) * dt))
    if (other) {
      const mx = (x + other.x) / 2, mz = (z + other.z) / 2, l = Math.hypot(other.x - x, other.z - z) || 1, ax = (other.z - z) / l, az = -(other.x - x) / l
      if (!o.side) {
        // Whichever side has more room, and if both have plenty, the one that's nearer to where it is.
        const room = (s) => { const h = world.castRay(new rapier.Ray({ x: mx, y: y + 1.6, z: mz }, { x: ax * s, y: 0.12, z: az * s }), 6, true, undefined, undefined, undefined, player.body); return Math.min(5.2, h ? (h.timeOfImpact ?? h.toi) - 0.3 : 6) }
        const nearer = Math.sign((cx - mx) * ax + (cz - mz) * az) || 1
        o.side = room(nearer) > 4.2 || room(nearer) >= room(-nearer) ? nearer : -nearer
        o.back = Math.max(2.2, room(o.side))
      }
      const tall = three.aspect < 0.8 ? 1.25 : 1, back = Math.min(o.back, 4.6 * tall)
      // A little toward the visitor's side, so it's the keeper's face that's turned to the lens.
      o.at = [mx + ax * o.side * back - ((other.x - x) / l) * back * 0.5, y + 1.75, mz + az * o.side * back - ((other.z - z) / l) * back * 0.5]
      o.to = [mx, y + (three.aspect < 0.8 ? 0.35 : 0.55), mz]
    } else if (o.talk < 0.02) o.side = 0
    if (o.talk > 0.002 && o.at) { three.position.lerp(scratch.set(...o.at), o.talk); lookAt.lerp(scratch.set(...o.to), o.talk) }
    if (arrival.active) {
      three.position.lerp(arrival.camera, arrival.blend)
      lookAt.lerp(arrival.look, arrival.blend)
    }
    three.lookAt(lookAt)
  })

  return null
}
