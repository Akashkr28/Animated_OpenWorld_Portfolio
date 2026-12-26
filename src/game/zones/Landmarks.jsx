import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CylinderCollider, RigidBody } from '@react-three/rapier'
import * as THREE from 'three'
import { heightAt, TRAIL_LAMPS, WALKWAYS } from '../world/heightfield'
import { landmark } from '../world/layout'
import { env } from '../world/environment'
import { world } from '../world/uniforms'
import { bulb } from '../world/glow'
import Campsite from './camp/Campsite'
import Boat from './bridges/Boat'
import Flag from './bridges/Flag'
import Walkway from './bridges/Walkway'
import { frames } from './bridges/frame'

const dummy = new THREE.Object3D()
const STONE = '#9a95a8'
const WOOD = '#7a5038'

const at = (id) => { const l = landmark(id); return [l.x, heightAt(l.x, l.z), l.z] }

function Instanced({ items, color, children, castShadow = true, material }) {
  const mesh = useRef()
  useLayoutEffect(() => {
    items.forEach((m, i) => mesh.current.setMatrixAt(i, m))
    mesh.current.instanceMatrix.needsUpdate = true
  }, [items])
  return (
    <instancedMesh ref={mesh} args={[null, null, items.length]} castShadow={castShadow} frustumCulled={false}>
      {children}
      {material ? <primitive object={material} attach="material" /> : <meshStandardMaterial roughness={0.85} color={color} flatShading />}
    </instancedMesh>
  )
}

function Windmill() {
  const [x, y, z] = at('windmill')
  const rotor = useRef()
  useFrame((_, dt) => { rotor.current.rotation.z -= dt * (0.25 + env.wind * 3.4) })
  return (
    <>
      <group position={[x, y, z]} rotation-y={-0.5}>
        <mesh position-y={4.2} castShadow>
          <cylinderGeometry args={[1.7, 2.8, 8.4, 8]} />
          <meshStandardMaterial roughness={0.85} color="#fff1dc" flatShading />
        </mesh>
        <mesh position-y={9.3} castShadow>
          <coneGeometry args={[2.2, 2, 8]} />
          <meshStandardMaterial roughness={0.85} color="#2e2c5c" flatShading />
        </mesh>
        <mesh position={[0, 1.2, 2.75]}>
          <boxGeometry args={[1.2, 2.4, 0.2]} />
          <meshStandardMaterial roughness={0.85} color="#7a5038" />
        </mesh>
        <group ref={rotor} position={[0, 8, 2.2]}>
          <mesh rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.28, 0.28, 0.7, 8]} />
            <meshStandardMaterial roughness={0.85} color={WOOD} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <group key={i} rotation-z={(i * Math.PI) / 2}>
              <mesh position-y={2.8} castShadow>
                <boxGeometry args={[0.16, 5.6, 0.1]} />
                <meshStandardMaterial roughness={0.85} color={WOOD} />
              </mesh>
              <mesh position={[0.46, 3.4, 0]} castShadow>
                <boxGeometry args={[0.92, 3.8, 0.04]} />
                <meshStandardMaterial roughness={0.85} color="#ffc27a" side={THREE.DoubleSide} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[4.2, 2.7]} position={[x, y + 4.2, z]} />
      </RigidBody>
    </>
  )
}

function Grove() {
  const [x, y, z] = at('grove')
  const crystal = useRef()
  const stones = useMemo(() => Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2
    return [x + Math.cos(a) * 6.5, z + Math.sin(a) * 6.5, 1.9 + (i % 3) * 0.5, a]
  }), [x, z])
  useFrame(() => {
    crystal.current.rotation.y = world.uTime.value * 0.6
    crystal.current.material.color.set('#7ad7f0').lerp(new THREE.Color('#c8b6ff'), env.night)
  })
  return (
    <>
      {stones.map(([sx, sz, h, a], i) => (
        <mesh key={i} position={[sx, heightAt(sx, sz) + h / 2, sz]} rotation-y={-a} scale={[0.7, h, 0.5]} castShadow>
          <boxGeometry />
          <meshStandardMaterial roughness={0.85} color="#79808a" flatShading />
        </mesh>
      ))}
      <mesh ref={crystal} position={[x, y + 2, z]}>
        <octahedronGeometry args={[0.8, 0]} />
        <meshBasicMaterial />
      </mesh>
      <RigidBody type="fixed" colliders={false}>
        {stones.map(([sx, sz, h], i) => <CylinderCollider key={i} args={[h / 2, 0.5]} position={[sx, heightAt(sx, sz) + h / 2, sz]} />)}
      </RigidBody>
    </>
  )
}

