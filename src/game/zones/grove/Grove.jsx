import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { GLOW_REACH, lampUniforms } from '../../world/lamps'
import { GROVE, groveStones } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { world } from '../../world/uniforms'
import { snow } from '../cabin/materials'
import { rockMaterial } from '../Yard'
import { crystalGeometry, crystalMaterial } from './crystal'
import { stoneSkin } from './skin'
import { buildStones } from './stones'

const FLOAT = 1.75, NEAR = [2.2, 5] // how high the crystal hangs, and how close the robot wakes a stone
const SHINE = new THREE.Color('#a9dcff') // what its light looks like on the grass. The violet alone would turn green black
const DAY = new THREE.Color('#8fe3f2'), NIGHT = new THREE.Color('#b9a6ff')

export default function Grove() {
  const y = heightAt(GROVE.x, GROVE.z), crystal = useRef(), winter = useRef()
  const { stones, colliders, skin, gem, glass } = useMemo(() => {
    const { parts, colliders } = buildStones()
    return { stones: parts, colliders, skin: stoneSkin(), gem: crystalGeometry(), glass: crystalMaterial() }
  }, [])
  useEffect(() => () => {
    lampUniforms.uGrove.value.w = 0;
    [...Object.values(stones), skin, skin.userData.signs, gem, glass].forEach((it) => it.dispose())
  }, [stones, skin, gem, glass])

  useFrame((_, dt) => {
    const t = world.uTime.value, { awake } = skin.userData, at = player.position, u = glass.uniforms, spin = t * 0.22
    winter.current.visible = env.seasonMix.winter > 0.02
    for (const { i, x, z } of groveStones) {
      const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(at.x - x, at.z - z), ...NEAR), goal = Math.max(env.dark * 0.6, near * (0.55 + env.dark * 0.45))
      awake[i] += (goal - awake[i]) * (1 - Math.exp(-2.2 * Math.max(0, dt)))
    }
    crystal.current.rotation.y = spin
    crystal.current.position.y = FLOAT + Math.sin(t * 0.7) * 0.05
    const tint = u.uTint.value.lerpColors(DAY, NIGHT, env.night)
    u.uSpin.value.set(Math.cos(spin), Math.sin(spin))
    u.uLight.value = 0.18 + env.dark * 0.82
    u.uSun.value.copy(env.light.dir)
    u.uSunlight.value = Math.min(1, env.light.intensity) * (1 - env.cloud * 0.7)
    // Shares its light with the temple's altar, whichever is near.
    const far = Math.hypot(at.x - GROVE.x, at.z - GROVE.z)
    if (far > GLOW_REACH[1]) return
    lampUniforms.uGroveTint.value.copy(tint).lerp(SHINE, 0.65)
    lampUniforms.uGrove.value.set(GROVE.x, y + crystal.current.position.y, GROVE.z, (0.3 + env.dark * 1.8) * (1 - env.seasonMix.winter * 0.62) * (0.95 + Math.sin(t * 1.3) * 0.05) * (1 - THREE.MathUtils.smoothstep(far, ...GLOW_REACH)))
  })

  return (
    <>
      <group position={[GROVE.x, 0, GROVE.z]}>
        <mesh geometry={stones.stones} material={skin} castShadow receiveShadow />
        <mesh geometry={stones.pebbles} material={rockMaterial} castShadow receiveShadow />
        <mesh ref={winter} geometry={stones.snow} material={snow} receiveShadow />
      </group>
      <group position={[GROVE.x, y, GROVE.z]}>
        <mesh ref={crystal} scale={0.8} geometry={gem} material={glass} layers={NOT_REFLECTED} />
      </group>
      <RigidBody type="fixed" colliders={false}>
        {colliders.map(({ round, box, at, turn }) => (round
          ? <CylinderCollider key={at.join()} args={round} position={at} />
          : <CuboidCollider key={at.join()} args={box} position={at} rotation={[0, turn, 0]} />))}
      </RigidBody>
    </>
  )
}
