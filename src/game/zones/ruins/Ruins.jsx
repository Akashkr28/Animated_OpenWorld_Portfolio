import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { player } from '../../player/playerState'
import { altar } from '../../world/altar'
import { env } from '../../world/environment'
import { GLOW_REACH, lampUniforms } from '../../world/lamps'
import { RUINS } from '../../world/layout'
import { NOT_REFLECTED } from '../../world/mirror'
import { world } from '../../world/uniforms'
import { ice, snow, timber } from '../cabin/materials'
import { stoneSkin } from '../grove/skin'
import { flame, flameGeometry } from '../lamps/flame'
import { buildIvy, leafGeometry, leafMaterial } from './ivy'
import { buildTemple } from './temple'

const FIRE = new THREE.Color('#ffbe82'), NEAR = [2.2, 5.5]
// The altar's own sign: a flame held in open hands, with the sun above. Drawn like the grove's, and as made up.
const SIGN = (c) => {
  c.moveTo(128, 96); c.bezierCurveTo(178, 150, 176, 216, 128, 232); c.bezierCurveTo(80, 216, 78, 150, 128, 96)
  c.moveTo(128, 158); c.bezierCurveTo(146, 180, 144, 206, 128, 212); c.bezierCurveTo(112, 206, 110, 180, 128, 158)
  c.moveTo(36, 176); c.bezierCurveTo(40, 262, 96, 286, 128, 288); c.bezierCurveTo(160, 286, 216, 262, 220, 176)
  c.moveTo(62, 176); c.bezierCurveTo(68, 238, 104, 258, 128, 260); c.bezierCurveTo(152, 258, 188, 238, 194, 176)
  for (const a of [-0.9, -0.45, 0.45, 0.9]) { c.moveTo(128 + Math.sin(a) * 82, 168 - Math.cos(a) * 82); c.lineTo(128 + Math.sin(a) * 108, 168 - Math.cos(a) * 108) }
}

export default function Ruins() {
  const winter = useRef(), icicles = useRef(), ivy = useRef(), fire = useRef()
  const { temple, plants, leaf, green, skin } = useMemo(() => {
    const temple = buildTemple(), plants = buildIvy(), leaf = leafGeometry()
    leaf.setAttribute('aLeaf', new THREE.InstancedBufferAttribute(Float32Array.from(plants.leaves.flatMap((l) => [l.tone, l.free])), 2))
    return { temple, plants, leaf, green: leafMaterial(), skin: stoneSkin({ signs: [SIGN], color: '#b5aa94', built: true, glow: ['vec3(1.0, 0.62, 0.2)', 'vec3(0.6, 0.2, 0.03)'] }) }
  }, [])
  useLayoutEffect(() => {
    plants.leaves.forEach((l, i) => ivy.current.setMatrixAt(i, l.m))
    ivy.current.instanceMatrix.needsUpdate = true
    ivy.current.computeBoundingSphere()
  }, [plants])
  useEffect(() => () => {
    lampUniforms.uGrove.value.w = 0;
    [temple.stone, temple.snow, temple.ice, plants.stems, leaf, green, skin, skin.userData.signs].forEach((it) => it.dispose())
  }, [temple, plants, leaf, green, skin])

  const { bowl } = temple
  useFrame((_, dt) => {
    const t = world.uTime.value, at = player.position, { awake } = skin.userData, ease = 1 - Math.exp(-2.2 * Math.max(0, dt))
    winter.current.visible = icicles.current.visible = env.seasonMix.winter > 0.02
    altar.heat += ((altar.lit ? 1 : 0) - altar.heat) * ease
    fire.current.visible = altar.heat > 0.02
    fire.current.scale.setScalar(3.1 * altar.heat)
    const near = 1 - THREE.MathUtils.smoothstep(Math.hypot(at.x - RUINS.x - RUINS.altar.x, at.z - RUINS.z - RUINS.altar.z), ...NEAR)
    awake[0] += (Math.max(env.dark * 0.45, near * 0.6, altar.heat * 0.95) - awake[0]) * ease
    // Shares its light with the grove's crystal, whichever is near.
    const far = Math.hypot(at.x - RUINS.x, at.z - RUINS.z)
    if (far > GLOW_REACH[1]) return
    const flicker = 0.92 + Math.sin(t * 7.9) * 0.04 + Math.sin(t * 13.3 + 1) * 0.04
    lampUniforms.uGroveTint.value.copy(FIRE)
    lampUniforms.uGrove.value.set(RUINS.x + bowl.x, bowl.y + 0.45, RUINS.z + bowl.z, altar.heat * flicker * (0.35 + env.dark * 1.45) * (1 - env.seasonMix.winter * 0.45) * (1 - THREE.MathUtils.smoothstep(far, ...GLOW_REACH)))
  })

  return (
    <>
      <group position={[RUINS.x, 0, RUINS.z]}>
        <mesh geometry={temple.stone} material={skin} castShadow receiveShadow />
        <mesh geometry={plants.stems} material={timber} receiveShadow />
        <instancedMesh ref={ivy} args={[leaf, green, plants.leaves.length]} castShadow receiveShadow />
        <mesh ref={winter} geometry={temple.snow} material={snow} receiveShadow />
        <mesh ref={icicles} geometry={temple.ice} material={ice} layers={NOT_REFLECTED} />
        <group ref={fire} position={bowl}>
          {[[0, 0, 1], [0.022, 0.012, 0.72], [-0.024, -0.008, 0.8]].map(([x, z, s]) => <mesh key={s} position={[x, 0.08 * s, z]} scale={s} geometry={flameGeometry} material={flame} renderOrder={3} frustumCulled={false} />)}
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}>
        {temple.colliders.map(({ round, box, at: [x, y, z], turn }, i) => (round
          ? <CylinderCollider key={i} args={round} position={[x + RUINS.x, y, z + RUINS.z]} />
          : <CuboidCollider key={i} args={box} position={[x + RUINS.x, y, z + RUINS.z]} rotation={[0, turn, 0]} />))}
      </RigidBody>
    </>
  )
}
