import * as THREE from 'three'
import { isTouchDevice } from '../../lib/device'

// The CC0 surface textures in public/textures (sources are listed there). They load in the
// background: until they arrive every surface shows its plain colour, so nothing waits for them.
const SIZE = isTouchDevice() ? 512 : 1024

// Same-sized images stacked in one texture, so a single material can pick a surface per part.
function stack(blank, srgb) {
  const t = new THREE.DataArrayTexture(new Uint8Array(blank.flat()), 1, 1, blank.length)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.needsUpdate = true
  return { value: t }
}
const flat = (v) => {
  const t = new THREE.DataTexture(new Uint8Array(v), 1, 1)
  t.needsUpdate = true
  return { value: t }
}

export const WOOD = 0, SHAKE = 1, STONE = 2, METAL = 3, BARK = 4, PLAIN = 5
// After the five surfaces, `uSurfDetail` holds two shared layers: AO for wood, shake and stone in
// red, green and blue, then the metal's AO in red, its metalness in green, and the bark's AO in blue.
export const AO_LAYER = 5, METAL_MASK = 6
const GREY = [170, 170, 170, 255], FLAT = [128, 128, 160, 255], OPEN = [255, 255, 255, 255] // GREY is 0.4 in linear light
export const surfaces = {
  uSurfColor: stack([GREY, GREY, GREY, GREY, GREY], true),
  uSurfDetail: stack([FLAT, FLAT, FLAT, FLAT, FLAT, OPEN, OPEN], false),
}
// The ground's six layers: grass, clover, soil, path, sand and shells. The detail stack has the normal
// map in red and green and height in blue.
const GROUND = ['grass', 'clover', 'soil', 'path', 'sand', 'shell']
export const groundMaps = { uGroundColor: stack(GROUND.map(() => GREY), true), uGroundDetail: stack(GROUND.map(() => [128, 128, 128, 255]), false) }
export const snowMap = { uSnowMap: flat([128, 128, 128, 255]) }
export const canvasMap = { uCanvas: flat([128, 128, 128, 255]) }
export const scratchMap = { uScratches: flat([0, 0, 0, 255]) }

// Tries a few times, because one dropped image would otherwise leave every surface plain.
async function loadImage(name, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error(`Could not load ${name}`))
        image.src = `/textures/${name}.webp${attempt > 1 ? `?again=${attempt}` : ''}`
      })
    } catch (error) {
      if (attempt >= tries) throw error
      await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
    }
  }
}

async function pixels(names) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const all = new Uint8Array(SIZE * SIZE * 4 * names.length)
  const images = await Promise.all(names.map((name) => loadImage(name)))
  images.forEach((image, i) => {
    ctx.drawImage(image, 0, 0, SIZE, SIZE)
    all.set(ctx.getImageData(0, 0, SIZE, SIZE).data, i * SIZE * SIZE * 4)
  })
  return all
}

function finish(texture, repeat = true) {
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}
async function fillStack(uniform, names) {
  const t = new THREE.DataArrayTexture(await pixels(names), SIZE, SIZE, names.length)
  t.colorSpace = uniform.value.colorSpace
  uniform.value.dispose()
  uniform.value = finish(t)
}
async function fill(uniform, name) {
  uniform.value = finish(new THREE.DataTexture(await pixels([name]), SIZE, SIZE))
}

// Each set stands alone, so losing one doesn't cost the others.
Promise.allSettled([
  fillStack(surfaces.uSurfColor, ['wood-color', 'shake-color', 'stone-color', 'metal-color', 'bark-color']),
  fillStack(surfaces.uSurfDetail, ['wood-normal', 'shake-normal', 'stone-normal', 'metal-normal', 'bark-normal', 'occlusion', 'metal-mask']),
  fillStack(groundMaps.uGroundColor, GROUND.map((n) => `ground-${n}-color`)),
  fillStack(groundMaps.uGroundDetail, GROUND.map((n) => `ground-${n}-detail`)),
  fill(snowMap.uSnowMap, 'snow'),
  fill(canvasMap.uCanvas, 'canvas'),
  fill(scratchMap.uScratches, 'scratches'),
]).then((sets) => sets.forEach(({ reason }) => reason && console.warn('A surface texture is missing, using plain colour for it.', reason)))

// Snow up close: crumbly lumps, fine grain and ice crystals. Shared by the ground and the cabin.
export const SNOW_GLSL = /* glsl */ `
  uniform sampler2D uSnowMap;
  vec3 snowHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  // How far the surface leans along each direction of its mapping, and how deep in a hollow it is.
  vec2 snowLean(vec2 uv, float near, out float pit) {
    vec3 lumps = texture2D(uSnowMap, uv / 1.7).rgb;
    vec3 grain = texture2D(uSnowMap, uv.yx / 0.31 + 0.37).rgb;
    vec2 tilt = (lumps.xy - 0.5) * 0.95 + (grain.yx - 0.5) * 0.75 * near;
    pit = mix(1.0, 0.72 + lumps.b * 0.45, 0.8) * mix(1.0, 0.86 + grain.b * 0.24, near);
    return tilt;
  }
  // Each crystal is a tiny mirror with its own tilt, so moving the camera lights different ones.
  float snowSparkle(vec3 at, vec3 view, float pixel) {
    float cell = max(0.012, exp2(ceil(log2(pixel * 1.6))));
    vec3 id = floor(at / cell), h = snowHash(id), inside = fract(at / cell) - 0.5;
    if (h.x < 0.955) return 0.0;
    float turn = fract(h.y + dot(view, h.zxy - 0.5) * 7.0);
    return smoothstep(0.86, 1.0, turn) * smoothstep(0.5, 0.15, length(inside)) * smoothstep(0.09, 0.02, pixel);
  }
`
