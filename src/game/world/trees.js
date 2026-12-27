import * as THREE from 'three'
import { mulberry32 } from './heightfield'
import { addTreeSway, SEASON_GLSL, world } from './uniforms'
import { snowMap } from './textures'

// One painted atlas supplies every tree, so realistic foliage costs no image downloads.
const TILE = 512
const COLS = 3, ROWS = 2
export const NEEDLES = 0, BARK = 4
const LEAVES = 1, BLOSSOM = 2, FROND = 3

function paintNeedles(ctx, rand) {
  const greens = ['#1d4a2d', '#27593a', '#2f6b3f', '#3a7d48', '#4b8f50']
  ctx.lineCap = 'round'
  const twig = (x, y, angle, length, width) => {
    const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length
    ctx.strokeStyle = '#3b2c20'
    ctx.lineWidth = width
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke()
    const count = Math.round(length / 3.2)
    for (let i = 0; i < count; i++) {
      const t = i / count, px = x + (ex - x) * t, py = y + (ey - y) * t
      for (const side of [-1, 1]) {
        const a = angle + side * (0.5 + rand() * 0.35), l = 17 + rand() * 11
        ctx.strokeStyle = greens[Math.floor(rand() * greens.length)]
        ctx.lineWidth = 1.7 + rand() * 1.5
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); ctx.stroke()
      }
    }
  }
  const mid = TILE / 2
  for (let i = 0; i < 24; i++) {
    const t = i / 24, y = TILE * 0.95 - t * TILE * 0.86
    const reach = TILE * 0.42 * Math.sin(Math.min(1, (1 - t) * 1.25 + 0.06) * Math.PI * 0.62)
    for (const side of [-1, 1]) twig(mid, y, -Math.PI / 2 + side * (0.72 + rand() * 0.22), reach * (0.8 + rand() * 0.3), 3)
  }
  twig(mid, TILE * 0.97, -Math.PI / 2, TILE * 0.92, 5)
}

function paintCluster(ctx, rand, count, draw) {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * TILE * 0.44 * (0.82 + Math.sin(a * 5) * 0.12)
    draw(TILE / 2 + Math.cos(a) * r, TILE / 2 + Math.sin(a) * r, r / (TILE * 0.44), i / count)
  }
}

function paintLeaves(ctx, rand) {
  const colors = ['#2f6a2f', '#3b7d33', '#4c8f3a', '#5fa045', '#73b24f']
  paintCluster(ctx, rand, 420, (x, y, _, order) => {
    const a = rand() * Math.PI * 2, l = 19 + rand() * 11
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    ctx.fillStyle = colors[Math.min(4, Math.floor(order * 3.2 + rand() * 2))]
    ctx.beginPath()
    ctx.moveTo(-l, 0)
    ctx.quadraticCurveTo(0, -l * 0.55, l, 0)
    ctx.quadraticCurveTo(0, l * 0.55, -l, 0)
    ctx.fill()
    ctx.strokeStyle = 'rgba(25,55,25,.5)'
    ctx.lineWidth = 1.2
    ctx.beginPath(); ctx.moveTo(-l, 0); ctx.lineTo(l, 0); ctx.stroke()
    ctx.restore()
  })
}

function paintBlossom(ctx, rand) {
  const petals = ['#f7a6c1', '#ffbdd2', '#ffd3e1', '#ffe6ee']
  paintCluster(ctx, rand, 150, (x, y) => {
    ctx.fillStyle = '#c96f90'
    ctx.beginPath(); ctx.arc(x, y, 21, 0, 7); ctx.fill()
  })
  paintCluster(ctx, rand, 330, (x, y, _, order) => {
    const size = 9 + rand() * 5
    ctx.fillStyle = petals[Math.min(3, Math.floor(order * 3 + rand() * 1.6))]
    const turn = rand() * 6
    for (let k = 0; k < 5; k++) {
      const a = turn + (k / 5) * Math.PI * 2
      ctx.beginPath()
      ctx.ellipse(x + Math.cos(a) * size * 0.8, y + Math.sin(a) * size * 0.8, size * 0.72, size * 0.5, a, 0, 7)
      ctx.fill()
    }
    ctx.fillStyle = '#d6577c'
    ctx.beginPath(); ctx.arc(x, y, size * 0.26, 0, 7); ctx.fill()
  })
}

