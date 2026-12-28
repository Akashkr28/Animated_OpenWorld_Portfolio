import { Color, Vector2, Vector3 } from 'three'

// Shared by every shader. environment.js animates them each frame.
export const world = {
  uTime: { value: 0 },
  uTop: { value: new Color('#6db6e6') },
  uHorizon: { value: new Color('#ffe0bd') },
  uSunColor: { value: new Color('#fff1d6') },
  uSunDir: { value: new Vector3(0.5, 0.6, 0.4).normalize() },
  uMoonDir: { value: new Vector3(-0.5, 0.6, 0.3).normalize() },
  uNight: { value: 0 },
  uCloud: { value: 0.1 },
  uRain: { value: 0 },
  uWet: { value: 0 },
  uWind: { value: 0.2 },
  uWindDir: { value: new Vector2(0.8, 0.6) },
  uBlown: { value: new Vector2() }, // how far the wind has carried things so far. Add this up, never multiply wind by time: a change in the wind would throw everything sideways
  uGale: { value: 0 }, // a winter storm, 0 to 1
  uFlash: { value: 0 },
  uFocus: { value: 7.6 }, // camera-to-character distance
  uFogNear: { value: 90 },
  uFogFar: { value: 430 },
  // Seasons, each 0 to 1. Together they always add up to 1, also while one turns into the next.
  uSpring: { value: 0 },
  uSummer: { value: 0 },
  uAutumn: { value: 0 },
  uSnow: { value: 0 },
}

// Snow lies on the mountain top all year. How much, for a height above the sea.
export const LASTING = [30, 36.5]
export const lastingSnow = (y) => { const t = Math.min(1, Math.max(0, (y - LASTING[0]) / (LASTING[1] - LASTING[0]))); return t * t * (3 - 2 * t) }
export const LASTING_GLSL = `smoothstep(${LASTING[0].toFixed(1)}, ${LASTING[1].toFixed(1)}, y)`

// Seasonal colouring shared by the ground, plants and rocks. Fragment shaders only.
export const SEASON_GLSL = /* glsl */ `
  uniform float uSpring, uAutumn, uSnow;
  float snowAt(float y) { return max(uSnow, ${LASTING_GLSL}); }
  vec3 seasonWorldNormal(vec3 viewNormal) { return normalize((vec4(viewNormal, 0.0) * viewMatrix).xyz); }
  vec3 seasonWorldPos(vec3 viewPos) { return cameraPosition + (vec4(viewPos, 0.0) * viewMatrix).xyz; }
  float seasonHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // Leaves turn amber, gold and red, one colour per tree-sized patch.
  vec3 autumnLeaves(vec3 c, vec3 at, float amount) {
    float h = seasonHash(floor(at.xz * 0.2));
    float inside = seasonHash(floor(at.xz * 1.3) + floor(at.y * 1.1)); // and not every leaf of it at once
    vec3 leaf = h < 0.36 ? vec3(0.9, 0.34, 0.05) : h < 0.72 ? vec3(0.72, 0.1, 0.045) : vec3(0.94, 0.55, 0.08);
    leaf = mix(leaf, h < 0.36 ? vec3(0.95, 0.52, 0.09) : h < 0.72 ? vec3(0.88, 0.26, 0.05) : vec3(0.92, 0.4, 0.06), inside * 0.8);
    float light = dot(c, vec3(0.3, 0.59, 0.11));
    return mix(c, leaf * (0.45 + light * 1.4), amount);
  }
  // Grass and moss dry out to straw.
  vec3 autumnDry(vec3 c, float amount) {
    float green = clamp((c.g - max(c.r, c.b)) * 6.0, 0.0, 1.0);
    float light = dot(c, vec3(0.3, 0.59, 0.11));
    return mix(c, vec3(0.55, 0.47, 0.22) * (0.55 + light * 1.1), amount * green);
  }
  // Snow settles on whatever faces the sky.
  vec3 snowCover(vec3 c, vec3 up, float amount) {
    float settle = smoothstep(0.2, 0.75, up.y);
    return mix(c, vec3(0.8, 0.84, 0.92) * (0.82 + 0.18 * settle), amount * settle);
  }
`

