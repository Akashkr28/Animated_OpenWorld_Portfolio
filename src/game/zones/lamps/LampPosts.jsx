import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { LAMP_POSTS, LAMPS, updateLamps } from '../../world/lamps'
import { NOT_REFLECTED } from '../../world/mirror'
import { snow, timber } from '../cabin/materials'
import { flame, flameGeometry, pane, paneGeometry, updateFlames } from './flame'
import { buildFarPost, buildLampFoot, buildLampPost, buildPiles } from './lampShape'

const NEAR = 38 // metres, inside which a lamp shows all its ironwork

const spin = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), LEAN = new THREE.Vector3()
// No two posts stand quite plumb.
const standing = LAMP_POSTS.map(({ x, z, floor, dir }, i) => {
  const tilt = i % 5 === 2 ? 0.022 : 0.009
  spin.setFromAxisAngle(LEAN.set(Math.cos(i * 2.4), 0, Math.sin(i * 2.4)), tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-dir[1], dir[0])))
  return new THREE.Matrix4().compose(new THREE.Vector3(x, floor, z), spin, new THREE.Vector3(1, 1, 1))
})
const onGround = standing.filter((_, i) => !LAMP_POSTS[i].deck)
// Flames and panes for every lantern, the ones on the two towers as well. A building in the village brings its own.
const heads = LAMPS.filter((l) => !l.own).map(({ head, dir, size }, i) => {
  if (!standing[i]) return new THREE.Matrix4().compose(new THREE.Vector3(...head), spin.setFromAxisAngle(UP, Math.atan2(-dir[1], dir[0])), new THREE.Vector3(size, size, size))
  const local = new THREE.Vector3(...head).sub(new THREE.Vector3(LAMP_POSTS[i].x, LAMP_POSTS[i].floor, LAMP_POSTS[i].z)).applyAxisAngle(UP, -Math.atan2(-dir[1], dir[0]))
  return standing[i].clone().multiply(new THREE.Matrix4().makeScale(size, size, size).setPosition(local))
})

export function Copies({ geometry, material, at, count = at.length, meshRef, ...rest }) {
  const own = useRef(), mesh = meshRef ?? own
  useLayoutEffect(() => {
    at.forEach((m, i) => mesh.current.setMatrixAt(i, m))
    mesh.current.instanceMatrix.needsUpdate = true
  }, [at, mesh])
  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} {...rest} />
}

export default function LampPosts() {
  const parts = useMemo(() => ({ post: buildLampPost(), far: buildFarPost(), foot: buildLampFoot(), piles: buildPiles(LAMP_POSTS.filter((p) => p.deck)) }), [])
  useEffect(() => () => [parts.post.solid, parts.post.snow, parts.far, parts.foot.solid, parts.foot.snow, parts.piles].forEach((g) => g.dispose()), [parts])
  const near = useRef(), far = useRef(), winter = useRef(), wait = useRef(0)

  useFrame((_, dt) => {
    updateLamps()
    updateFlames()
    winter.current.visible = env.seasonMix.winter > 0.02
    if ((wait.current -= dt) > 0) return
    wait.current = 0.35
    let a = 0, b = 0
    LAMP_POSTS.forEach(({ x, z }, i) => {
      if (Math.hypot(x - player.position.x, z - player.position.z) < NEAR) near.current.setMatrixAt(a++, standing[i])
      else far.current.setMatrixAt(b++, standing[i])
    })
    near.current.count = a
    far.current.count = b
    near.current.instanceMatrix.needsUpdate = far.current.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <Copies meshRef={near} geometry={parts.post.solid} material={timber} at={standing} castShadow receiveShadow />
      <Copies meshRef={far} geometry={parts.far} material={timber} at={standing} />
      <Copies geometry={parts.foot.solid} material={timber} at={onGround} receiveShadow />
      <mesh geometry={parts.piles} material={timber} castShadow receiveShadow />
      <group ref={winter}>
        <Copies geometry={parts.post.snow} material={snow} at={standing} receiveShadow />
        <Copies geometry={parts.foot.snow} material={snow} at={onGround} receiveShadow />
      </group>
      <Copies geometry={flameGeometry} material={flame} at={heads} renderOrder={3} />
      <Copies geometry={paneGeometry} material={pane} at={heads} renderOrder={4} layers={NOT_REFLECTED} />
      <RigidBody type="fixed" colliders={false}>
        {LAMP_POSTS.map(({ x, z, floor }, i) => <CylinderCollider key={i} args={[1.45, 0.14]} position={[x, floor + 1.45, z]} />)}
      </RigidBody>
    </>
  )
}
