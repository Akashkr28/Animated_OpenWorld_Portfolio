import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mulberry32 } from './heightfield'
import { world } from './uniforms'
import { env } from './environment'

const BIRDS = 10
const dummy = new THREE.Object3D()

function birdGeometry() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.75, 0, -0.1, 0, 0, 0.26, 0, 0, -0.2,
    0.75, 0, -0.1, 0, 0, -0.2, 0, 0, 0.26,
  ], 3))
  g.computeVertexNormals()
  return g
}

function birdMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: '#2b2547', side: THREE.DoubleSide, fog: false })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = world.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y += abs(position.x) * sin(uTime * 8.0 + instanceMatrix[3].x) * 0.65;`)
  }
  return m
}

export default function SkyLife() {
  const birds = useRef()
  const flock = useMemo(() => {
    const rand = mulberry32(5)
    return Array.from({ length: BIRDS }, () => ({
      offset: rand() * 0.7, radius: 34 + rand() * 12, height: 19 + rand() * 6, speed: 0.1 + rand() * 0.015,
    }))
  }, [])
  const geometries = useMemo(() => ({
    bird: birdGeometry(),
  }), [])
  const materials = useMemo(() => ({
    bird: birdMaterial(),
  }), [])

  useFrame(() => {
    const t = world.uTime.value
    birds.current.visible = env.night < 0.6 && env.rain < 0.4
    flock.forEach((b, i) => {
      const a = t * b.speed + b.offset
      const wobble = Math.sin(t * 0.3 + i) * 3
      dummy.position.set(Math.cos(a) * (b.radius + wobble), b.height + Math.sin(t * 0.5 + i) * 0.8, -6 + Math.sin(a) * (b.radius + wobble))
      dummy.rotation.set(0, -a + Math.PI, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      birds.current.setMatrixAt(i, dummy.matrix)
    })
    birds.current.instanceMatrix.needsUpdate = true
  })

  return (
    <>
      <instancedMesh ref={birds} args={[geometries.bird, materials.bird, BIRDS]} frustumCulled={false} />
    </>
  )
}
