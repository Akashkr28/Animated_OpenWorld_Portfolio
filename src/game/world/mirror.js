import * as THREE from 'three'
import { world } from './uniforms'

// A small picture of the surroundings, taken from where the robot is (see Reflections.jsx). The
// robot's shell, the windows and the icicles read it. On phones they get a plain sky instead.
export const mirror = {
  uMirror: { value: new THREE.CubeTexture() },
  uMirrorOn: { value: 0 },
  uMirrorTop: world.uTop,
  uMirrorHorizon: world.uHorizon,
}
// Layer for things the picture leaves out. The main camera draws it on every device (GameCanvas.jsx).
export const NOT_REFLECTED = 1

export const MIRROR_GLSL = /* glsl */ `
  uniform samplerCube uMirror;
  uniform float uMirrorOn;
  uniform vec3 uMirrorTop, uMirrorHorizon;
  vec3 surroundings(vec3 d, float blur) {
    if (uMirrorOn < 0.5) return mix(uMirrorHorizon * (0.35 + 0.65 * smoothstep(-0.25, 0.1, d.y)), uMirrorTop, smoothstep(0.0, 0.7, d.y));
    return min(textureLod(uMirror, d, blur).rgb, vec3(6.0));
  }
`
