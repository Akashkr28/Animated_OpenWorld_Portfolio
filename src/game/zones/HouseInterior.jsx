import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { mulberry32 } from '../world/heightfield'
import { HOUSE, ROOM } from '../world/layout'
import { certifications, profile } from '../../data/portfolio'
import { shaped } from '../world/glow'
import { NOT_REFLECTED } from '../world/mirror'
import { player } from '../player/playerState'
import { world } from '../world/uniforms'
import { furnish, IN_X, IN_Z } from './cabin/furnish'
import { indoor, indoors, innerPane } from './cabin/indoors'
import { life } from './cabin/life'

// The inside of the cabin. What stands where is in cabin/furnish.js, and all its light is in cabin/indoors.js.
const SHOW_WITHIN = 28

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const skin = (options, light) => indoor(new THREE.MeshStandardMaterial({ roughness: 0.85, ...options }), light)
const BULB = new THREE.Color('#ffe2ad'), BULB_OFF = new THREE.Color('#8f8678'), LIT_SHADE = new THREE.Color('#ffb469')

function Floor() {
  const texture = useMemo(() => {
    const t = canvasTexture(256, 256, (c, w, h) => {
      const rand = mulberry32(9)
      for (let i = 0; i < 8; i++) {
        c.fillStyle = `hsl(26 ${38 + rand() * 10}% ${40 + rand() * 9}%)`
        c.fillRect(0, (i * h) / 8, w, h / 8 - 2)
      }
    })
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(2, 2)
    return t
  }, [])
  const on = useRef()
  useFrame(() => { on.current.visible = player.indoors })
  const skins = useMemo(() => [skin({ map: texture, roughness: 0.6 }, { gloss: 0.16 }), skin({ color: '#2fb7a8', roughness: 1 }), skin({ color: '#ffc27a', roughness: 1 })], [texture])
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position-y={0.07} material={skins[0]}><planeGeometry args={[IN_X * 2, IN_Z * 2]} /></mesh>
      {/* The boards carry on under the camera. The picture's width is IN_X * 2, so a piece half as wide lines up. */}
      <mesh ref={on} rotation-x={-Math.PI / 2} position={[IN_X * 1.5, 0.07, 0]} scale-x={0.5} material={skins[0]}><planeGeometry args={[IN_X * 2, IN_Z * 2]} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0.7, 0.085, 0.1]} material={skins[1]}><circleGeometry args={[1.7, 64]} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0.7, 0.09, 0.1]} material={skins[2]}><ringGeometry args={[1.15, 1.35, 64]} /></mesh>
    </>
  )
}

function Laptop() {
  const screen = useMemo(() => canvasTexture(320, 200, (c, w, h) => {
    c.fillStyle = '#16142e'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ff7a59'
    c.fillRect(0, 0, w, 16)
    c.fillStyle = '#fff4e3'
    c.font = 'bold 24px Figtree, sans-serif'
    c.fillText(profile.name, 18, 54)
    c.fillStyle = '#ffc27a'
    c.font = '15px Figtree, sans-serif'
    c.fillText(profile.title, 18, 76)
    const rand = mulberry32(5)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = ['#2fb7a8', '#c8b6ff', '#ffc27a'][i % 3]
      c.fillRect(18 + (i % 3) * 14, 98 + i * 15, 50 + rand() * 170, 6)
    }
  }), [])
  return (
    <group position={[ROOM.desk[0] + 0.02, 0.81, ROOM.desk[1]]} rotation-y={Math.PI / 2}>
      <group position={[0, 0.02, -0.21]} rotation-x={-0.24}>
        <mesh position={[0, 0.2, 0.004]}><planeGeometry args={[0.57, 0.355]} /><meshBasicMaterial map={screen} color="#c4c4c4" /></mesh>
      </group>
    </group>
  )
}

function Certificate() {
  const paper = useMemo(() => canvasTexture(320, 240, (c, w, h) => {
    c.fillStyle = '#fff8ea'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#c9a15a'
    c.lineWidth = 5
    c.strokeRect(12, 12, w - 24, h - 24)
    c.textAlign = 'center'
    c.fillStyle = '#6b4632'
    c.font = 'bold 22px Figtree, sans-serif'
    c.fillText('Certificate', w / 2, 62)
    c.font = 'bold 21px Figtree, sans-serif'
    c.fillStyle = '#1c1a3a'
    c.fillText(certifications[0].degree, w / 2, 112)
    c.font = '18px Figtree, sans-serif'
    c.fillText(certifications[0].school, w / 2, 146)
    c.fillStyle = '#ff7a59'
    c.beginPath()
    c.arc(w / 2, 188, 18, 0, Math.PI * 2)
    c.fill()
  }), [])
  const sheet = useMemo(() => skin({ map: paper }), [paper])
  return <mesh position={[ROOM.certificate[0] + 0.03, 1.75, ROOM.certificate[1]]} rotation-y={Math.PI / 2} material={sheet}><planeGeometry args={[0.9, 0.68]} /></mesh>
}

