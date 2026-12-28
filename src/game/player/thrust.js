import * as THREE from 'three'
import { world } from '../world/uniforms'

// The robot's jets, shared by the flames, the light they throw, the shimmer over them and his own underside.
export const thrust = {
  power: 0.6, // 0 when asleep, about 0.6 hovering, 1 walking, 1.7 running
  nozzle: new THREE.Vector3(), // the main one, in the world
  floor: 0, // how high the ground or snow is under him
}
export const jetUniforms = { uTime: world.uTime, uPower: { value: 0.6 }, uDrag: { value: new THREE.Vector3() }, uFloor: { value: 0 }, uNight: world.uNight }

// ---- Flames: three jets of three layers, each a card along its jet that turns to face the visitor ----
// [x, y, z, half its width, how long at full power], from the middle joint.
const JETS = [[0, -0.578, 0, 0.092, 0.42], [0.125, -0.41, -0.345, 0.064, 0.29], [-0.125, -0.41, -0.345, 0.064, 0.29]]
const LAYERS = [[1.35, 1.12], [0.92, 0.86], [0.46, 0.5]] // blue sheath, cyan body, white heart, as [width, length]
export function flames(uniforms = jetUniforms) {
  const jet = [], shape = [], corner = [], index = []
  LAYERS.forEach(([w, l], layer) => JETS.forEach(([x, y, z, r, long], j) => {
    const v = corner.length / 2
    // Rows down the card, so it can bend.
    for (let k = 0; k <= 6; k++) for (const side of [-1, 1]) { corner.push(side, k / 6); jet.push(x, y, z); shape.push(r * w, long * l, layer, j * 3.7) }
    for (let k = 0; k < 6; k++) { const a = v + k * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(jet, 3))
  g.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 4))
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2))
  g.setIndex(index)
  return [g, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      uniform float uTime, uPower, uFloor;
      uniform vec3 uDrag;
      attribute vec4 aShape;
      attribute vec2 aCorner;
      varying vec2 vAt;
      varying vec2 vKind;
      void main() {
        vec3 root = (modelMatrix * vec4(position, 1.0)).xyz, down = normalize(mat3(modelMatrix) * vec3(0.0, -1.0, 0.0));
        float beat = uTime * 11.0 + aShape.w;
        float flick = 1.0 + (sin(beat * 1.7) * 0.6 + sin(beat * 2.9 + 1.0) * 0.4) * 0.1 + sin(beat * 6.1) * 0.035;
        float t = aCorner.y, long_ = aShape.y * uPower * flick;
        // Hung back by the air it's moving through, more toward the tip.
        vec3 at = root + down * long_ * t + uDrag * t * t * long_;
        // It spreads where it meets the ground, and never goes into it.
        float room = at.y - uFloor, squash = 1.0 - smoothstep(0.0, 0.12, room);
        at.y = max(at.y, uFloor + 0.012);
        vec3 side = normalize(cross(down, cameraPosition - root));
        at += side * aCorner.x * aShape.x * (0.8 + 0.25 * min(uPower, 1.6)) * (1.0 + squash * 1.4);
        vAt = vec2(aCorner.x, t); vKind = aShape.zw;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uPower;
      varying vec2 vAt, vKind;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float y = vAt.y, layer = vKind.x, run = uTime * (5.0 + uPower * 2.0);
        // Tongues torn off by noise that streams downward, faster and rougher toward the end.
        float slow = noise(vec2(vAt.x * 1.6 + vKind.y, y * 2.4 - run)), quick = noise(vec2(vAt.x * 3.7 - vKind.y, y * 5.5 - run * 1.9));
        float x = abs(vAt.x + (slow - 0.5) * 0.7 * y + (quick - 0.5) * 0.35 * y);
        float body = mix(0.66, 0.78, smoothstep(0.0, 0.14, y)) * pow(max(1.0 - y, 0.0), layer < 0.5 ? 0.75 : 0.95);
        float edge = body - x - (quick - 0.4) * 0.4 * y;
        float a = smoothstep(0.0, layer < 0.5 ? 0.5 : 0.26, edge) * smoothstep(1.0, 0.8, y) * smoothstep(1.0, 0.86, abs(vAt.x));
        if (a < 0.008) discard;
        vec3 c;
        if (layer < 0.5) { c = mix(vec3(0.02, 0.14, 0.62), vec3(0.05, 0.42, 0.95), smoothstep(0.0, 0.5, edge)); a *= 0.6 * (1.0 - y * 0.35); }
        else if (layer < 1.5) { c = mix(vec3(0.06, 0.55, 0.95), vec3(0.38, 0.93, 1.0), smoothstep(0.05, 0.4, edge)); a *= 0.88 * (1.0 - y * 0.3); }
        // Bright knots stand in the heart of a jet at full power.
        else { float knots = 0.5 + 0.5 * cos(y * 25.0 - 1.0); c = mix(vec3(0.62, 0.96, 1.0), vec3(0.98, 1.0, 1.0), knots * (1.0 - y)); a *= 0.92 * mix(1.0, 0.68 + knots * 0.4, smoothstep(0.9, 1.6, uPower)); }
        gl_FragColor = vec4(c * a, a * 0.8);
        #include <colorspace_fragment>
      }`,
  })]
}

// ---- Sparks: flung from the jets, falling, bouncing once off the ground and cooling as they go ----
const MANY = 44
export function sparks() {
  const each = Array.from({ length: MANY }, () => ({ at: new THREE.Vector3(), go: new THREE.Vector3(), age: 9, life: 1 }))
  const g = new THREE.BufferGeometry(), place = new Float32Array(MANY * 3), glow = new Float32Array(MANY * 2)
  g.setAttribute('position', new THREE.BufferAttribute(place, 3).setUsage(THREE.DynamicDrawUsage))
  g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 2).setUsage(THREE.DynamicDrawUsage))
  const uniforms = { uPixels: { value: 600 } }
  const m = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uPixels;
      attribute vec2 aGlow;
      varying vec2 vGlow;
      void main() {
        // Already in the world, wherever he has gone since.
        vec4 view = viewMatrix * vec4(position, 1.0);
        vGlow = aGlow;
        gl_Position = aGlow.x < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * view;
        gl_PointSize = clamp((0.014 + aGlow.x * 0.012) * uPixels / max(-view.z, 0.4), 1.5, 10.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vGlow;
      void main() {
        float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vGlow.x;
        // Blue-white when new, and a few cool through amber.
        gl_FragColor = vec4(mix(vec3(0.55, 0.95, 1.0), vec3(1.0, 0.55, 0.16), vGlow.y * (1.0 - vGlow.x * 0.6)) * a, a);
        #include <colorspace_fragment>
      }`,
  })
  let next = 0, owed = 0
  const throwOne = (from, moving, hard) => {
    const s = each[next]
    next = (next + 1) % MANY
    const a = Math.random() * 6.283, out = 0.25 + Math.random() * 0.75 * hard
    s.at.copy(from).add({ x: Math.cos(a) * 0.05, y: 0, z: Math.sin(a) * 0.05 })
    s.go.set(Math.cos(a) * out + moving.x * 0.35, -0.9 - Math.random() * 1.3 * hard, Math.sin(a) * out + moving.z * 0.35)
    s.age = 0
    s.life = 0.28 + Math.random() * 0.42
  }
  return {
    geometry: g, material: m, uniforms,
    burst(from, moving, n) { for (let i = 0; i < n; i++) throwOne(from, moving, 1.5) },
    step(dt, from, moving, power, floor) {
      owed += dt * Math.max(0, power - 0.35) ** 2 * 11 // one or two a second hovering, about twenty at a run
      while (owed > 1) { owed--; throwOne(from, moving, 0.6 + power * 0.4) }
      each.forEach((s, i) => {
        s.age += dt
        if (s.age < s.life) {
          s.go.y -= 5.5 * dt
          s.at.addScaledVector(s.go, dt)
          if (s.at.y < floor + 0.015 && s.go.y < 0) { s.at.y = floor + 0.015; s.go.y *= -0.38; s.go.x *= 0.7; s.go.z *= 0.7 }
        }
        const t = Math.min(1, s.age / s.life)
        s.at.toArray(place, i * 3)
        glow[i * 2] = (1 - t) ** 1.2; glow[i * 2 + 1] = (i % 3) / 2
      })
      g.attributes.position.needsUpdate = g.attributes.aGlow.needsUpdate = true
    },
  }
}
