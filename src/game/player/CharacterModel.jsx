import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useAnimations, useGLTF } from '@react-three/drei'
import Greeting from './Greeting'
import { character } from './characterConfig'
import { player } from './playerState'
import { arrival } from '../Arrival'
import { env } from '../world/environment'
import { life } from '../zones/cabin/life'
import { HOUSE } from '../world/layout'
import { dryUnder } from '../world/rain'
import { heightAt } from '../world/heightfield'
import { NOT_REFLECTED } from '../world/mirror'
import { prefersReducedMotion } from '../../lib/device'
import HeadSnow from './HeadSnow'
import { createMotion } from './motion'
import { glassVisor, paintRobot, skin } from './paint'
import Thrusters from './Thrusters'

const FADE = 0.22
const WALK_SPEED = 3.8
const RUN_SPEED = 7.2

const houseY = heightAt(HOUSE.x, HOUSE.z)
const MIDDLE = new THREE.Matrix4().makeTranslation(0, 0.9, 0) // where the `root` joint is at rest, from build-character.mjs

export default function CharacterModel() {
  const group = useRef()
  const { scene, animations } = useGLTF(character.url)
  const { actions } = useAnimations(animations, group)
  const current = useRef(null)

  useEffect(() => {
    scene.traverse((o) => {
      if (o.isSkinnedMesh) { // his own parts, and not the snow and flames hung on them
        o.castShadow = true
        o.receiveShadow = true
        o.layers.set(NOT_REFLECTED)
        skin.uRestAt.value.copy(MIDDLE).multiply(o.skeleton.boneInverses[o.skeleton.bones.findIndex((b) => b.name === 'root')])
        if (o.material.isMeshStandardMaterial && !o.material.userData.painted) {
          o.material = paintRobot(o.material)
          o.material.userData.painted = true
        }
        o.frustumCulled = false
        // His eyes, core and jets are unlit. Kept just under white, so their shape survives and only a soft bloom shows.
        if (o.material.isMeshBasicMaterial && !o.material.userData.boosted) {
          o.material.color.multiplyScalar(1.02)
          o.material.userData.boosted = true
          glassVisor(o.material)
        }
      }
    })
  }, [scene])

  const move = useMemo(() => createMotion(scene), [scene])
  const calm = useMemo(prefersReducedMotion, [])
  useFrame((_, dt) => {
    skin.uPorch.value.set(HOUSE.x + life.lamp.x, houseY + life.lamp.y, HOUSE.z + life.lamp.z, player.indoors ? 0 : life.lampPower * env.dark * 2.6)
    skin.uInside.value.copy(player.position).y += 0.85 + player.raise
    if (arrival.active) skin.uInside.value.add(arrival.offset)
    skin.uHome.value = player.indoors ? 1 : 0
    skin.uFill.value = env.dark * (player.indoors ? 0 : 0.11)
    // Rain wets him quickly and he dries slowly, sooner by the stove.
    const rained = player.indoors || dryUnder(player.position.x, player.position.z) ? 0 : Math.min(1, env.rain * 1.5) * (1 - env.seasonMix.winter), { uBeads, uChill } = skin
    uBeads.value += (rained - uBeads.value) * (1 - Math.exp(-dt * (rained > uBeads.value ? 0.6 : player.indoors ? 0.3 : 0.09)))
    uChill.value += ((player.indoors ? 0 : env.seasonMix.winter) - uChill.value) * (1 - Math.exp(-dt * 0.35))
    // Runs after the clips: asleep, his eyes stay shut.
    if (player.sleeping) scene.getObjectByName('eyesOpen')?.scale.set(1, 0.08, 1)
    move(dt, calm || player.sleeping || arrival.active)

    const next = actions[character.clips[player.anim]] ?? actions[character.clips.idle]
    if (!next) return
    if (current.current !== next) {
      current.current?.fadeOut(FADE)
      next.reset().fadeIn(FADE).play()
      current.current = next
    }
    // Keeps stride in step with ground speed so feet don't slide.
    if (player.anim === 'walk') next.timeScale = Math.max(0.6, player.speed / WALK_SPEED)
    else if (player.anim === 'run') next.timeScale = Math.max(0.7, player.speed / RUN_SPEED)
    else next.timeScale = 1
  })

  return (
    <group ref={group} scale={character.scale} rotation-y={character.rotationY}>
      <primitive object={scene} />
      <Thrusters scene={scene} />
      <HeadSnow scene={scene} />
      <Greeting />
    </group>
  )
}

useGLTF.preload(character.url)
