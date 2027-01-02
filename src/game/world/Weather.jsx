import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { NOT_REFLECTED } from './mirror'
import SharedShader from './SharedShader'
import { env } from './environment'
import { HOUSE } from './layout'
import { heightAt, mulberry32 } from './heightfield'
import { snowMap } from './textures'
import { world } from './uniforms'
import { player } from '../player/playerState'
import { PORCH_ROOF, ROOF } from '../zones/cabin/cabin'

const RAIN_BOX = 34
const SLANT = 19 // metres a second sideways in a full wind
// Rain and snow stop at the cabin's roofs, wherever they'd meet the slope. Each roof is
// [centre x, half its length, half its width, ridge height] and how steeply it falls.
const roofs = [ROOF, PORCH_ROOF].map((r) => {
  const top = heightAt(HOUSE.x, HOUSE.z) + r.ridge + 0.4
  return `under(p, vec4(${(HOUSE.x + (r.x0 + r.x1) / 2).toFixed(2)}, ${((r.x1 - r.x0) / 2).toFixed(2)}, ${r.half.toFixed(2)}, ${top.toFixed(2)}), ${(r.sin / r.cos).toFixed(3)})`
})
const SHELTER = /* glsl */ `
  float under(vec3 p, vec4 roof, float slope) {
    float across = abs(p.z - ${HOUSE.z.toFixed(1)});
    return step(abs(p.x - roof.x), roof.y) * step(across, roof.z) * step(p.y, roof.w - across * slope);
  }
  float sheltered(vec3 p) { return max(${roofs[0]}, ${roofs[1]}); }
`

