import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { env } from '../world/environment'
import { NOT_REFLECTED } from '../world/mirror'
import { snow } from '../zones/cabin/materials'
import { bumps, drape, Snow } from '../zones/cabin/snow'
import { player } from './playerState'

// The snow that settles on the robot's head in winter. It rises out of the shell as it builds, indoors it melts,
// and it's shaken thinner by running. Measured from the head joint. The numbers are the skull's, from build-character.mjs.
const HEAD = { x: 0.47, y: 0.385, z: 0.425, up: 0.3 }, DEEP = 0.075

function cap() {
  const s = new Snow(), n = bumps(2011)
  drape(s, {
    columns: 26, rows: 26, depth: 0.052, seed: 2012,
    place: (u, w) => {
      // A square laid out as a disc, with a wandering edge that comes down a little further behind.
      const a = u * 2 - 1, x = a * Math.sqrt(1 - (w * w) / 2), z = w * Math.sqrt(1 - (a * a) / 2), t = Math.atan2(z, x)
      const reach = 0.6 + (n(Math.cos(t) * 1.7 + 5, Math.sin(t) * 1.7 + 5) - 0.5) * 0.34 + (n(Math.cos(t) * 4 + 9, Math.sin(t) * 4 + 9) - 0.5) * 0.13, px = x * reach, pz = z * reach - 0.05
      const point = new THREE.Vector3(px * HEAD.x, HEAD.up + HEAD.y * Math.sqrt(Math.max(0, 1 - px * px - pz * pz)), pz * HEAD.z)
      return { point, up: new THREE.Vector3(px / HEAD.x, Math.sqrt(Math.max(0.05, 1 - px * px - pz * pz)) / HEAD.y, pz / HEAD.z).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.4).normalize(), uv: [point.x * 2, point.z * 2] }
    },
  })
  const g = s.geometry(), thick = g.attributes.aThick
  for (let i = 0; i < thick.count; i++) thick.setX(i, thick.getX(i) * 3.2) // so light a dusting would glow blue
  return g
}

export const settled = { amount: -1 } // 0 to 1, or below 0 before the first frame
export default function HeadSnow({ scene }) {
  const mesh = useMemo(() => { const m = new THREE.Mesh(cap(), snow); m.layers.set(NOT_REFLECTED); m.receiveShadow = true; m.frustumCulled = false; return m }, [])
  useEffect(() => {
    const head = scene.getObjectByName('head')
    head.add(mesh)
    return () => { head.remove(mesh); mesh.geometry.dispose() }
  }, [scene, mesh])
  useFrame((_, rawDt) => {
    const dt = Math.min(Math.max(rawDt, 0), 0.1), winter = env.seasonMix.winter
    const most = player.indoors ? 0 : winter * (0.72 + env.rain * 0.28) * (player.speed > 5 ? 0.6 : 1)
    if (settled.amount < 0) settled.amount = most
    settled.amount += THREE.MathUtils.clamp(most - settled.amount, -dt / 9, dt / 26) // half a minute to settle, less to melt
    mesh.visible = settled.amount > 0.04
    mesh.position.y = -(1 - settled.amount) * DEEP
  })
  return null
}
