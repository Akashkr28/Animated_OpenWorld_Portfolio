import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { player } from '../../player/playerState'
import { env } from '../../world/environment'
import { shaped } from '../../world/glow'
import { heightAt } from '../../world/heightfield'
import { GLOW_REACH, lampUniforms } from '../../world/lamps'
import { world } from '../../world/uniforms'

// The factory's signal light. Green for a while, then amber, then red, and round again. After dark it lights the yard,
// through the same shared light as the grove's crystal and the temple's altar, which are both far away.
const LAMPS = [['#36e07a', 6.5], ['#ffb021', 2.4], ['#ff3b30', 4.2]] // from the bottom up, and how many seconds each is lit
const AROUND = LAMPS.reduce((sum, [, t]) => sum + t, 0)

export default function Signal({ parts, home }) {
  const { at, gap, r } = parts.signal, shine = useRef([0, 0, 0]), colour = useMemo(() => LAMPS.map(([hex]) => new THREE.Color(hex)), [])
  const [lens, skins] = useMemo(() => [new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.42), LAMPS.map(() => shaped(new THREE.MeshBasicMaterial()))], [r])
  useEffect(() => () => { lampUniforms.uGrove.value.w = 0; lens.dispose(); skins.forEach((m) => m.dispose()) }, [lens, skins])
  useFrame((_, dt) => {
    let t = world.uTime.value % AROUND, lit = 0
    while (t > LAMPS[lit][1]) t -= LAMPS[lit++][1]
    const u = lampUniforms, far = Math.hypot(player.position.x - home.x, player.position.z - home.z), near = far < GLOW_REACH[1]
    if (near) u.uGroveTint.value.setRGB(0, 0, 0)
    skins.forEach((m, i) => {
      // Lamps warm up and die away, they don't snap.
      const s = shine.current
      s[i] += ((i === lit ? 1 : 0) - s[i]) * (1 - Math.exp(-Math.min(Math.max(dt, 0), 0.1) * 11))
      m.color.copy(colour[i]).multiplyScalar(0.13 + s[i] * 0.85)
      if (near) { u.uGroveTint.value.r += colour[i].r * s[i]; u.uGroveTint.value.g += colour[i].g * s[i]; u.uGroveTint.value.b += colour[i].b * s[i] }
    })
    if (!near) return
    const [x, z] = home.at(at[0], at[2] + 0.5)
    u.uGrove.value.set(x, heightAt(home.x, home.z) + at[1] + (lit - 1) * gap, z, env.dark * 0.95 * (1 - THREE.MathUtils.smoothstep(far, ...GLOW_REACH)))
  })
  return skins.map((m, i) => <mesh key={i} geometry={lens} material={m} position={[at[0], at[1] + (i - 1) * gap, at[2]]} />)
}
