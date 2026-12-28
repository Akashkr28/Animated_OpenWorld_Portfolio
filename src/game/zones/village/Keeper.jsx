import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { character } from '../../player/characterConfig'
import { paintRobot } from '../../player/paint'
import { player } from '../../player/playerState'
import { flames, jetUniforms } from '../../player/thrust'
import { heightAt } from '../../world/heightfield'
import { NOT_REFLECTED } from '../../world/mirror'
import { coverDepth } from '../../world/snowCover'
import { useGameStore } from '../../../store/useGameStore'
import { KIT } from './kit'

// Whoever looks after a building: the visitor's own robot in other colours, wearing whatever the config gives him. He
// hovers by the door, turns to anyone who comes close and waves, once each time they arrive.
const NOTICES = 7, FORGETS = 10, WAVES = 2.7, FADE = 0.3
const turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
const euler = new THREE.Euler(), extra = new THREE.Quaternion()

export default function Keeper({ home }) {
  const { scene, animations } = useGLTF(character.url), { keeper, stands, turn } = home
  const group = useRef(), state = useRef({ yaw: turn, seen: false, waving: 0, clip: null })
  const him = useMemo(() => {
    const body = clone(scene), paint = paintRobot(null, keeper), kitPaint = paintRobot(null), extras = [], joints = {}
    // The original may already have snow on his head and flames under him. Those are his.
    const strip = []
    body.traverse((o) => { if ((o.isMesh || o.isPoints) && !o.isSkinnedMesh) strip.push(o) })
    strip.forEach((o) => o.removeFromParent())
    body.traverse((o) => {
      if (!o.isSkinnedMesh) return
      if (!o.material.isMeshBasicMaterial) o.material = paint
      o.castShadow = o.receiveShadow = true
      o.frustumCulled = false
      o.layers.set(NOT_REFLECTED)
    })
    for (const name of keeper.wears) {
      const kit = KIT[name], mesh = new THREE.Mesh(kit.build(), kitPaint)
      if (kit.at) mesh.position.set(...kit.at)
      if (kit.turn) mesh.rotation.set(...kit.turn)
      mesh.castShadow = true
      mesh.layers.set(NOT_REFLECTED)
      body.getObjectByName(kit.joint).add(mesh)
      if (kit.arm) joints[kit.joint] = { bone: body.getObjectByName(kit.joint), by: kit.arm, base: new THREE.Quaternion(), wrote: new THREE.Quaternion(9, 9, 9, 9) }
      extras.push(mesh.geometry)
    }
    // His own jets, just enough to hover on.
    const uniforms = { ...jetUniforms, uPower: { value: 0.6 }, uDrag: { value: new THREE.Vector3() }, uFloor: { value: 0 } }, [fire, burn] = flames(uniforms), jets = new THREE.Mesh(fire, burn)
    jets.renderOrder = 3; jets.frustumCulled = false; jets.layers.set(NOT_REFLECTED)
    body.getObjectByName('root').add(jets)
    const mixer = new THREE.AnimationMixer(body), clips = Object.fromEntries(['idle', 'wave'].map((k) => [k, mixer.clipAction(animations.find((c) => c.name === character.clips[k]))]))
    return { body, mixer, clips, joints: Object.values(joints), uniforms, throttle: body.getObjectByName('thrust'), dispose: () => { mixer.stopAllAction(); [paint, kitPaint, fire, burn, ...extras].forEach((p) => p.dispose()) } }
  }, [scene, animations, keeper])
  useEffect(() => him.dispose, [him])

  const y = heightAt(stands.x, stands.z)
  useFrame((_, rawDt) => {
    const dt = Math.min(Math.max(rawDt, 0), 0.1), s = state.current, dx = player.position.x - stands.x, dz = player.position.z - stands.z, far = Math.hypot(dx, dz)
    // Beyond where he can be made out, he costs nothing.
    group.current.visible = far < 90
    if (!group.current.visible) return
    const { panel } = useGameStore.getState(), talking = panel?.type === 'talk' && panel.id === home.id
    if (far < NOTICES && !s.seen) { s.seen = true; s.waving = WAVES }
    if (far > FORGETS) s.seen = false
    if (talking) s.waving = 0
    s.waving -= dt
    // Ready with a wave only once he's mostly facing you.
    const goal = far < FORGETS && s.seen ? Math.atan2(dx, dz) : turn, off = turnTo(s.yaw, goal)
    s.yaw += off * (1 - Math.exp(-dt * 4.2))
    const next = s.waving > 0 && Math.abs(off) < 0.7 ? him.clips.wave : him.clips.idle
    if (next !== s.clip) { s.clip?.fadeOut(FADE); next.reset().fadeIn(FADE).play(); s.clip = next }
    him.mixer.update(dt)
    for (const j of him.joints) {
      if (!j.bone.quaternion.equals(j.wrote)) j.base.copy(j.bone.quaternion)
      j.bone.quaternion.copy(j.base).premultiply(extra.setFromEuler(euler.set(...j.by)))
      j.wrote.copy(j.bone.quaternion)
    }
    const deep = coverDepth(stands.x, stands.z, y) * 0.9
    group.current.position.y = y + deep
    group.current.rotation.y = s.yaw
    him.uniforms.uPower.value = him.throttle.scale.y
    him.uniforms.uFloor.value = y + deep
  })
  return (
    <>
      <group ref={group} position={[stands.x, y, stands.z]} scale={character.scale}><primitive object={him.body} /></group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[0.9, 0.42]} position={[stands.x, y + 0.9, stands.z]} /></RigidBody>
    </>
  )
}
