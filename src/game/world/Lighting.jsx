import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import SkyLight from './SkyLight'
import { world } from './uniforms'
import { env, updateEnvironment } from './environment'
import { flicker, LAMPS } from './lamps'
import { camera, player } from '../player/playerState'
import { arrival } from '../Arrival'
import { thrust } from '../player/thrust'
import { prefersReducedMotion } from '../../lib/device'

const THRUST = 1.15 // the jets' glow on the ground
const INDOOR_LAMP = 5

const SHADOW_REACH = 38 // metres of shadow around the player, each way
const SHADOW_MAP = 3072
const TEXEL = (SHADOW_REACH * 2) / SHADOW_MAP
const SUN_DISTANCE = 90
// With the environment map on, most of the sky fill comes from it and the hemisphere only tops it up.
const FILL_FROM_SKY = 0.75

const INDOOR_SUN = 0.35 // the wall facing the camera is hidden indoors, so the sun would flood in
const INDOOR_FILL = 0.75

const JET = new THREE.Color('#4fdcff'), LAMP = new THREE.Color('#a9dcff')
const UP = new THREE.Vector3(0, 1, 0)
const right = new THREE.Vector3(), above = new THREE.Vector3(), moved = new THREE.Vector3()
const anchor = new THREE.Vector3(), centre = new THREE.Vector3()

// Moves the shadow area with the player in whole shadow-map pixels, measured across the light.
// Any other step makes shadow edges crawl as you walk. Steps count from a nearby anchor, because
// from far away the turning sun alone would shift them.
function followPlayer(light, dir) {
  right.crossVectors(UP, dir).normalize()
  above.crossVectors(dir, right)
  moved.subVectors(player.position, anchor)
  const step = (axis) => Math.round(moved.dot(axis) / TEXEL) * TEXEL
  centre.copy(anchor).addScaledVector(right, step(right)).addScaledVector(above, step(above)).addScaledVector(dir, moved.dot(dir))
  if (moved.lengthSq() > 64) anchor.copy(centre)
  light.target.position.copy(centre)
  light.position.copy(centre).addScaledVector(dir, SUN_DISTANCE)
  light.target.updateMatrixWorld()
}

// The three lanterns nearest the visitor also shine for real, on everything and with highlights. Each
// fades to nothing as it drops out of the three, so nobody sees them change hands.
const REAL = 3, order = LAMPS.map((lamp) => ({ lamp, d: 0 }))
function LampLights() {
  const lights = useRef([])
  useFrame(() => {
    const at = player.position
    for (const o of order) o.d = Math.hypot(o.lamp.head[0] - at.x, o.lamp.head[2] - at.z)
    order.sort((a, b) => a.d - b.d)
    const next = Math.min(order[REAL].d, 30)
    lights.current.forEach((light, i) => {
      const { lamp, d } = order[i], share = 1 - THREE.MathUtils.smoothstep(d, next * 0.6, next)
      // A little out from the flame, or the post beside it would burn white.
      light.position.set(lamp.head[0] + lamp.dir[0] * 0.4, lamp.head[1] - 0.25, lamp.head[2] + lamp.dir[1] * 0.4)
      light.intensity = player.indoors ? 0 : env.dark * share * lamp.power * (lamp.real ?? 1) * 3.2 * flicker(lamp.head[0], lamp.head[2], world.uTime.value)
    })
  })
  return Array.from({ length: REAL }, (_, i) => <pointLight key={i} ref={(l) => { lights.current[i] = l }} color="#ff8526" intensity={0} distance={10} decay={2} />)
}

export default function Lighting({ shadows, skyLight }) {
  const sun = useRef()
  const hemi = useRef()
  const lantern = useRef()
  const scene = useThree((s) => s.scene)
  const reduced = useRef(prefersReducedMotion())
  const inside = useRef(0)
  const frame = useRef(0)

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    if (!reduced.current) world.uTime.value += dt
    updateEnvironment(dt)

    scene.fog.color.copy(world.uHorizon.value)
    scene.fog.near = world.uFogNear.value
    scene.fog.far = world.uFogFar.value

    inside.current += ((player.indoors ? 1 : 0) - inside.current) * Math.min(1, dt * 5)
    const sunHere = THREE.MathUtils.lerp(1, INDOOR_SUN, inside.current)
    const fillHere = env.skyI * THREE.MathUtils.lerp(1, INDOOR_FILL, inside.current)

    const light = sun.current
    light.color.copy(env.light.color)
    light.intensity = env.light.intensity * sunHere
    // Full strength in clear weather: the sky fill is what keeps shade readable.
    light.shadow.intensity = (1 - Math.max(0, env.cloud - 0.15) * 0.8) * (env.sun.y > 0.02 ? env.sunUp : 1)
    hemi.current.color.copy(env.sky)
    hemi.current.groundColor.copy(env.ground)
    hemi.current.intensity = fillHere * (skyLight ? 1 - FILL_FROM_SKY : 1) + env.flash * 3
    scene.environmentIntensity = (fillHere * FILL_FROM_SKY) / Math.PI + env.flash * 0.3 // same scale as the hemisphere

    followPlayer(light, env.light.dir)
    // Redrawing the whole forest into the shadow map is costly, and soft edges hide a skipped frame.
    light.shadow.needsUpdate = frame.current++ % 2 === 0

    // The robot's jets light the ground just under him, brighter with speed and out when he sleeps.
    // Indoors the same light moves up beside him instead, because the room's walls hide the sky.
    const jets = lantern.current, at = player.position
    if (player.indoors) {
      jets.position.set(at.x + Math.sin(camera.yaw) * 1.6, at.y + 2.2, at.z + Math.cos(camera.yaw) * 1.6)
      jets.color.copy(LAMP)
      jets.distance = 20
      jets.intensity = env.dark * INDOOR_LAMP
    } else {
      const flutter = 1 + Math.sin(world.uTime.value * 23) * 0.05 + Math.sin(world.uTime.value * 37) * 0.04
      // From well up inside him: near the ground it would burn a white spot there and light him from below.
      jets.position.set(at.x, at.y + arrival.offset.y + player.raise + 0.85, at.z)
      jets.color.copy(JET)
      jets.distance = 4.6
      jets.intensity = player.sleeping ? 0 : THRUST * flutter * (0.1 + env.dark * 0.9) * (0.55 + thrust.power * 0.45)
    }
  })

  return (
    <>
      {skyLight && <SkyLight />}
      {shadows && <LampLights />}
      <fog attach="fog" args={['#ffe6c7', 42, 400]} />
      <hemisphereLight ref={hemi} />
      <pointLight ref={lantern} color="#a9dcff" distance={7} decay={2} />
      <directionalLight
        ref={sun}
        castShadow={shadows}
        shadow-autoUpdate={false}
        shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
        shadow-radius={2.4}
        shadow-camera-left={-SHADOW_REACH}
        shadow-camera-right={SHADOW_REACH}
        shadow-camera-top={SHADOW_REACH}
        shadow-camera-bottom={-SHADOW_REACH}
        shadow-camera-near={1}
        shadow-camera-far={190}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  )
}