function paintFrond(ctx, rand) {
  const mid = TILE / 2
  const greens = ['#2d7038', '#38823f', '#469449', '#57a654']
  ctx.lineCap = 'round'
  for (let i = 0; i < 62; i++) {
    const t = i / 62, y = TILE * 0.97 - t * TILE * 0.92
    // Leaflets all the way to the tip. (This once went negative near the end, whose root isn't a
    // number, so the last quarter of every frond was a bare stem.)
    const length = TILE * 0.45 * Math.max(0, Math.sin((0.14 + t * 0.84) * Math.PI)) ** 0.7
    for (const side of [-1, 1]) {
      ctx.strokeStyle = greens[Math.floor(rand() * greens.length)]
      ctx.lineWidth = 5 + rand() * 2.5
      const ex = mid + side * length, ey = y - length * 0.5
      ctx.beginPath(); ctx.moveTo(mid, y)
      ctx.quadraticCurveTo(mid + side * length * 0.55, y - length * 0.2, ex, ey)
      ctx.stroke()
    }
  }
  ctx.strokeStyle = '#7e8b40'
  ctx.lineWidth = 6
  ctx.beginPath(); ctx.moveTo(mid, TILE); ctx.lineTo(mid, TILE * 0.07); ctx.stroke()
}

function paintBark(ctx, rand) {
  ctx.fillStyle = '#c4b6a6'
  ctx.fillRect(0, 0, TILE, TILE)
  for (let i = 0; i < 300; i++) {
    let x = rand() * TILE, y = rand() * TILE
    const dark = rand() > 0.38
    ctx.strokeStyle = dark ? `rgba(60,44,32,${0.16 + rand() * 0.3})` : `rgba(226,214,196,${0.14 + rand() * 0.24})`
    ctx.lineWidth = 2 + rand() * 7
    ctx.beginPath(); ctx.moveTo(x, y)
    for (let k = 0; k < 6; k++) {
      x += (rand() - 0.5) * 20
      y += 16 + rand() * 30
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
}

function buildAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = TILE * COLS
  canvas.height = TILE * ROWS
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const rand = mulberry32(2024)
  ;[paintNeedles, paintLeaves, paintBlossom, paintFrond, paintBark].forEach((paint, tile) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect((tile % COLS) * TILE, Math.floor(tile / COLS) * TILE, TILE, TILE)
    ctx.clip()
    ctx.translate((tile % COLS) * TILE, Math.floor(tile / COLS) * TILE)
    paint(ctx, rand)
    ctx.restore()
  })

  // Empty pixels take their tile's average colour, or mipmaps would darken every leaf edge.
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  for (let tile = 0; tile < COLS * ROWS; tile++) {
    const x0 = (tile % COLS) * TILE, y0 = Math.floor(tile / COLS) * TILE
    const sum = [0, 0, 0]
    let n = 0
    for (let y = y0; y < y0 + TILE; y += 3) {
      for (let x = x0; x < x0 + TILE; x += 3) {
        const o = (y * width + x) * 4
        if (data[o + 3] > 200) { sum[0] += data[o]; sum[1] += data[o + 1]; sum[2] += data[o + 2]; n++ }
      }
    }
    if (!n) continue
    for (let y = y0; y < y0 + TILE; y++) {
      for (let x = x0; x < x0 + TILE; x++) {
        const o = (y * width + x) * 4
        if (data[o + 3] < 16) { data[o] = sum[0] / n; data[o + 1] = sum[1] / n; data[o + 2] = sum[2] / n; data[o + 3] = 0 }
      }
    }
  }
  // A clear margin round each tile, or its neighbour's edge bleeds in as stray lines at a distance.
  const MARGIN = 12
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const tx = x % TILE, ty = y % TILE, tile = Math.floor(y / TILE) * COLS + Math.floor(x / TILE)
    if (tile !== BARK && Math.min(tx, ty, TILE - 1 - tx, TILE - 1 - ty) < MARGIN) data[(y * width + x) * 4 + 3] = 0
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export const V = (x, y, z) => new THREE.Vector3(x, y, z)
export const UP = V(0, 1, 0)

export class TreeMesh {
  positions = []; normals = []; colors = []; uvs = []; wind = []; indices = []

  vertex(p, n, c, tile, s, t, flex = 0, beat = -0.001) {
    this.wind.push(flex, beat)
    this.positions.push(p.x, p.y, p.z)
    this.normals.push(n.x, n.y, n.z)
    this.colors.push(c.r, c.g, c.b)
    this.uvs.push(((tile % COLS) + s) / COLS, (Math.floor(tile / COLS) + t) / ROWS)
    return this.positions.length / 3 - 1
  }

  tube(points, radii, color, sides = 7, flex = 0) {
    const start = this.positions.length / 3
    const across = V(1, 0, 0)
    points.forEach((p, i) => {
      const dir = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize()
      const a = across.clone().sub(dir.clone().multiplyScalar(across.dot(dir))).normalize()
      const b = dir.clone().cross(a)
      for (let k = 0; k <= sides; k++) {
        const angle = (k / sides) * Math.PI * 2
        const n = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle))
        const s = Math.abs((k / sides) * 2 - 1) * 0.96 + 0.02 // mirrored, so the seam never shows
        const t = Math.abs(((p.y * 0.2) % 2) - 1) * 0.96 + 0.02
        this.vertex(p.clone().addScaledVector(n, radii[i]), n, color, BARK, s, t, flex)
      }
    })
    for (let i = 0; i < points.length - 1; i++) {
      for (let k = 0; k < sides; k++) {
        const a = start + i * (sides + 1) + k, c = a + sides + 1
        this.indices.push(a, c, a + 1, a + 1, c, c + 1)
      }
    }
  }

  // A bendable foliage card. Normals point away from `center`, so light wraps the crown like a solid mass.
  card(origin, dir, side, length, width, tile, { droop = 0, segments = 1, center, near, far, flex = [0, 1] }) {
    const start = this.positions.length / 3
    const beat = Math.abs(Math.sin(origin.x * 12.9 + origin.y * 37.7 + origin.z * 78.2) * 43.758) % 1
    const color = new THREE.Color()
    for (let k = 0; k <= segments; k++) {
      const a = k / segments
      const spine = origin.clone().addScaledVector(dir, length * a).addScaledVector(UP, -droop * length * a * a)
      color.copy(near).lerp(far, a)
      for (const edge of [0, 1]) {
        const p = spine.clone().addScaledVector(side, (edge - 0.5) * width)
        const n = p.clone().sub(center).normalize().addScaledVector(UP, 0.35).normalize()
        this.vertex(p, n, color, tile, 0.01 + edge * 0.98, 0.985 - a * 0.97, flex[0] + (flex[1] - flex[0]) * a, beat)
      }
    }
    for (let k = 0; k < segments; k++) {
      const a = start + k * 2
      this.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.wind, 2))
    g.setIndex(this.indices)
    return g
  }
}