function Rain({ count }) {
  const mesh = useRef()
  const uniforms = useMemo(() => ({
    uTime: world.uTime, uRain: world.uRain, uWind: world.uWind, uWindDir: world.uWindDir, uCenter: { value: new THREE.Vector3() }, uNight: world.uNight, uBlown: world.uBlown, uHorizon: world.uHorizon,
  }), [])
  const geometry = useMemo(() => {
    const rand = mulberry32(3)
    const seeds = new Float32Array(count * 12), corners = new Float32Array(count * 8), index = []
    for (let i = 0; i < count; i++) {
      const s = [rand(), rand(), rand()]
      ;[[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach((c, k) => {
        seeds.set(s, (i * 4 + k) * 3)
        corners.set(c, (i * 4 + k) * 2)
      })
      const v = i * 4
      index.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3))
    g.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2))
    g.setIndex(index)
    return g
  }, [count])

  useFrame(() => {
    uniforms.uCenter.value.copy(player.position)
    // In winter the same weather falls as snow instead.
    const rain = env.rain * (1 - env.seasonMix.winter)
    mesh.current.visible = rain > 0.01
    geometry.setDrawRange(0, Math.floor(count * Math.min(1, rain ** 1.5 * 1.05)) * 6)
  })

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} layers={NOT_REFLECTED}>
      <SharedShader
        transparent depthWrite={false} side={THREE.DoubleSide} uniforms={uniforms}
        vertexShader={/* glsl */ `
          uniform float uTime, uWind;
          uniform vec2 uWindDir, uBlown;
          uniform vec3 uCenter;
          attribute vec3 aSeed;
          attribute vec2 aCorner;
          varying float vTail, vSide, vFade;
          ${SHELTER}
          varying float vNear;
          void main() {
            // Two of the three depths: every sixth drop is a thin quick streak right by the camera, and the rest fill the
            // space round the visitor. The third is the haze below.
            vNear = step(fract(aSeed.x * 6.0 + aSeed.z * 13.7), 0.16);
            float box = mix(${RAIN_BOX.toFixed(1)}, 10.0, vNear);
            vec3 middle = mix(uCenter + vec3(0.0, 10.0, 0.0), cameraPosition, vNear);
            float fall = (25.0 + aSeed.z * 9.0) * mix(1.0, 1.18, vNear);
            vec3 velocity = vec3(uWindDir.x * uWind * ${SLANT.toFixed(1)}, -fall, uWindDir.y * uWind * ${SLANT.toFixed(1)});
            vec3 p = aSeed * box + vec3(uBlown.x * ${SLANT.toFixed(1)}, -fall * uTime, uBlown.y * ${SLANT.toFixed(1)});
            // Wraps every drop into a box that travels with whoever it's round.
            p = mod(p - middle, box) - box * 0.5 + middle;

            // The roof keeps the rain out of the house.
            if (sheltered(p) > 0.5) {
              vTail = vSide = vFade = 0.0;
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              return;
            }

            // A thin ribbon between head and tail, widened in screen space.
            vec4 head = projectionMatrix * viewMatrix * vec4(p, 1.0);
            vec4 tail = projectionMatrix * viewMatrix * vec4(p - velocity * mix(0.013 + aSeed.x * 0.008, 0.0105, vNear), 1.0);
            vec2 dir = normalize(tail.xy / max(tail.w, 0.01) - head.xy / max(head.w, 0.01) + 0.0001);
            vec4 at = mix(head, tail, aCorner.y);
            // A few millimetres wide, but never thinner than the screen can draw. It fades instead.
            float wide = max(mix(0.0042, 0.0018, vNear), 0.0014 * at.w);
            at.xy += vec2(-dir.y, dir.x * 1.6) * aCorner.x * wide;
            vTail = aCorner.y;
            vSide = aCorner.x;
            vFade = mix(smoothstep(3.0, 6.0, head.w) * (1.0 - smoothstep(15.0, 25.0, head.w) * 0.75), smoothstep(0.7, 1.6, head.w) * (1.0 - smoothstep(4.0, 5.2, head.w)) * 0.5, vNear) * (0.45 + aSeed.y * 0.55);
            gl_Position = at;
          }`}
        fragmentShader={/* glsl */ `
          uniform float uRain, uNight;
          uniform vec3 uHorizon;
          varying float vTail, vSide, vFade;
          void main() {
            // Water, not wire: clear at the edges and both ends, never more than a third solid, and the colour of the sky
            // behind it rather than white.
            float shape = (1.0 - vSide * vSide) * smoothstep(0.0, 0.18, vTail) * (1.0 - vTail * vTail);
            gl_FragColor = vec4(mix(uHorizon, vec3(0.86, 0.9, 0.95), 0.42 - uNight * 0.2), shape * vFade * 0.42 * min(uRain * 1.7, 1.0));
            #include <colorspace_fragment>
          }`}
      />
    </mesh>
  )
}

