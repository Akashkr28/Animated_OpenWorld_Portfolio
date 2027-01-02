import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../../world/environment'
import { world } from '../../world/uniforms'
import { timber } from '../cabin/materials'

// What moves at the tailor's. The glass slides down the board to each rewritten line in turn: the one the original backs
// up gets a tick, and the made-up one is struck out in red. The scissors over the street swing in the wind.
const ROUND = 11, { smoothstep } = THREE.MathUtils
// When the glass leaves for each line, when it's made up its mind, and when everything is wiped for another go.
const LEAVES = [0, 2.1, 5], DECIDES = [3.4, 6.3], WIPES = 10.2

export default function Checking({ parts }) {
  const { checking: c, scissors } = parts, lens = useRef(), tick = useRef(), cross = useRef(), strike = useRef(), swing = useRef()
  const made = useMemo(() => ({
    marks: new THREE.MeshStandardMaterial({ map: parts.sign.texture, transparent: true, depthWrite: false, roughness: 0.7, emissive: '#ffffff', emissiveMap: parts.sign.texture, emissiveIntensity: 0.3 }),
    pane: new THREE.MeshStandardMaterial({ color: '#dfeffb', transparent: true, opacity: 0.22, roughness: 0.08, depthWrite: false }), disc: new THREE.CircleGeometry(0.128, 32),
    ink: new THREE.MeshStandardMaterial({ color: c.red, roughness: 0.8, emissive: c.red, emissiveIntensity: 0.2 }), line: new THREE.PlaneGeometry(1, 0.018).translate(0.5, 0, 0),
  }), [parts, c])
  useEffect(() => () => [made.marks, made.pane, made.disc, made.ink, made.line, c.glass, c.tick, c.cross, scissors.geometry].forEach((p) => p.dispose()), [made, c, scissors])
  useFrame(() => {
    const now = world.uTime.value, t = now % ROUND, gone = smoothstep(t, WIPES, WIPES + 0.5), home = smoothstep(t, WIPES, ROUND)
    const y = c.rows[0] + (c.rows[1] - c.rows[0]) * smoothstep(t, LEAVES[1], LEAVES[1] + 0.8) + (c.rows[2] - c.rows[1]) * smoothstep(t, LEAVES[2], LEAVES[2] + 0.8)
    lens.current.position.y = y + (c.rows[0] - y) * home
    // A stamp lands a touch too big, then settles.
    const stamp = (at) => { const k = smoothstep(t, at, at + 0.22); return Math.max(0.001, k * (1 + 0.35 * (1 - smoothstep(t, at + 0.16, at + 0.42))) * (1 - gone)) }
    tick.current.scale.setScalar(stamp(DECIDES[0]))
    cross.current.scale.setScalar(stamp(DECIDES[1]))
    strike.current.scale.x = Math.max(0.001, smoothstep(t, DECIDES[1] + 0.3, DECIDES[1] + 1.1) * (1 - gone)) * (c.struck + 0.03)
    made.marks.emissiveIntensity = 0.34 + env.dark * 0.28
    made.ink.emissiveIntensity = 0.2 + env.dark * 0.35
    const wind = 0.02 + env.wind * 0.05 + env.gale * 0.16
    swing.current.rotation.set(Math.sin(now * 1.7) * wind, 0, Math.sin(now * 1.15 + 1) * wind * 0.55)
  })
  const markX = c.left + 0.56, beside = 0.063 // next to each line's own label
  return (
    <>
      <mesh ref={swing} geometry={scissors.geometry} material={timber} position={scissors.at} scale={scissors.size} castShadow receiveShadow />
      <group position={c.at} rotation-y={c.turn}>
        <group ref={lens} position={[c.right - 0.39, c.rows[0], 0.105]}>
          <mesh geometry={c.glass} material={timber} castShadow />
          <mesh geometry={made.disc} material={made.pane} renderOrder={3} />
        </group>
        <mesh ref={tick} geometry={c.tick} material={made.marks} position={[markX, c.rows[1] + beside, 0.022]} renderOrder={1} />
        <mesh ref={cross} geometry={c.cross} material={made.marks} position={[markX, c.rows[2] + beside, 0.022]} renderOrder={1} />
        <mesh ref={strike} geometry={made.line} material={made.ink} position={[c.left + 0.09, c.rows[2] - 0.045, 0.021]} />
      </group>
    </>
  )
}