export const shade = (value) => new THREE.Color(value, value, value)
export const tint = (hex, value = 1) => new THREE.Color(hex).multiplyScalar(value)

// A forked, slightly crooked branching structure. Returns the twig ends to hang foliage on.
function branches(m, rand, start, dir, length, radius, depth, color, ends) {
  const mid = start.clone().addScaledVector(dir, length * 0.5).add(V((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3) .multiplyScalar(length * 0.5))
  const end = start.clone().addScaledVector(dir, length).add(V((rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.4).multiplyScalar(length * 0.5))
  m.tube([start, mid, end], [radius, radius * 0.82, radius * 0.62], color, depth > 1 ? 6 : 4, (3 - depth) * 0.14)
  if (depth === 0) { ends.push(end); return }
  const forks = depth === 3 ? 4 : 2 + (rand() > 0.55 ? 1 : 0)
  for (let i = 0; i < forks; i++) {
    const angle = (i / forks) * Math.PI * 2 + rand() * 1.2
    const spread = 0.62 + rand() * 0.3
    const next = dir.clone().addScaledVector(V(Math.cos(angle), 0, Math.sin(angle)), spread).add(V(0, 0.18, 0)).normalize()
    branches(m, rand, end, next, length * (0.66 + rand() * 0.14), radius * 0.62, depth - 1, color, ends)
  }
}

function crown(m, rand, ends, tile, cardSize, perEnd, center, low, high) {
  const top = Math.max(...ends.map((e) => e.y)), bottom = Math.min(...ends.map((e) => e.y))
  const reach = Math.max(...ends.map((e) => e.distanceTo(center)))
  for (const end of ends) {
    for (let i = 0; i < perEnd; i++) {
      const dir = V(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize()
      const side = dir.clone().cross(V(rand() - 0.5, rand() - 0.5, rand() - 0.5)).normalize()
      const size = cardSize * (0.8 + rand() * 0.45)
      const at = end.clone().add(V(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(cardSize * 0.5)) // always overlapping its twig
      const height = (at.y - bottom) / (top - bottom + 0.01)
      // Light barely reaches the middle of a crown, which gives it depth.
      const depth = 0.6 + Math.min(1, at.distanceTo(center) / reach) ** 2 * 0.5
      const c = low.clone().lerp(high, Math.min(1, height * 0.8 + rand() * 0.25)).multiplyScalar(depth)
      m.card(at.addScaledVector(dir, -size / 2), dir, side, size, size, tile, { center, near: c, far: c, flex: [0.75, 1] })
    }
  }
}

function oak(rand, dense) {
  const m = new TreeMesh()
  const ends = []
  branches(m, rand, V(0, 0, 0), V(0, 1, 0), 3 + rand() * 0.7, 0.36, 3, tint('#9a8068', 1.25), ends)
  const center = ends.reduce((c, e) => c.add(e), V(0, 0, 0)).multiplyScalar(1 / ends.length)
  center.y -= 1.3
  crown(m, rand, ends, LEAVES, 2.1, dense ? 3 : 2, center, shade(0.5), shade(1.14))
  return m.geometry()
}

function blossom(rand, dense) {
  const m = new TreeMesh()
  const ends = []
  branches(m, rand, V(0, 0, 0), V(0.08, 1, 0).normalize(), 2.2 + rand() * 0.5, 0.2, 3, tint('#7c5f5c', 1.2), ends)
  const center = ends.reduce((c, e) => c.add(e), V(0, 0, 0)).multiplyScalar(1 / ends.length)
  center.y -= 1
  crown(m, rand, ends, BLOSSOM, 1.55, dense ? 3 : 2, center, shade(0.66), shade(1.12))
  return m.geometry()
}

function palm(rand, dense) {
  const m = new TreeMesh()
  const height = 7 + rand() * 1.8, bend = 1.2 + rand() * 1.1
  // Every old frond left a ring, each one flaring out a little over the next.
  const rings = dense ? 20 : 7
  const trunk = Array.from({ length: rings + 1 }, (_, i) => {
    const t = i / rings
    return V(t * t * bend, t * height, 0)
  })
  const girth = trunk.map((_, i) => { const t = i / rings; return (0.145 + 0.075 * (1 - t) + 0.13 * Math.exp(-t * 11)) * (dense ? (i % 2 ? 1.09 : 0.93) : 1) })
  m.tube(trunk, girth, tint('#a8947a', 1.05), dense ? 8 : 7)
  const top = trunk[rings]
  const count = dense ? 15 : 10
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + rand() * 0.3
    const lift = 0.2 + (i % 3) * 0.32
    const out = V(Math.cos(angle), lift, Math.sin(angle)).normalize()
    const side = V(-Math.sin(angle), 0.12, Math.cos(angle)).normalize()
    m.card(top, out, side, 3.5 + rand() * 0.9, 1.75, FROND, {
      droop: 0.62 + rand() * 0.28, segments: 4, center: top.clone().add(V(0, -1.2, 0)), near: shade(0.72), far: shade(1.12),
    })
  }
  return m.geometry()
}

// Pine parts carry a coat: 0 the shaded underside, 1 needles, 2 lying snow, 3 anything solid. Snow
// pads sink back into the bough when it isn't winter.
const COAT_VERTEX = ['#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= aDrop * (1.0 - uSnow);\nvCoat = aCoat;']
const withCoat = (shader) => {
  shader.uniforms.uSnow = world.uSnow
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aCoat;\nattribute vec3 aDrop;\nuniform float uSnow;\nvarying float vCoat;')
    .replace(...COAT_VERTEX)
}

// Passes on each leaf cluster's own number, 0 to 1, so clusters can fall one by one.
const withBeat = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vBeat;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBeat = aWind.y;')
}

// `kind` is 'pine', 'evergreen', 'leafy' (turns in autumn and thins in winter) or 'blossom'.
function foliageMaterial(map, sway, kind) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42 })
  addTreeSway(material, sway)
  const bend = material.onBeforeCompile
  material.customProgramCacheKey = () => `foliage-${sway}-${kind}`
  material.onBeforeCompile = (shader, renderer) => {
    bend(shader, renderer)
    Object.assign(shader.uniforms, {
      uFocus: world.uFocus, uSunDir: world.uSunDir, uSunColor: world.uSunColor, uNight: world.uNight, uCloud: world.uCloud,
      uSpring: world.uSpring, uSummer: world.uSummer, uAutumn: world.uAutumn, uSnow: world.uSnow,
    })
    shader.uniforms.uSnowMap = snowMap.uSnowMap
    if (kind === 'pine') withCoat(shader)
    else withBeat(shader)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${SEASON_GLSL}
        uniform float uFocus, uNight, uCloud, uSummer;
        uniform vec3 uSunDir, uSunColor;
        varying float vLeaf, vTip;
        uniform sampler2D uSnowMap;
        ${kind === 'pine' ? 'varying float vCoat;' : 'varying float vBeat;'}`)
      // Dissolves anything between the camera and the character, so the woods stay playable.
      .replace('#include <map_fragment>', `
        vec3 viewPos = -vViewPosition;
        // Right up to him and a step past, so he's never left among the last few boughs.
        float nearer = 1.0 - smoothstep(uFocus + 0.5, uFocus + 1.5, -viewPos.z);
        float corridor = 1.0 - smoothstep(2.0, 4.0, length(viewPos.xy));
        float hide = max(nearer * corridor, 1.0 - smoothstep(3.0, 6.0, -viewPos.z));
        // It goes a leaf-sized patch at a time. Fading by pixel showed up as a grid of dots.
        vec3 clearAt = seasonWorldPos(-vViewPosition);
        float patch_ = texture2D(uSnowMap, (clearAt.xz + clearAt.yy * vec2(0.8, 0.6)) / 2.1).b * 0.7 + texture2D(uSnowMap, (clearAt.zy + clearAt.xx * 0.7) / 0.9).b * 0.3;
        // Trunks and branches cut away along one clean line. Torn patches of bark look broken.
        if (vLeaf < 0.5 ? hide > 0.5 : hide > clamp((patch_ - 0.12) * 1.45, 0.02, 0.98)) discard;
        ${kind === 'leafy' || kind === 'blossom' ? `// Leaves fall whole clusters at a time. Thinning each one left scraps hanging in the air.
        if (vLeaf > 0.5 && vBeat < uSnow * 1.02) discard;` : ''}
        #include <map_fragment>
        vec3 seasonAt = seasonWorldPos(-vViewPosition);
        ${kind === 'blossom' ? `
        // Blossom is pink only in spring. The rest of the year these are ordinary leafy trees.
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.5, 0.2) * (0.5 + l * 1.3), (1.0 - uSpring) * vLeaf) ;` : ''}
        ${kind === 'pine' ? `// Fresh growth at the end of each bough is paler and yellower.
        if (vCoat < 1.5) diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.6, 1.24, 0.86), (diffuseColor.rgb + vec3(0.014, 0.02, 0.002)) * vec3(3.1, 2.1, 1.05), smoothstep(0.55, 1.0, vTip) * (0.45 + vCoat * 0.4));` : ''}
        ${kind === 'pine' ? 'if (vCoat > 1.5 && vCoat < 2.5 && uSnow < 0.12) discard;\n        if (vCoat > 1.5) diffuseColor = vec4(vColor.rgb, 1.0);' : ''}
        // New leaves are pale and yellowish. By high summer they've darkened and thickened.
        diffuseColor.rgb *= mix(vec3(1.0), ${kind === 'pine' ? 'vec3(1.28, 1.16, 0.95), uSpring * vLeaf) * mix(vec3(1.0), vec3(0.78, 0.86, 0.84), uSummer * vLeaf)' : kind === 'blossom' ? 'vec3(0.2, 0.29, 0.15), uSummer * vLeaf)' : 'vec3(1.5, 1.32, 0.8), uSpring * vLeaf) * mix(vec3(1.0), vec3(0.5, 0.64, 0.45), uSummer * vLeaf)'};
        ${kind === 'leafy' || kind === 'blossom' ? `
        diffuseColor.rgb = autumnLeaves(diffuseColor.rgb, seasonAt, uAutumn * vLeaf);
` : ''}`)
      // Both faces of a card share one normal; flipping it per face makes crowns flicker.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      // Mipmaps thin out alpha, so distant trees would go bald without this boost.
      .replace('#include <alphatest_fragment>', `
        float texels = max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * ${(TILE * COLS).toFixed(1)};
        diffuseColor.a *= 1.0 + max(log2(max(texels, 1.0)), 0.0) * 0.32;
        #include <alphatest_fragment>`)
      // Snow settles on the tops of branches and crowns.
      .replace('#include <normal_fragment_maps>', kind === 'pine' ? `#include <normal_fragment_maps>
        vec3 snowTex = texture2D(uSnowMap, (seasonAt.xz + seasonAt.yy * 0.6) / 1.6).rgb;
        vec3 pineUp = seasonWorldNormal(normal);
        // Heavy pads on the boughs, a broken dusting on the needles round them, nothing beneath.
        float settle = vCoat > 2.5 ? smoothstep(0.35, 0.62, pineUp.y + (snowTex.b - 0.4) * 0.7) : vCoat > 1.5 ? 1.0
          : vCoat > 0.5 ? smoothstep(0.55, 0.95, pineUp.y * 0.8 + (snowTex.b - 0.42) * 1.1) * 0.8 : 0.0;
        settle *= uSnow;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.92) * (0.72 + snowTex.b * 0.5), settle);
        if (vCoat > 1.5) normal = normalize(normal + (viewMatrix * vec4(snowTex.r - 0.5, 0.0, snowTex.g - 0.5, 0.0)).xyz * 0.7 * settle);` : `#include <normal_fragment_maps>
        diffuseColor.rgb = snowCover(diffuseColor.rgb, seasonWorldNormal(normal), uSnow * 0.85);`)
      // Sunlight glows through leaves when you look towards it.
      .replace('#include <opaque_fragment>', `
        vec3 sunView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        float facing = max(dot(normalize(vViewPosition), -sunView), 0.0);
        float glow = pow(facing, 3.0) * vLeaf * (1.0 - uNight) * (1.0 - uCloud * 0.8);
        outgoingLight += diffuseColor.rgb * uSunColor * vec3(1.0, 1.04, 0.82) * glow * 0.75;
        // Needles and leaves aren't solid. Sun strikes the far side and comes through, tinted, most of all
        // out at the tips. Light also comes back up off the ground, so the undersides are never black.
        vec3 leafN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float through = max(dot(leafN, -uSunDir) * 0.7 + 0.3, 0.0), day = 1.0 - uNight, up_ = smoothstep(-0.02, 0.2, uSunDir.y);
        outgoingLight += diffuseColor.rgb * uSunColor * vec3(1.08, 1.12, 0.62) * through * up_ * vLeaf * (0.16 + vTip * 0.4) * (1.0 - uCloud * 0.75);
        vec3 bounce = mix(vec3(0.42, 0.45, 0.3), vec3(0.62, 0.66, 0.72), uSnow) * day * (1.0 - uCloud * 0.35) + vec3(0.1, 0.15, 0.27) * uNight;
        outgoingLight += diffuseColor.rgb * bounce * (0.75 - leafN.y * 0.35) * mix(0.55, 1.0, vLeaf);
        #include <opaque_fragment>`)
  }
  return material
}