// The fire behind the stove's door, and a soft glow on the iron round it. What it does to the room is in cabin/indoors.js.
const PASS_UV = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
function Fire() {
  const { flames, glow } = useMemo(() => {
    const uniforms = { uTime: world.uTime, uFire: { value: 1 } }
    return {
      flames: new THREE.ShaderMaterial({
        uniforms, vertexShader: PASS_UV,
        fragmentShader: /* glsl */ `
          uniform float uTime, uFire;
          varying vec2 vUv;
          void main() {
            float x = vUv.x * 6.0;
            float tongue = 0.42 + 0.2 * sin(x * 1.7 + uTime * 3.1) * sin(x * 0.9 - uTime * 2.3) + 0.1 * sin(x * 3.6 + uTime * 6.7);
            float heat = clamp((tongue * uFire + 0.16 - vUv.y) * 2.4, 0.0, 1.0) * smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            gl_FragColor = vec4(mix(mix(vec3(0.1, 0.015, 0.01), vec3(1.0, 0.24, 0.03), smoothstep(0.0, 0.45, heat)), vec3(1.0, 0.74, 0.28), smoothstep(0.4, 1.0, heat)), 1.0);
          }`,
      }),
      glow: new THREE.ShaderMaterial({
        uniforms, vertexShader: PASS_UV, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        fragmentShader: /* glsl */ `
          uniform float uFire;
          varying vec2 vUv;
          void main() {
            float fade = max(0.0, 1.0 - length(vUv - 0.5) * 2.0);
            gl_FragColor = vec4(vec3(1.0, 0.38, 0.08) * fade * fade * (uFire * 2.6 - 1.75) * 0.6, 1.0);
          }`,
      }),
    }
  }, [])
  useFrame(() => { flames.uniforms.uFire.value = life.fire })
  return (
    <group position={[ROOM.stove[0], 0.6, ROOM.stove[1]]} rotation-y={Math.PI / 2}>
      <mesh position-z={0.303} material={flames}><planeGeometry args={[0.33, 0.31]} /></mesh>
      <mesh position-z={0.32} material={glow}><planeGeometry args={[1.0, 1.0]} /></mesh>
    </group>
  )
}

export default function HouseInterior() {
  const group = useRef(), apron = useRef()
  const room = useMemo(() => {
    const parts = furnish(), vertexColors = true
    return {
      parts, wall: skin({ vertexColors, roughness: 0.95 }), solid: skin({ vertexColors, roughness: 0.7 }), round: skin({ vertexColors, roughness: 0.45 }, { gloss: 0.12 }),
      cloth: skin({ vertexColors, roughness: 1, side: THREE.DoubleSide }, { sheer: 0.1 }),
      shade: skin({ vertexColors, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0, side: THREE.DoubleSide }), bulb: shaped(new THREE.MeshBasicMaterial()),
    }
  }, [])
  useEffect(() => () => Object.values({ ...room, ...room.parts }).forEach((p) => p.dispose?.()), [room])
  useFrame(({ camera }) => {
    // Nothing in here can be seen from far away, so it costs nothing out in the world.
    group.current.visible = Math.hypot(camera.position.x - HOUSE.x, camera.position.z - HOUSE.z) < SHOW_WITHIN
    apron.current.visible = player.indoors
    const on = indoors.uLamps.value
    room.bulb.color.lerpColors(BULB_OFF, BULB, on)
    room.shade.emissive.copy(LIT_SHADE)
    room.shade.emissiveIntensity = on * 0.85
  })
  const { parts } = room
  return (
    <group ref={group} name="room">
      <mesh geometry={parts.lining} material={room.wall} />
      <mesh ref={apron} geometry={parts.apron} material={room.wall} />
      <mesh geometry={parts.solid} material={room.solid} />
      <mesh geometry={parts.round} material={room.round} />
      <mesh geometry={parts.cloth} material={room.cloth} />
      <mesh geometry={parts.shade} material={room.shade} />
      <mesh geometry={parts.bulb} material={room.bulb} />
      {parts.panes.map(({ at, size, turn }) => <mesh key={at.join()} position={at} rotation-y={turn} material={innerPane} layers={NOT_REFLECTED} renderOrder={7}><planeGeometry args={size} /></mesh>)}
      <Floor />
      <Laptop />
      <Certificate />
      <Fire />
    </group>
  )
}