// Snow and autumn colour for plain lit materials, such as rocks and tufts.
export function addSeasonal(material, { dry = false } = {}) {
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey?.() ?? ''
  material.customProgramCacheKey = () => `${key}-season-${dry}`
  material.onBeforeCompile = (shader, renderer) => {
    previous?.(shader, renderer)
    Object.assign(shader.uniforms, { uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow })
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SEASON_GLSL}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${dry ? `diffuseColor.rgb = autumnDry(diffuseColor.rgb, uAutumn);
        // Plants don't stay green under snow. They go the colour of straw, rimed with frost.
        float frost_ = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.42, 0.37, 0.28), vec3(0.8, 0.85, 0.92), 0.62) * (0.6 + frost_ * 1.1), uSnow * 0.95);` : ''}
        diffuseColor.rgb = snowCover(diffuseColor.rgb, seasonWorldNormal(normal), uSnow * 0.92);`)
  }
  return material
}

export const SKY_GLSL = /* glsl */ `
  uniform vec3 uTop, uHorizon, uSunColor, uSunDir, uMoonDir;
  uniform float uNight, uCloud, uFlash;
  vec3 skyGradient(vec3 d) {
    return mix(uHorizon, uTop, pow(clamp(d.y * 1.4, 0.0, 1.0), 0.6));
  }
`

// Bends instanced plants in world space, with gust fronts rolling across the island.
export function addSway(material, strength = 0.05) {
  // The strength is baked into the shader, so each value needs its own compiled program.
  material.customProgramCacheKey = () => `sway-${strength}`
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = world.uTime
    shader.uniforms.uWind = world.uWind
    shader.uniforms.uGale = world.uGale
    shader.uniforms.uWindDir = world.uWindDir
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uGale;\nuniform vec2 uWindDir;')
      .replace('#include <project_vertex>', `
        vec3 root = instanceMatrix[3].xyz;
        // Shrinks away right in front of the lens, where a tuft would fill the screen.
        transformed *= smoothstep(1.4, 4.0, distance(root, cameraPosition));
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        float front = sin(dot(root.xz, uWindDir) * 0.05 - uTime * 1.7) * 0.5 + 0.5;
        float gust = uWind * (0.3 + front * front * 1.5) + uGale * (0.15 + front * 0.3);
        float bend = transformed.y * transformed.y * ${strength.toFixed(4)};
        float flutter = sin(uTime * 7.0 + root.x + transformed.y * 2.0 + transformed.x * 3.0);
        mvPosition.xz += uWindDir * bend * (gust * 2.4 + sin(uTime * 1.3 + root.z) * 0.2);
        mvPosition.xz += vec2(-uWindDir.y, uWindDir.x) * bend * flutter * gust * 0.35;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`)
  }
  return material
}

// Trees move in layers: the trunk leans with gusts, each branch swings on its own beat, and the
// leaves shiver. aWind.x is how free a vertex is (0 at the trunk, 1 at a leaf tip) and aWind.y its
// beat. Wood stores a negative beat, so shaders can tell it from foliage.
export function addTreeSway(material, strength = 0.05) {
  material.customProgramCacheKey = () => `tree-sway-${strength}`
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = world.uTime
    shader.uniforms.uWind = world.uWind
    shader.uniforms.uGale = world.uGale
    shader.uniforms.uWindDir = world.uWindDir
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aWind;
        uniform float uTime, uWind, uGale;
        uniform vec2 uWindDir;
        varying float vLeaf, vTip;`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        vec3 root = instanceMatrix[3].xyz;
        vLeaf = step(0.0, aWind.y);
        vTip = clamp(aWind.x, 0.0, 1.0);
        float front = sin(dot(root.xz, uWindDir) * 0.05 - uTime * 1.7) * 0.5 + 0.5;
        float gust = uWind * (0.3 + front * front * 1.5);
        float bend = transformed.y * transformed.y * ${strength.toFixed(4)};
        // A blizzard holds the whole tree over, heaving further with each gust and never standing straight.
        float over = bend * (gust * 2.4 + sin(uTime * 1.3 + root.z) * 0.2 + uGale * (5.6 + front * 5.2 + sin(uTime * 2.7 + root.x) * 0.7));
        mvPosition.xz += uWindDir * over;
        mvPosition.y -= over * over / max(transformed.y * 2.0, 1.0);
        gust += uGale * 0.55;

        float beat = abs(aWind.y) * 6.283 + root.x * 0.7 + root.z * 0.4;
        float swing = sin(uTime * (1.5 + abs(aWind.y) * 0.9) + beat);
        mvPosition.xz += uWindDir * aWind.x * gust * (0.3 + swing * 0.22);
        mvPosition.y += aWind.x * swing * (0.018 + gust * 0.16);

        float shiver = sin(uTime * 8.5 + beat * 3.0 + transformed.x * 2.1 + transformed.z * 1.7);
        mvPosition.xyz += vec3(shiver, shiver * 0.6, -shiver) * aWind.x * aWind.x * vLeaf * (0.012 + gust * 0.075);

        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`)
  }
  return material
}
