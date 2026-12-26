import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { HOUSE } from '../../world/layout'
import { fullCover } from '../../world/snowCover'
import { shaped } from '../../world/glow'
import { env } from '../../world/environment'
import { world } from '../../world/uniforms'
import { CHIMNEY, LANTERN, ROOF, W } from './cabin'
import { ground, snow, timber } from './materials'
import { life } from './life'

function softDot() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d'), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,.42)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(canvas)
}

// Swings from its hook, carrying its own small halo with it.
export function Lantern({ geometry }) {
  const hook = useRef()
  const halo = useRef()
  const flame = useMemo(() => shaped(new THREE.MeshBasicMaterial({ color: '#ffb95e' })), [])
  const texture = useMemo(softDot, [])
  useEffect(() => () => { flame.dispose(); texture.dispose() }, [flame, texture])

  useFrame(() => {
    hook.current.rotation.set(life.sway[0], 0, life.sway[1])
    flame.color.set('#ffb95e').multiplyScalar(0.65 + env.dark * life.lampPower * 0.2)
    halo.current.material.opacity = env.dark * (0.16 + life.greet * 0.16)
  })

  return (
    <group ref={hook} position={LANTERN.hook}>
      <mesh geometry={geometry} material={timber} castShadow />
      <mesh position-y={-LANTERN.drop} material={flame}>
        <cylinderGeometry args={[0.092, 0.092, 0.27, 6]} />
      </mesh>
      <sprite ref={halo} position-y={-LANTERN.drop} scale={1.7}>
        <spriteMaterial map={texture} color="#ffa84a" transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
    </group>
  )
}

export function GroundLight() {
  return (
    <mesh position={[W / 2 - 2.9, 0.008, 0]} rotation-x={-Math.PI / 2} material={ground} renderOrder={-1}>
      <planeGeometry args={[18, 19]} />
    </mesh>
  )
}

