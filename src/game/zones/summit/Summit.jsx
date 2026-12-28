import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { isTouchDevice } from '../../../lib/device'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { heightAt } from '../../world/heightfield'
import { NOT_REFLECTED } from '../../world/mirror'
import { summit } from '../../world/summit'
import Flag from '../bridges/Flag'
import { snow } from '../cabin/materials'
import { slab, SLABS } from '../falls/cliffShape'
import { cliffMaterial } from '../falls/rock'
import { stoneSkin } from '../grove/skin'
import { rockGeometries, rockMaterial } from '../Yard'
import { eagleGeometry, eagleMaterial, eagleUniforms } from './eagle'
import { buildCairn, buildDrifts, pebble, placeRocks, TOP } from './place'
import { grains, spindriftUniforms, veils } from './spindrift'

const dummy = new THREE.Object3D(), color = new THREE.Color()

function Many({ geometry, material, items, ...rest }) {
  const mesh = useRef()
  const shape = useMemo(() => geometry.clone().setAttribute('aLevel', new THREE.InstancedBufferAttribute(new Float32Array(items.length), 1)), [geometry, items])
  useLayoutEffect(() => {
    items.forEach((q, i) => {
      if (q.matrix) mesh.current.setMatrixAt(i, q.matrix)
      else {
        dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(q.tilt, q.rot, q.tilt * 0.6); dummy.scale.setScalar(q.scale); dummy.updateMatrix()
        mesh.current.setMatrixAt(i, dummy.matrix)
      }
      mesh.current.setColorAt(i, color.setScalar(q.tone ?? q.tint))
    })
    mesh.current.instanceMatrix.needsUpdate = mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [items])
  useEffect(() => () => shape.dispose(), [shape])
  return items.length > 0 && <instancedMesh ref={mesh} args={[shape, material, items.length]} receiveShadow {...rest} />
}

// An eagle that comes over now and then, circles the summit on the rising air, and goes on its way.
const ROUND = 74, STAYS = 40 // seconds from one visit to the next, and how long each lasts
function Eagle() {
  const bird = useRef(), parts = useMemo(() => [eagleGeometry(), eagleMaterial()], [])
  useEffect(() => () => parts.forEach((p) => p.dispose()), [parts])
  if (import.meta.env.DEV) window.__eagle = bird // for checking how it flies
  const ground = heightAt(TOP.x, TOP.z), clock = useRef(ROUND - 9), at = useMemo(() => [new THREE.Vector3(), new THREE.Vector3()], [])
  useFrame((_, dt) => {
    const near = player.position.y > 20 && !player.indoors
    if (near) clock.current += Math.min(Math.max(0, dt), 0.1)
    const t = clock.current % ROUND, visit = Math.floor(clock.current / ROUND)
    bird.current.visible = near && t < STAYS && env.night < 0.5 && env.rain < 0.35 && env.fog < 0.6
    if (!bird.current.visible) return
    const place = (s, out) => {
      const edge = Math.max(0, 1 - s / 11) ** 2 + Math.max(0, (s - STAYS + 11) / 11) ** 2, a = s * 0.33 + visit * 2.1, r = 17 + Math.sin(s * 0.21) * 4 + edge * 120
      return out.set(TOP.x + Math.cos(a) * r, ground + 7.5 + Math.sin(s * 0.27 + visit) * 2.2 + edge * 22, TOP.z + Math.sin(a) * r)
    }
    place(t, at[0]); place(t + 0.08, at[1])
    bird.current.position.copy(at[0])
    bird.current.lookAt(at[1])
    bird.current.rotateZ(0.42)
    const beats = THREE.MathUtils.smoothstep(Math.sin(t * 0.55 + 2), 0.72, 0.9)
    eagleUniforms.uBeat.value += (beats - eagleUniforms.uBeat.value) * Math.min(1, dt * 3)
  })
  return <mesh ref={bird} geometry={parts[0]} material={parts[1]} scale={1.15} frustumCulled={false} castShadow />
}

function Spindrift() {
  const group = useRef(), few = isTouchDevice()
  const parts = useMemo(() => [veils(few ? 60 : 150), grains(few ? 500 : 1500)], [few])
  useEffect(() => () => parts.flat().forEach((p) => p.dispose()), [parts])
  useFrame(({ camera, gl }) => {
    group.current.visible = summit.here > 0.02
    spindriftUniforms.uCenter.value.copy(player.position)
    spindriftUniforms.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
  })
  return (
    <group ref={group}>
      <mesh geometry={parts[0][0]} material={parts[0][1]} frustumCulled={false} renderOrder={4} layers={NOT_REFLECTED} />
      <points geometry={parts[1][0]} material={parts[1][1]} frustumCulled={false} renderOrder={5} layers={NOT_REFLECTED} />
    </group>
  )
}

export default function Summit() {
  const y = heightAt(TOP.x, TOP.z)
  const parts = useMemo(() => {
    const rocks = placeRocks()
    return { cairn: buildCairn(), rocks, drifts: buildDrifts(rocks.drifts), skin: stoneSkin({ color: '#9a9186', moss: -0.12 }), slabs: Array.from({ length: SLABS }, (_, i) => slab(1850 + i * 9, 2)), pebble: pebble(), boulders: rockGeometries.map((_, k) => rocks.boulders.filter((_, i) => i % 3 === k)) }
  }, [])
  useEffect(() => () => [parts.cairn.stones, parts.drifts, parts.skin, parts.skin.userData.signs, parts.pebble, ...parts.slabs].forEach((p) => p.dispose()), [parts])
  // Only drawn near enough to be more than a speck. The mountain's own colouring carries on from there.
  const small = useRef()
  useFrame(({ camera }) => { small.current.visible = Math.hypot(camera.position.x - TOP.x, camera.position.z - TOP.z) < 75 })
  return (
    <>
      <mesh geometry={parts.cairn.stones} material={parts.skin} castShadow receiveShadow />
      {parts.slabs.map((g, i) => <Many key={i} geometry={g} material={cliffMaterial} items={parts.rocks.ledges[i]} castShadow />)}
      {rockGeometries.map((g, i) => <Many key={i} geometry={g} material={rockMaterial} items={parts.boulders[i]} castShadow />)}
      <group ref={small}>
        <Many geometry={parts.pebble} material={rockMaterial} items={parts.rocks.gravel} />
        <mesh geometry={parts.drifts} material={snow} receiveShadow />
      </group>
      <Flag position={[TOP.x + 1.9, heightAt(TOP.x + 1.9, TOP.z + 0.9), TOP.z + 0.9]} wind={() => summit.wind} />
      <Eagle />
      <Spindrift />
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[parts.cairn.high / 2, 1.05]} position={[TOP.x, y + parts.cairn.high / 2, TOP.z]} />
        {parts.rocks.solid.map(({ at, half, turn }) => <CuboidCollider key={at.join()} args={half} position={at} rotation={[0, turn, 0]} />)}
        {parts.rocks.boulders.map((b, i) => b.scale > 0.42 && <BallCollider key={i} args={[b.scale * 0.8]} position={[b.x, b.y, b.z]} />)}
      </RigidBody>
    </>
  )
}