// The far rain: too distant to see as drops, so it's two soft curtains hung round the visitor, streaked along the
// way the rain is falling and breathing in slow bands. Trees nearer than each one stand in front of it.
const CURTAINS = [[19, 0.17], [34, 0.3]]
function RainHaze() {
  const group = useRef()
  const parts = useMemo(() => CURTAINS.map(([radius, strength]) => {
    const g = new THREE.CylinderGeometry(radius, radius, 34, 48, 1, true).translate(0, 11, 0)
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide,
      uniforms: { ...snowMap, uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uHorizon: world.uHorizon, uRain: { value: 0 }, uStrength: { value: strength } },
      vertexShader: 'varying vec3 vAt;\nvoid main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uSnowMap;
        uniform float uTime, uWind, uRain, uStrength;
        uniform vec2 uWindDir;
        uniform vec3 uHorizon;
        varying vec3 vAt;
        void main() {
          vec2 out_ = normalize(vAt.xz), along = vec2(-out_.y, out_.x);
          float turn = atan(vAt.z, vAt.x), round_ = turn / 6.28318 * ${(radius * 2 * Math.PI).toFixed(2)};
          // Leaning just as the drops do, seen from here.
          float lean = dot(uWindDir, along) * uWind * ${(SLANT / 29).toFixed(3)}, x = round_ + vAt.y * lean;
          vec2 fall = vec2(0.0, uTime * 25.0);
          float fine = texture2D(uSnowMap, vec2(x * 0.55, (vAt.y + fall.y) * 0.013)).b * 0.6 + texture2D(uSnowMap, vec2(x * 1.27 + 0.4, (vAt.y + fall.y * 1.15) * 0.02)).b * 0.4;
          float band = texture2D(uSnowMap, vec2(x * 0.021 + uTime * 0.013, 0.3)).b * 0.7 + texture2D(uSnowMap, vec2(x * 0.055 - uTime * 0.02, 0.7)).b * 0.3;
          float seam = smoothstep(3.1416, 3.0, abs(turn));
          float a = (0.35 + 0.9 * smoothstep(0.38, 0.62, fine)) * smoothstep(0.2, 0.62, band) * uStrength * uRain * smoothstep(-6.0, -1.0, vAt.y) * smoothstep(27.0, 11.0, vAt.y) * mix(0.55, 1.0, seam);
          gl_FragColor = vec4(uHorizon * 1.06, a);
          #include <colorspace_fragment>
        }`,
    })
    return { g, m }
  }), [])
  useEffect(() => () => parts.forEach(({ g, m }) => { g.dispose(); m.dispose() }), [parts])
  useFrame(({ camera }) => {
    const rain = env.rain * (1 - env.seasonMix.winter)
    group.current.visible = rain > 0.02
    group.current.position.set(camera.position.x, player.position.y, camera.position.z)
    for (const { m } of parts) m.uniforms.uRain.value = rain
  })
  return <group ref={group}>{parts.map(({ g, m }, i) => <mesh key={i} geometry={g} material={m} frustumCulled={false} renderOrder={3 - i} layers={NOT_REFLECTED} />)}</group>
}

// Flakes drifting down around the player. Light all winter, heavy when it would rain. Most are tiny
// specks, a few are big and close, and size decides how fast and how solid each one looks.
function Snow({ count }) {
  const points = useRef()
  const uniforms = useMemo(() => ({
    uTime: world.uTime, uBlown: world.uBlown, uNight: world.uNight,
    uCenter: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uPixels: { value: 600 },
  }), [])
  const geometry = useMemo(() => {
    const rand = mulberry32(17)
    const seeds = new Float32Array(count * 3), kinds = new Float32Array(count * 2)
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand()
    for (let i = 0; i < kinds.length; i++) kinds[i] = rand()
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3))
    g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 2))
    return g
  }, [count])

  useFrame(({ camera, gl }) => {
    uniforms.uCenter.value.copy(player.position)
    uniforms.uPixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5]
    const amount = env.seasonMix.winter * (0.55 + env.rain * 0.45)
    uniforms.uAmount.value = amount
    points.current.visible = amount > 0.01
    geometry.setDrawRange(0, Math.floor(count * Math.min(1, amount * 1.2)))
  })

  return (
    <points ref={points} layers={NOT_REFLECTED} geometry={geometry} frustumCulled={false} renderOrder={5}>
      <SharedShader
        transparent depthWrite={false} uniforms={uniforms}
        vertexShader={/* glsl */ `
          uniform float uTime, uPixels, uAmount;
          uniform vec2 uBlown;
          uniform vec3 uCenter;
          attribute vec3 aSeed;
          attribute vec2 aKind;
          varying float vAlpha;
          ${SHELTER}
          void main() {
            const float box = 34.0;
            float big = pow(aKind.x, 5.0);
            vec2 drift = (uBlown * 5.0 + vec2(0.32, 0.2) * uTime) * mix(1.15, 0.85, big);
            // Fall speed must not depend on the starting height, or flakes bunch into layers over time.
            float speed = mix(0.7, 1.9, big) + aKind.y * 0.75;
            vec3 p = aSeed * box + vec3(drift.x, -speed * uTime, drift.y);
            float flutter = mix(0.75, 0.3, big);
            p.x += sin(uTime * (0.6 + aKind.y * 0.8) + aSeed.z * 30.0) * flutter;
            p.z += cos(uTime * (0.5 + aKind.x * 0.7) + aSeed.x * 30.0) * flutter;
            p = mod(p - uCenter, box) - box * 0.5 + uCenter + vec3(0.0, 8.0, 0.0);
            vec4 view = viewMatrix * vec4(p, 1.0);
            // Flakes right at the lens would be huge blurs, so they fade out instead.
            vAlpha = mix(0.42, 0.95, big) * (0.55 + aKind.y * 0.45) * smoothstep(1.6, 4.5, -view.z) * (1.0 - sheltered(p)) * min(1.0, 0.75 + uAmount * 0.5);
            gl_Position = vAlpha < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
            float size = mix(0.028, 0.115, big) * uPixels / max(-view.z, 1.0);
            // Below about two pixels a flake would sparkle, so it dims instead of shrinking further.
            vAlpha *= clamp(size / 2.2, 0.35, 1.0);
            gl_PointSize = clamp(size, 2.2, 16.0);
          }`}
        fragmentShader={/* glsl */ `
          uniform float uNight;
          varying float vAlpha;
          void main() {
            float a = smoothstep(0.5, 0.18, length(gl_PointCoord - 0.5)) * vAlpha;
            if (a < 0.02) discard;
            gl_FragColor = vec4(vec3(1.05) * (1.0 - uNight * 0.3), a);
          }`}
      />
    </points>
  )
}

// A winter storm. Snow comes in flat and fast, drawn as streaks, thick enough to hide the way ahead.
const DRIVE = 21 // metres a second in a full wind
function Blizzard({ count }) {
  const mesh = useRef()
  const uniforms = useMemo(() => ({ uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uBlown: world.uBlown, uNight: world.uNight, uGale: world.uGale, uCenter: { value: new THREE.Vector3() } }), [])
  const geometry = useMemo(() => {
    const rand = mulberry32(29), seeds = new Float32Array(count * 16), corners = new Float32Array(count * 8), index = []
    for (let i = 0; i < count; i++) {
      const s = [rand(), rand(), rand(), rand()], v = i * 4
      ;[[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach((c, k) => { seeds.set(s, (v + k) * 4); corners.set(c, (v + k) * 2) })
      index.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
    g.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2))
    g.setIndex(index)
    return g
  }, [count])
  useFrame(() => {
    uniforms.uCenter.value.copy(player.position)
    mesh.current.visible = env.gale > 0.01
    geometry.setDrawRange(0, Math.floor(count * Math.min(1, env.gale * 1.1)) * 6)
  })
  return (
    <mesh ref={mesh} layers={NOT_REFLECTED} geometry={geometry} visible={false} frustumCulled={false} renderOrder={6}>
      <SharedShader
        transparent depthWrite={false} side={THREE.DoubleSide} uniforms={uniforms}
        vertexShader={/* glsl */ `
          uniform float uTime, uWind;
          uniform vec2 uWindDir, uBlown;
          uniform vec3 uCenter;
          attribute vec4 aSeed;
          attribute vec2 aCorner;
          varying vec2 vAt;
          varying float vFade;
          ${SHELTER}
          void main() {
            const float box = 30.0;
            float quick = 0.75 + aSeed.w * 0.5, big = aSeed.w * aSeed.w * aSeed.w;
            vec3 p = aSeed.xyz * box + vec3(uBlown.x * ${DRIVE.toFixed(1)} * quick, -uTime * (2.2 + fract(aSeed.w * 7.3) * 2.4), uBlown.y * ${DRIVE.toFixed(1)} * quick);
            // Its fall can't depend on where it started, or it all bunches into one layer. Gusts lift and drop it in waves as it comes.
            float wave = dot(p.xz, uWindDir) * 0.22 - uTime * 1.1 + aSeed.z * 5.0;
            p.y += sin(wave) * 0.9;
            p = mod(p - uCenter, box) - box * 0.5 + uCenter + vec3(0.0, 6.0, 0.0);
            float speed = (0.35 + uWind) * ${DRIVE.toFixed(1)} * quick;
            vec3 way = vec3(uWindDir.x * speed, -3.4 + cos(wave) * 3.0, uWindDir.y * speed);
            vec4 head = projectionMatrix * viewMatrix * vec4(p, 1.0), tail = projectionMatrix * viewMatrix * vec4(p - way * (0.008 + aSeed.x * 0.014), 1.0);
            vFade = head.w < 1.0 || tail.w < 1.0 || sheltered(p) > 0.5 ? 0.0 : smoothstep(1.5, 5.0, head.w) * (0.5 + big * 0.5);
            if (vFade <= 0.0) { vAt = vec2(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
            vec2 dir = normalize(tail.xy / tail.w - head.xy / head.w + 0.0001);
            vec4 at = mix(head, tail, aCorner.y);
            at.xy += vec2(-dir.y, dir.x * 1.6) * aCorner.x * max(0.011 + big * 0.03, 0.0014 * at.w);
            vAt = aCorner;
            gl_Position = at;
          }`}
        fragmentShader={/* glsl */ `
          uniform float uNight, uGale;
          varying vec2 vAt;
          varying float vFade;
          void main() {
            float a = (1.0 - vAt.x * vAt.x) * smoothstep(0.0, 0.2, vAt.y) * (1.0 - smoothstep(0.35, 1.0, vAt.y)) * vFade * uGale;
            gl_FragColor = vec4(vec3(0.97, 0.99, 1.04) * (1.0 - uNight * 0.55), a * 0.85);
          }`}
      />
    </mesh>
  )
}

function Lightning() {
  const line = useRef()
  const last = useRef(0)
  const geometry = useMemo(() => new THREE.BufferGeometry(), [])

  useFrame(() => {
    line.current.visible = env.flash > 0.35
    if (env.bolt === last.current) return
    last.current = env.bolt
    const a = Math.random() * 6.28, r = 120 + Math.random() * 130
    let x = player.position.x + Math.cos(a) * r, z = player.position.z + Math.sin(a) * r, y = 150
    const points = []
    while (y > 2) {
      const nx = x + (Math.random() - 0.5) * 22, nz = z + (Math.random() - 0.5) * 22, ny = y - 8 - Math.random() * 13
      points.push(x, y, z, nx, ny, nz)
      if (Math.random() < 0.22) points.push(nx, ny, nz, nx + (Math.random() - 0.5) * 34, ny - 16, nz + (Math.random() - 0.5) * 34)
      x = nx; y = ny; z = nz
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  })

  return (
    <lineSegments ref={line} geometry={geometry} frustumCulled={false} visible={false}>
      <lineBasicMaterial color="#e8ecff" fog={false} />
    </lineSegments>
  )
}

// Leaves and petals carried on the wind. None in winter, when the branches are bare.
function WindParticles({ count }) {
  const mesh = useRef()
  const uniforms = useMemo(() => ({
    uTime: world.uTime, uWind: world.uWind, uWindDir: world.uWindDir, uCenter: { value: new THREE.Vector3() }, uNight: world.uNight, uBlown: world.uBlown, uSpring: world.uSpring, uAutumn: world.uAutumn,
  }), [])
  const geometry = useMemo(() => {
    const rand = mulberry32(17)
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    const positions = new Float32Array(count * 12), seeds = new Float32Array(count * 16), corner = new Float32Array(count * 8)
    const index = []
    for (let i = 0; i < count; i++) {
      const s = [rand(), rand(), rand(), rand()]
      corners.forEach((c, k) => {
        seeds.set(s, (i * 4 + k) * 4)
        corner.set(c, (i * 4 + k) * 2)
      })
      const v = i * 4
      index.push(v, v + 1, v + 2, v, v + 2, v + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2))
    g.setIndex(index)
    return g
  }, [count])

  useFrame(() => {
    uniforms.uCenter.value.copy(player.position)
    mesh.current.visible = env.wind > 0.12 && env.seasonMix.winter < 0.5
  })

  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false}>
      <SharedShader
        transparent depthWrite={false} side={THREE.DoubleSide} uniforms={uniforms}
        vertexShader={/* glsl */ `
          uniform float uTime, uWind;
          uniform vec2 uWindDir, uBlown;
          uniform vec3 uCenter;
          attribute vec4 aSeed;
          attribute vec2 aCorner;
          varying vec2 vUv;
          varying vec4 vSeed;
          varying float vFade;
          ${SHELTER}
          void main() {
            const float box = 56.0;
            vec3 w = vec3(uWindDir.x, 0.0, uWindDir.y);
            vec3 p = aSeed.xyz * vec3(box, 11.0, box) + vec3(uBlown.x, 0.0, uBlown.y) * 20.0 * (0.7 + aSeed.w * 0.6);
            p.y += sin(uTime * 1.3 + aSeed.x * 20.0) * 0.8;
            p.xz += vec2(-w.z, w.x) * sin(uTime * 0.9 + aSeed.y * 20.0) * 1.7;
            p = vec3(mod(p.x - uCenter.x, box) - box * 0.5 + uCenter.x, mod(p.y, 11.0) + uCenter.y + 0.3, mod(p.z - uCenter.z, box) - box * 0.5 + uCenter.z);

            vec3 offset;
            float a = uTime * (2.5 + aSeed.x * 5.0) + aSeed.z * 9.0, b = uTime * (1.5 + aSeed.y * 3.0);
            vec3 ax = vec3(cos(a), sin(a) * cos(b), sin(b));
            vec3 ay = normalize(cross(ax, vec3(0.3, 0.8, 0.5)));
            offset = (ax * aCorner.x + ay * aCorner.y * 0.6) * 0.085;
            vFade = smoothstep(0.1, 0.32, uWind);
            vUv = aCorner;
            vSeed = aSeed;
            gl_Position = sheltered(p) > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p + offset, 1.0);
          }`}
        fragmentShader={/* glsl */ `
          uniform float uNight, uSpring, uAutumn;
          varying vec2 vUv;
          varying vec4 vSeed;
          varying float vFade;
          void main() {
            float dim = 1.0 - uNight * 0.7;
            if (length(vUv) > 1.02) discard;
            // Petals in spring, turned leaves in autumn, and only a few green scraps in summer.
            if (vSeed.w > 0.25 + (uSpring + uAutumn) * 0.75) discard;
            vec3 green = mix(vec3(0.16, 0.34, 0.08), vec3(0.4, 0.44, 0.14), vSeed.y);
            vec3 c = mix(green, vec3(1.0, 0.6, 0.7), uSpring * step(0.45, vSeed.x));
            c = mix(c, mix(vec3(0.75, 0.16, 0.04), vec3(0.9, 0.5, 0.08), vSeed.y), uAutumn);
            gl_FragColor = vec4(c * dim, vFade);
            #include <colorspace_fragment>
          }`}
      />
    </mesh>
  )
}

function Rainbow() {
  const mesh = useRef()
  const uniforms = useMemo(() => ({ uAlpha: { value: 0 } }), [])
  useFrame(() => {
    mesh.current.visible = env.rainbow > 0.01
    if (!mesh.current.visible) return
    uniforms.uAlpha.value = Math.min(1, env.rainbow * 4) * 0.6 * env.sunUp
    // Always opposite the sun, as a real one is.
    mesh.current.position.set(player.position.x - env.sun.x * 330, -74, player.position.z - env.sun.z * 330)
    mesh.current.rotation.y = Math.atan2(env.sun.x, env.sun.z)
  })
  return (
    <mesh ref={mesh} visible={false} renderOrder={1}>
      <ringGeometry args={[118, 140, 96, 1, 0, Math.PI]} />
      <SharedShader
        transparent depthWrite={false} side={THREE.DoubleSide} uniforms={uniforms} blending={THREE.AdditiveBlending}
        vertexShader={/* glsl */ `
          varying float vR;
          void main() {
            vR = (length(position.xy) - 118.0) / 22.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`}
        fragmentShader={/* glsl */ `
          uniform float uAlpha;
          varying float vR;
          void main() {
            vec3 c = 0.5 + 0.5 * cos(6.28318 * (vR * 0.85 + vec3(0.0, 0.33, 0.67)));
            gl_FragColor = vec4(c * sin(vR * 3.14159) * uAlpha, 1.0);
          }`}
      />
    </mesh>
  )
}

function Fireflies({ count = 640 }) {
  const geometry = useMemo(() => {
    const rand = mulberry32(77)
    const positions = new Array(count * 3).fill(-999), sizes = [], phases = []
    for (let i = 0; i < count; i++) {
      sizes.push(0.5 + rand() * 0.4)
      phases.push(rand() * 40)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1))
    g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1))
    return g
  }, [count])
  const uniforms = useMemo(() => ({ uTime: world.uTime, uNight: world.uNight, uRain: world.uRain, uSummer: world.uSummer }), [])
  // They keep to the grass round the visitor. One left behind turns up again somewhere ahead.
  const points = useRef()
  useFrame(() => {
    points.current.visible = env.night * env.seasonMix.summer > 0.02
    if (!points.current.visible) return
    const at = geometry.attributes.position, { x, z } = player.position
    for (let i = 0; i < count; i++) {
      const fresh = at.getY(i) < -900
      if (!fresh && Math.hypot(at.getX(i) - x, at.getZ(i) - z) < 27) continue
      const a = Math.random() * 6.283, r = fresh ? 2.5 + Math.sqrt(Math.random()) * 24 : 20 + Math.random() * 6
      const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r, ground = heightAt(nx, nz)
      if (ground < 0.8) continue
      at.setXYZ(i, nx, ground + 0.9 + Math.random() * 1.9, nz)
      at.needsUpdate = true
    }
  })
  return (
    <points ref={points} layers={NOT_REFLECTED} geometry={geometry} frustumCulled={false}>
      <SharedShader
        transparent depthWrite={false} blending={THREE.AdditiveBlending} uniforms={uniforms}
        vertexShader={/* glsl */ `
          uniform float uTime;
          attribute float aSize, aPhase;
          varying float vBlink;
          void main() {
            vec3 p = position + vec3(sin(uTime * 0.5 + aPhase) * 1.4, sin(uTime * 0.8 + aPhase * 1.3) * 0.5, cos(uTime * 0.45 + aPhase) * 1.4);
            vBlink = smoothstep(-0.35, 0.7, sin(uTime * 1.3 + aPhase * 3.0));
            vec4 mv = viewMatrix * vec4(p, 1.0);
            gl_PointSize = aSize * 300.0 / max(-mv.z, 1.0);
            gl_Position = projectionMatrix * mv;
          }`}
        fragmentShader={/* glsl */ `
          uniform float uNight, uRain, uSummer;
          varying float vBlink;
          void main() {
            float r = length(gl_PointCoord - 0.5) * 2.0;
            float a = (pow(max(1.0 - r, 0.0), 2.4) * 0.55 + 1.0 - smoothstep(0.08, 0.24, r)) * uNight * (1.0 - uRain) * uSummer * vBlink;
            gl_FragColor = vec4(mix(vec3(0.62, 0.9, 0.2), vec3(1.0, 0.95, 0.6), 1.0 - smoothstep(0.05, 0.35, r)) * a, 1.0);
          }`}
      />
    </points>
  )
}

export default function Weather({ detail }) {
  return (
    <>
      <RainHaze />
      <Rain count={detail ? 9000 : 3600} />
      <Snow count={detail ? 8000 : 3000} />
      <Blizzard count={detail ? 9000 : 3200} />
      <Lightning />
      <WindParticles count={detail ? 110 : 60} />
      <Rainbow />
      <Fireflies />
    </>
  )
}