// Puffs that rise, swell and lean over with the wind. The motion is all in the shader.
const PUFFS = 22
const OVER_CHIMNEY = [CHIMNEY.x - 0.16, CHIMNEY.top + 0.46, CHIMNEY.z + 0.05]
// `size` scales each puff, and `amount` gives how thick the smoke is right now.
export function Smoke({ position = OVER_CHIMNEY, size = 1, amount = () => 0.4 + env.seasonMix.winter * 0.6 }) { // a smaller fire outside winter
  const mesh = useRef()
  const uniforms = useMemo(() => ({
    uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uNight: world.uNight, uFire: { value: 1 }, uAmount: { value: 1 }, uPixels: { value: 600 }, uSize: { value: size },
  }), [size])
  const { geometry, material } = useMemo(() => {
    const rand = mulberry32(7), g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PUFFS * 3), 3))
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(Array.from({ length: PUFFS }, (_, i) => [i / PUFFS, rand(), rand()]).flat(), 3))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime, uWind, uPixels, uSize;
        uniform vec2 uWindDir;
        attribute vec3 aSeed;
        varying float vLife, vSeed;
        void main() {
          float life = fract(uTime * 0.105 + aSeed.x);
          vLife = life;
          vSeed = aSeed.y;
          vec3 p = vec3(0.0, life * (4.6 - uWind * 1.9), 0.0);
          // Slow to catch the wind at first, then carried off with it.
          p.xz += uWindDir * life * life * (0.9 + uWind * 7.5);
          p.xz += vec2(sin(uTime * 0.5 + aSeed.y * 40.0 + life * 5.0), cos(uTime * 0.43 + aSeed.z * 40.0 + life * 4.0)) * life * 0.38;
          vec4 view = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = min((0.34 + life * 1.75 + aSeed.z * 0.25) * uSize * uPixels / max(-view.z, 0.5), 220.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight, uFire, uAmount;
        varying float vLife, vSeed;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q), a = atan(q.y, q.x);
          // A slightly lumpy edge, so puffs don't read as circles.
          r += (sin(a * 3.0 + vSeed * 20.0) + sin(a * 5.0 - vSeed * 33.0)) * 0.018;
          float puff = smoothstep(0.46, 0.1, r) * smoothstep(0.0, 0.07, vLife) * pow(1.0 - vLife, 1.35);
          vec3 color = mix(vec3(0.72, 0.74, 0.78), vec3(0.16, 0.2, 0.34), uNight);
          color += vec3(0.5, 0.2, 0.05) * uNight * uFire * pow(1.0 - vLife, 9.0);
          gl_FragColor = vec4(color, puff * 0.42 * uAmount);
          #include <colorspace_fragment>
        }`,
    })
    return { geometry: g, material: m }
  }, [uniforms])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame(({ camera, gl }) => {
    uniforms.uFire.value = life.fire
    uniforms.uAmount.value = amount()
    uniforms.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
    mesh.current.visible = camera.position.distanceTo(mesh.current.getWorldPosition(scratch)) < 120
  })
  return <points ref={mesh} geometry={geometry} material={material} position={position} frustumCulled={false} />
}

// Now and then a clump lets go of the roof, slides off the eave and bursts on the ground.
const SLIDES = 3, LUMPS = 5, SPRAY = 7, EACH = LUMPS + SPRAY
const GRAVITY = 7.5, LIES_FOR = 7
const scratch = new THREE.Vector3(), dummy = new THREE.Object3D()

export function SnowSlides() {
  const mesh = useRef()
  const slides = useMemo(() => Array.from({ length: SLIDES }, () => ({ stage: 'idle', time: 0 })), [])
  const next = useRef(8 + Math.random() * 14)
  const geometry = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, 1)
    // The snow material grows snow up from its base, and a loose clump has none.
    g.setAttribute('aDrop', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3))
    g.setAttribute('aUv', g.attributes.uv)
    g.setAttribute('aThick', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])

  function begin(s) {
    const side = Math.random() < 0.5 ? -1 : 1
    Object.assign(s, {
      stage: 'loosen', time: 0, side, size: 0.075 + Math.random() * 0.075, speed: 0,
      x: THREE.MathUtils.randFloat(ROOF.x0 + 0.8, W / 2 - 0.9), down: ROOF.length * THREE.MathUtils.randFloat(0.66, 0.82),
      at: new THREE.Vector3(), fly: new THREE.Vector3(),
      lumps: Array.from({ length: EACH }, () => [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random()]),
    })
  }

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05), winter = env.seasonMix.winter > 0.8
    next.current -= dt
    if (winter && next.current < 0) {
      const free = slides.find((s) => s.stage === 'idle')
      if (free) begin(free)
      // Mostly long gaps, but sometimes one sets off another.
      next.current = Math.random() < 0.22 ? 0.5 + Math.random() * 1.4 : 13 + Math.random() * 34
    }
    const busy = winter && slides.some((s) => s.stage !== 'idle')
    mesh.current.visible = busy
    if (!busy) return

    slides.forEach((s, k) => {
      s.time += dt
      if (s.stage === 'loosen' && s.time > 0.9) Object.assign(s, { stage: 'slide', time: 0 })
      if (s.stage === 'slide') {
        s.speed += GRAVITY * ROOF.sin * 0.62 * dt
        s.down += s.speed * dt
        if (s.down > ROOF.length + 0.12) {
          s.fly.set(0, -s.speed * ROOF.sin, s.side * s.speed * ROOF.cos)
          Object.assign(s, { stage: 'fall', time: 0 })
        }
      }
      if (s.stage === 'loosen' || s.stage === 'slide') s.at.copy(ROOF.at(s.x, s.down, 0.34, s.side))
      if (s.stage === 'fall') {
        s.fly.y -= GRAVITY * 1.25 * dt
        s.at.addScaledVector(s.fly, dt)
        const floor = fullCover(HOUSE.x + s.at.x, HOUSE.z + s.at.z, 2)
        if (s.at.y < floor + s.size * 0.4) {
          s.at.y = floor
          Object.assign(s, { stage: 'lie', time: 0 })
        }
      }
      if (s.stage === 'lie' && s.time > LIES_FOR) s.stage = 'idle'

      for (let i = 0; i < EACH; i++) {
        const [a, b, c, d] = s.lumps?.[i] ?? [0, 0, 0, 0]
        let size = 0
        dummy.rotation.set(a * 6, b * 6, c * 6)
        if (s.stage !== 'idle' && i < LUMPS) {
          const loose = s.stage === 'fall' ? 1 + s.time * 1.1 : 1, landed = s.stage === 'lie'
          size = s.size * (0.65 + d * 0.6) * (s.stage === 'loosen' ? Math.min(1, s.time / 0.7) : 1)
          dummy.position.set(s.at.x + a * s.size * 5 * loose, s.at.y + (landed ? 0.02 : b * s.size * 1.1 * loose), s.at.z + c * s.size * 3.2 * loose)
          const sink = landed ? 1 - THREE.MathUtils.smoothstep(s.time, 2, LIES_FOR) : 1
          dummy.scale.set(size * (landed ? 1.35 : 1.1), size * (landed ? 0.55 : 0.7) * sink, size * (landed ? 1.35 : 1))
          if (landed) dummy.rotation.set(0, a * 6, 0)
        } else if (s.stage === 'lie' && s.time < 0.75) {
          // The puff it kicks up.
          const t = s.time, angle = (i / SPRAY) * Math.PI * 2 + a
          size = s.size * 0.26 * (1 - t / 0.75) * (0.6 + d)
          dummy.position.set(s.at.x + Math.cos(angle) * t * (1 + d), s.at.y + 0.08 + t * (1.9 + b) - t * t * 3.2, s.at.z + Math.sin(angle) * t * (1 + d))
          dummy.scale.setScalar(size)
        }
        if (!size) dummy.scale.setScalar(0)
        dummy.updateMatrix()
        mesh.current.setMatrixAt(k * EACH + i, dummy.matrix)
      }
    })
    mesh.current.instanceMatrix.needsUpdate = true
  })

  return <instancedMesh ref={mesh} args={[geometry, snow, SLIDES * EACH]} visible={false} frustumCulled={false} castShadow />
}
