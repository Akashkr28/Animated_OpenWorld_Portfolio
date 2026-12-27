import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from './environment'
import { player } from '../player/playerState'
import { distToRiver, heightAt, mulberry32, nearWalkway, slopeAt } from './heightfield'
import { boulder } from '../zones/Yard'

// Pebbles and shells the tide has left along the beaches. Winter's drifts cover them.
const dummy = new THREE.Object3D(), color = new THREE.Color()

// A cockle: a fan of ribs, domed, and drawn in to its hinge.
function cockle() {
  const p = [], index = [], RIBS = 18, ROWS = 5
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= RIBS; i++) {
    const v = j / ROWS, a = (i / RIBS - 0.5) * 2.5, r = v ** 0.8 * (1 + 0.03 * Math.cos(i * Math.PI)), dome = Math.sin(v * Math.PI * 0.86 + 0.25) * 0.36 * Math.cos(a * 0.8)
    p.push(Math.sin(a) * r, dome + 0.035 * Math.cos(i * Math.PI) * v, Math.cos(a) * r - 0.4)
  }
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < RIBS; i++) { const a = j * (RIBS + 1) + i, b = a + RIBS + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
// A whelk: a turret of swelling whorls, lying on its side.
function whelk() {
  const profile = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return new THREE.Vector2((1 - t) ** 0.85 * 0.42 * (0.82 + 0.18 * Math.abs(Math.sin(t * 16))) + 0.004, t * 1.7) })
  return new THREE.LatheGeometry([new THREE.Vector2(0.02, -0.28), new THREE.Vector2(0.22, -0.16), ...profile], 8).rotateX(Math.PI / 2 - 0.12).translate(0, 0.22, -0.6)
}
const SHELLS = ['#f2dcc4', '#e9b99c', '#f5ece0', '#d99a86', '#cdb79c'], STONES = ['#8f8a8c', '#b3aaa0', '#6f6c74', '#c9beac', '#9c8a7a']

function place(count, seed, low, high, size) {
  const rand = mulberry32(seed), out = []
  for (let k = 0; k < 60000 && out.length < count; k++) {
    const x = (rand() - 0.5) * 460, z = (rand() - 0.5) * 460, y = heightAt(x, z)
    if (y < low || y > high || slopeAt(x, z) > 0.5 || nearWalkway(x, z).gap < 0.3 || distToRiver(x, z) < 0.8) continue
    // They gather in drifts, as the water sorts them.
    for (let m = 1 + Math.floor(rand() ** 2 * 6); m > 0 && out.length < count; m--) {
      const px = x + (rand() - 0.5) * 1.5, pz = z + (rand() - 0.5) * 1.5, py = heightAt(px, pz)
      if (py > low && py < high) out.push({ x: px, y: py, z: pz, size: size[0] + rand() ** 2 * size[1], turn: rand() * 6.28, tip: rand(), pick: Math.floor(rand() * 5) })
    }
  }
  return out
}

// The coast in slices, so only the stretch near the visitor is ever drawn.
const SLICES = 14, NEAR = 70
function slices(items) {
  const out = Array.from({ length: SLICES }, () => [])
  for (const q of items) out[Math.floor(((Math.atan2(q.z, q.x) / 6.28319 + 1) % 1) * SLICES)].push(q)
  return out.filter((s) => s.length)
}

function Scattered({ geometry, items, colors, rough, sunk = 0 }) {
  const mesh = useRef()
  useFrame(() => { mesh.current.visible = items.some((q, i) => i % 7 === 0 && Math.abs(q.x - player.position.x) < NEAR && Math.abs(q.z - player.position.z) < NEAR) })
  useLayoutEffect(() => {
    items.forEach((q, i) => {
      dummy.position.set(q.x, q.y + q.size * (0.02 - sunk), q.z)
      dummy.rotation.set((q.tip - 0.5) * 0.7, q.turn, (q.tip * 7 % 1 - 0.5) * 0.7)
      dummy.scale.setScalar(q.size)
      dummy.updateMatrix()
      mesh.current.setMatrixAt(i, dummy.matrix)
      mesh.current.setColorAt(i, color.set(colors[q.pick]))
    })
    mesh.current.instanceMatrix.needsUpdate = mesh.current.instanceColor.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [items, colors, sunk])
  return (
    <instancedMesh ref={mesh} args={[geometry, null, items.length]} receiveShadow>
      <meshStandardMaterial roughness={rough} side={THREE.DoubleSide} />
    </instancedMesh>
  )
}

export default function Beach({ detail }) {
  const group = useRef()
  const parts = useMemo(() => ({
    pebble: boulder(71, 1), cockle: cockle(), whelk: whelk(),
    pebbles: slices(place(detail ? 4200 : 1400, 41, 0.06, 0.62, [0.035, 0.13])), cockles: slices(place(detail ? 1500 : 500, 43, 0.12, 0.5, [0.045, 0.055])), whelks: slices(place(detail ? 500 : 180, 47, 0.12, 0.5, [0.045, 0.05])),
  }), [detail])
  useEffect(() => () => [parts.pebble, parts.cockle, parts.whelk].forEach((g) => g.dispose()), [parts])
  useFrame(() => { group.current.visible = env.seasonMix.winter < 0.5 })
  return (
    <group ref={group}>
      {parts.pebbles.map((items, i) => <Scattered key={i} geometry={parts.pebble} items={items} colors={STONES} rough={0.75} sunk={0.12} />)}
      {parts.cockles.map((items, i) => <Scattered key={i} geometry={parts.cockle} items={items} colors={SHELLS} rough={0.45} />)}
      {parts.whelks.map((items, i) => <Scattered key={i} geometry={parts.whelk} items={items} colors={SHELLS} rough={0.4} />)}
    </group>
  )
}
