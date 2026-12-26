import { useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import SkyLight from './SkyLight'
import { world } from './uniforms'
import { env, updateEnvironment } from './environment'
import { camera, player } from '../player/playerState'
import { arrival } from '../Arrival'
import { prefersReducedMotion } from '../../lib/device'

const THRUST = 2.1 // the jets' glow on the ground
const INDOOR_LAMP = 5

const SHADOW_REACH = 44 // metres of shadow around the player, each way
const SHADOW_MAP = 2048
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
      jets.position.set(at.x, at.y + arrival.offset.y + player.raise + 0.5, at.z)
      jets.color.copy(JET)
      jets.distance = 7
      jets.intensity = player.sleeping ? 0 : THRUST * flutter * (0.12 + env.dark * 0.88) * (1 + Math.min(1, player.speed / 7) * 0.5)
    }
  })

  return (
    <>
      {skyLight && <SkyLight />}
      <fog attach="fog" args={['#ffe6c7', 42, 400]} />
      <hemisphereLight ref={hemi} />
      <pointLight ref={lantern} color="#a9dcff" distance={7} decay={2} />
      <directionalLight
        ref={sun}
        castShadow={shadows}
        shadow-autoUpdate={false}
        shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
        shadow-radius={1.9}
        shadow-camera-left={-SHADOW_REACH}
        shadow-camera-right={SHADOW_REACH}
        shadow-camera-top={SHADOW_REACH}
        shadow-camera-bottom={-SHADOW_REACH}
        shadow-camera-near={1}
        shadow-camera-far={190}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
      />
    </>
  )
}
