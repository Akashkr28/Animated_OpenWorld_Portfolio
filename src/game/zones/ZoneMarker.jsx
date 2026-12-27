import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { player } from '../player/playerState'
import { pillLabel } from '../world/labels'
import { heightAt } from '../world/heightfield'
import { snowMap } from '../world/textures'
import { world } from '../world/uniforms'
import Label from './Label'

const TALL = 24, WIDE = 3.4
const { smoothstep } = THREE.MathUtils

// One card that always turns to face you, stood upright. Its light is soft in every direction, so
// there's no surface or edge to see: it only looks like brighter air.
const card = new THREE.BufferGeometry()
card.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
card.setIndex([0, 1, 2, 0, 2, 3])
card.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, TALL / 2, 0), TALL / 2 + WIDE)

const shaft = (hex) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(hex) }, uStrength: { value: 0 }, uTime: world.uTime, uNight: world.uNight, ...snowMap },
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: /* glsl */ `
    varying vec2 vAt;
    varying vec3 vWorld;
    void main() {
      vAt = position.xy;
      vec3 root = modelMatrix[3].xyz;
      vec2 side = normalize(vec2(cameraPosition.z - root.z, root.x - cameraPosition.x) + 1e-4);
      vWorld = root + vec3(side.x, 0.0, side.y) * position.x * ${(WIDE / 2).toFixed(2)} * (0.7 + position.y * 0.5) + vec3(0.0, position.y * ${TALL.toFixed(1)}, 0.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uStrength, uTime, uNight;
    uniform sampler2D uSnowMap;
    varying vec2 vAt;
    varying vec3 vWorld;
    void main() {
      float x = vAt.x, y = clamp(vAt.y, 0.0, 1.0);
      float core = exp(-x * x * 22.0) * 0.6 + exp(-x * x * 5.0) * 0.4;
      core *= smoothstep(1.0, 0.7, abs(x)) * smoothstep(0.0, 0.1, y) * pow(1.0 - y, 1.5);
      // Dust drifting up through it.
      float dust = texture2D(uSnowMap, vec2(x * 0.22 + 0.3, y * 0.7 - uTime * 0.013)).b * 0.6 + texture2D(uSnowMap, vec2(x * 0.5, y * 1.9 - uTime * 0.03)).b * 0.4;
      float glow = core * (0.5 + dust * 1.1) * uStrength;
      // It tints what's behind as well as lighting it, or it would vanish against bright snow.
      gl_FragColor = vec4(uColor * glow * mix(1.05, 0.8, uNight), glow * mix(0.72, 0.25, uNight));
      #include <colorspace_fragment>
    }`,
})

// `base` lifts the light clear of anything standing there, such as a roof.
export default function ZoneMarker({ zone, label, height = 10, base = 0 }) {
  const beam = useRef(), gem = useRef()
  const ground = heightAt(zone.x, zone.z)
  const { texture, aspect } = useMemo(() => pillLabel(label, { color: zone.color }), [label, zone.color])
  const material = useMemo(() => shaft(zone.color), [zone.color])
  useEffect(() => () => material.dispose(), [material])

  useFrame(({ camera }) => {
    // It shows the way from afar and is gone by the time you arrive.
    const you = Math.hypot(player.position.x - zone.x, player.position.z - zone.z), eye = Math.hypot(camera.position.x - zone.x, camera.position.z - zone.z)
    const strength = smoothstep(you, 12, 30) * smoothstep(eye, 9, 20)
    material.uniforms.uStrength.value = strength
    beam.current.visible = strength > 0.01
    gem.current.rotation.y = world.uTime.value * 0.8
    gem.current.position.y = height - 2 + Math.sin(world.uTime.value * 1.4) * 0.25
  })

  return (
    <group position={[zone.x, ground, zone.z]}>
      <mesh ref={beam} position-y={base} geometry={card} material={material} renderOrder={5} />
      <mesh ref={gem}>
        <octahedronGeometry args={[0.6, 0]} />
        <meshBasicMaterial color={zone.color} fog={false} />
      </mesh>
      {/* Holds a readable on-screen size at range and fades out up close. */}
      <Label
        texture={texture} aspect={aspect} position={[0, height + 0.2, 0]}
        size={(d) => Math.min(d * 0.05, 3.8 + d * 0.012)} opacity={(d) => smoothstep(d, 15, 24) * (1 - smoothstep(d, 70, 90))}
      />
    </group>
  )
}
