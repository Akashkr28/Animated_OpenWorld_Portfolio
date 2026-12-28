import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { world } from '../../world/uniforms'

// A golden eagle, about two metres across, with its beak toward +z. `aWing` is how far out along a wing each point is.
const lerp = THREE.MathUtils.lerp
// A thin solid sheet from rows of [front x, front z, back x, back z, height], thicker toward the front like a real wing.
function sheet(rows, thick, color) {
  const p = [], c = [], index = [], n = 5, tint = new THREE.Color()
  rows.forEach(([ax, az, bx, bz, y], i) => {
    for (const side of [1, -1]) for (let k = 0; k < n; k++) {
      const t = k / (n - 1), fat = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) ** 0.8 * (1 - (i / rows.length) * 0.6)
      p.push(lerp(ax, bx, t), y + side * thick * fat + 0.02 * Math.sin(Math.PI * t), lerp(az, bz, t))
      tint.set(color).lerp(new THREE.Color(side > 0 ? '#8a5a2c' : '#c8ae8c'), side > 0 ? 0.25 * (1 - t) : 0.42 * (1 - i / rows.length)).toArray(c, c.length)
    }
  })
  const w = n * 2
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = i * w + k, b = a + w; index.push(a, b, a + 1, a + 1, b, b + 1, a + n, a + n + 1, b + n, a + n + 1, b + n + 1, b + n) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(index)
  return g
}
export function eagleGeometry() {
  const parts = [], dark = '#3b2616'
  const body = new THREE.SphereGeometry(1, 16, 14), b = body.attributes.position, c = [], tint = new THREE.Color()
  for (let i = 0; i < b.count; i++) {
    const z = b.getZ(i), slim = z > 0.45 ? 1 - (z - 0.45) * 0.55 : 1 - Math.max(0, -z) ** 2 * 0.55
    b.setXYZ(i, b.getX(i) * 0.115 * slim, b.getY(i) * 0.105 * slim + Math.max(0, z - 0.5) * 0.05, z * 0.42)
    tint.set(dark).lerp(new THREE.Color('#b98544'), THREE.MathUtils.smoothstep(z, 0.35, 0.8)).toArray(c, i * 3) // the golden nape
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); body.deleteAttribute('uv'); body.deleteAttribute('normal')
  parts.push(body)
  const beak = new THREE.ConeGeometry(0.028, 0.1, 8, 3).rotateX(Math.PI / 2 + 0.35).translate(0, 0.018, 0.44)
  beak.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: beak.attributes.position.count }, () => [0.32, 0.24, 0.08]).flat(), 3)); beak.deleteAttribute('uv'); beak.deleteAttribute('normal')
  parts.push(beak, sheet([[-0.05, -0.3, -0.05, -0.36, 0], [-0.1, -0.36, -0.13, -0.7, 0], [0, -0.36, 0, -0.74, 0.012], [0.1, -0.36, 0.13, -0.7, 0], [0.05, -0.3, 0.05, -0.36, 0]].sort((p, q) => p[0] - q[0]), 0.006, dark))
  for (const s of [-1, 1]) {
    const wing = sheet([[0.05, 0.2, 0.05, -0.2, 0.02], [0.25, 0.25, 0.24, -0.2, 0.045], [0.5, 0.26, 0.46, -0.19, 0.06], [0.72, 0.19, 0.68, -0.17, 0.065], [0.84, 0.12, 0.8, -0.1, 0.066]].map(([a, az, e, bz, y]) => [a * s, az, e * s, bz, y]), 0.017, dark)
    parts.push(wing)
    // Five long feathers spread like fingers at the tip.
    for (let k = 0; k < 5; k++) {
      const a = lerp(0.42, -0.62, k / 4), root = [0.78 * s, lerp(0.1, -0.07, k / 4)], long = 0.34 - Math.abs(k - 1.4) * 0.035, dx = Math.cos(a) * s, dz = Math.sin(a), row = (t, w) => [root[0] + dx * long * t - dz * w * s, root[1] + dz * long * t + Math.abs(dx) * w, root[0] + dx * long * t + dz * w * s, root[1] + dz * long * t - Math.abs(dx) * w, 0.066 + t * t * 0.05]
      parts.push(sheet([row(0, 0.026), row(0.5, 0.03), row(0.85, 0.022), row(1, 0.006)], 0.004, '#22160d'))
    }
  }
  const g = mergeGeometries(parts.map((q) => q.index ? q : q)), p = g.attributes.position
  g.setAttribute('aWing', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => Math.max(0, Math.abs(p.getX(i)) - 0.07)), 1))
  g.computeVertexNormals()
  return g
}
export const eagleUniforms = { uBeat: { value: 0 }, uTime: world.uTime }
export function eagleMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, fog: false })
  m.customProgramCacheKey = () => 'eagle'
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, eagleUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWing;\nuniform float uBeat, uTime;')
      // Held in a shallow V, trembling at the tips, with a few slow beats now and then.
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += aWing * (0.16 + sin(uTime * 5.2 - aWing * 1.4) * 0.62 * uBeat) + aWing * aWing * (0.1 + sin(uTime * 11.0 + position.z * 4.0) * 0.012);')
  }
  return m
}