function Ruins() {
  const [x, , z] = at('ruins')
  const columns = useMemo(() => [
    [-6, -5, 6], [-2, -6, 3.4], [2, -6, 6], [6, -5, 2.2], [-6, 3, 4.6], [6, 3, 6], [-2, 5, 1.6], [2.6, 5, 3],
  ].map(([cx, cz, h]) => [x + cx, z + cz, h]), [x, z])
  return (
    <>
      {columns.map(([cx, cz, h], i) => {
        const y = heightAt(cx, cz)
        return (
          <group key={i} position={[cx, y, cz]}>
            <mesh position-y={0.2}>
              <boxGeometry args={[1.5, 0.4, 1.5]} />
              <meshStandardMaterial roughness={0.85} color={STONE} />
            </mesh>
            <mesh position-y={h / 2 + 0.3} rotation-z={i % 3 === 1 ? 0.05 : 0} castShadow>
              <cylinderGeometry args={[0.46, 0.56, h, 8]} />
              <meshStandardMaterial roughness={0.85} color="#b4afbc" flatShading />
            </mesh>
          </group>
        )
      })}
      <mesh position={[x - 2, heightAt(x, z - 6) + 6.5, z - 6]} rotation-z={0.03} castShadow>
        <boxGeometry args={[10, 0.7, 1.3]} />
        <meshStandardMaterial roughness={0.85} color="#a7a2b0" flatShading />
      </mesh>
      <mesh position={[x + 1, heightAt(x + 1, z + 1) + 0.4, z + 1]} rotation={[0.1, 0.5, 0.2]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 4, 8]} />
        <meshStandardMaterial roughness={0.85} color="#b4afbc" flatShading />
      </mesh>
      <RigidBody type="fixed" colliders={false}>
        {columns.map(([cx, cz, h], i) => <CylinderCollider key={i} args={[h / 2 + 0.3, 0.72]} position={[cx, heightAt(cx, cz) + h / 2 + 0.3, cz]} />)}
      </RigidBody>
    </>
  )
}

function Summit() {
  const [x, y, z] = at('summit')
  const stones = [[0, 0.4, 0, 1.2], [0.1, 1.2, 0.1, 0.8], [-0.1, 1.8, 0, 0.55], [0, 2.25, 0, 0.36]]
  return (
    <>
      {stones.map(([sx, sy, sz, r], i) => (
        <mesh key={i} position={[x + sx, y + sy, z + sz]} rotation-y={i} scale={[r, r * 0.68, r]} castShadow>
          <dodecahedronGeometry />
          <meshStandardMaterial roughness={0.85} color={STONE} flatShading />
        </mesh>
      ))}
      <Flag position={[x + 1.6, y, z + 0.6]} />
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[1.3, 1.1]} position={[x, y + 1.3, z]} />
      </RigidBody>
    </>
  )
}

function Pier() {
  const pier = WALKWAYS[0]
  return (
    <>
      <Flag position={[pier.b.x - 1.2, pier.yb - 0.12, pier.b.z - 0.5]} color="#2a9d90" foot="deck" />
      <Boat x={pier.b.x + 3.6} z={pier.b.z - 6} />
    </>
  )
}

function Isle() {
  const [x, y, z] = at('isle')
  return (
    <>
      <group position={[x, y, z]}>
        <mesh position-y={0.3}>
          <cylinderGeometry args={[1.5, 1.8, 0.6, 6]} />
          <meshStandardMaterial roughness={0.85} color={STONE} flatShading />
        </mesh>
        <mesh position-y={2} castShadow>
          <cylinderGeometry args={[0.32, 0.5, 2.8, 6]} />
          <meshStandardMaterial roughness={0.85} color="#aca7b8" flatShading />
        </mesh>
        <mesh position-y={3.9}>
          <boxGeometry args={[1.3, 1.1, 1.3]} />
          <primitive object={bulb('#ffb95e')} attach="material" />
        </mesh>
        <mesh position-y={4.95} castShadow>
          <coneGeometry args={[1.5, 1, 4]} />
          <meshStandardMaterial roughness={0.85} color="#2e2c5c" flatShading />
        </mesh>
      </group>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[2.5, 1.5]} position={[x, y + 2.5, z]} />
      </RigidBody>
    </>
  )
}

function TrailLanterns() {
  const posts = useMemo(() => TRAIL_LAMPS.map(({ x, z, foot, top }) => {
    dummy.position.set(x, (foot + top) / 2, z)
    dummy.rotation.set(0, 0, 0, 'XYZ')
    dummy.scale.set(0.1, top - foot, 0.1)
    dummy.updateMatrix()
    return dummy.matrix.clone()
  }), [])
  const heads = useMemo(() => TRAIL_LAMPS.map(({ x, z, top }) => {
    dummy.position.set(x, top + 0.15, z)
    dummy.scale.setScalar(0.27)
    dummy.updateMatrix()
    return dummy.matrix.clone()
  }), [])
  return (
    <>
      <Instanced items={posts} color="#2e2c5c"><boxGeometry /></Instanced>
      <Instanced items={heads} material={bulb('#ffb45e')} castShadow={false}><boxGeometry /></Instanced>
      <RigidBody type="fixed" colliders={false}>
        {TRAIL_LAMPS.map(({ x, z, top }, i) => <CylinderCollider key={i} args={[1, 0.12]} position={[x, top - 0.9, z]} />)}
      </RigidBody>
    </>
  )
}

export default function Landmarks() {
  return (
    <>
      {frames.map((f) => <Walkway key={f.id} frame={f} />)}
      <Windmill />
      <Grove />
      <Ruins />
      <Campsite />
      <Summit />
      <Pier />
      <Isle />
      <TrailLanterns />
    </>
  )
}
