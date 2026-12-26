import * as THREE from 'three'

// Lamps, lit windows and flames. They light themselves, but stay below pure white and are shaded
// toward their edges, so a lamp still reads as a shape and not a hole in the picture.
const bulbs = new Map()

export function shaped(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace, vFrom;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 faceN = normal;
        #ifdef USE_INSTANCING
          faceN = mat3(instanceMatrix) * faceN;
        #endif
        vFace = normalMatrix * faceN;
        vFrom = -mvPosition.xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace, vFrom;')
      .replace('#include <opaque_fragment>', `
        float facing = abs(dot(normalize(vFace), normalize(vFrom)));
        // Hottest where it faces you, deeper and redder where it turns away.
        outgoingLight *= mix(vec3(0.5, 0.36, 0.26), vec3(1.0), smoothstep(0.1, 0.95, facing));
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'bulb'
  return material
}

export function bulb(hex, { always = false } = {}) {
  const key = `${hex}-${always}`
  if (!bulbs.has(key)) {
    const material = shaped(new THREE.MeshBasicMaterial({ color: hex }))
    material.userData = { base: new THREE.Color(hex), always }
    bulbs.set(key, material)
  }
  return bulbs.get(key)
}

const BY_DAY = 0.62, AFTER_DARK = 0.95
export function updateBulbs(dark) {
  for (const m of bulbs.values()) m.color.copy(m.userData.base).multiplyScalar(m.userData.always ? AFTER_DARK : BY_DAY + dark * (AFTER_DARK - BY_DAY))
}