function depthMaterial(map, sway, kind) {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42, side: THREE.DoubleSide })
  addTreeSway(material, sway)
  if (kind === 'pine') {
    const bend = material.onBeforeCompile
    material.customProgramCacheKey = () => `pine-depth-${sway}`
    material.onBeforeCompile = (shader, renderer) => { bend(shader, renderer); withCoat(shader) }
  } else if (kind !== 'evergreen') {
    // Fallen leaves cast no shadow either.
    const bend = material.onBeforeCompile
    material.customProgramCacheKey = () => `leaf-depth-${sway}`
    material.onBeforeCompile = (shader, renderer) => {
      bend(shader, renderer)
      withBeat(shader)
      shader.uniforms.uSnow = world.uSnow
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBeat, vLeaf;\nuniform float uSnow;')
        .replace('#include <map_fragment>', 'if (vLeaf > 0.5 && vBeat < uSnow * 1.02) discard;\n#include <map_fragment>')
    }
  }
  return material
}

export function buildTrees(dense) {
  const atlas = buildAtlas()
  const rand = mulberry32(99)
  const species = (make, sway, kind) => ({
    variants: [make(rand, dense), make(rand, dense), make(rand, dense)],
    material: foliageMaterial(atlas, sway, kind),
    depth: depthMaterial(atlas, sway, kind),
  })
  return {
    pine: { material: foliageMaterial(atlas, 0.0014, 'pine'), depth: depthMaterial(atlas, 0.0014, 'pine') },
    oak: species(oak, 0.0018, 'leafy'),
    blossom: species(blossom, 0.003, 'blossom'), palm: species(palm, 0.0024, 'evergreen'),
  }
}
