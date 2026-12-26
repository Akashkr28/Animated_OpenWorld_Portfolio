import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Ambient occlusion: how closed-in each spot is, so creases under eaves, steps and shutters go dark.
// It reads only the depth buffer, at half size, and stores [openness, distance]. AO_GLSL then
// smooths that over a few pixels while another effect is already running, so it needs no extra
// full-screen passes. That makes it several times cheaper than an off-the-shelf AO pass.
const RADIUS = 1.1 // metres
const SAMPLES = 9
const FADES = [28, 48] // metres from the camera

export class Occlusion {
  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false })
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { uDepth: { value: null }, uUnproject: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uScale: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform highp sampler2D uDepth;
        uniform mat4 uUnproject;
        uniform vec2 uTexel, uScale;
        varying vec2 vUv;
        vec3 at(vec2 uv) {
          // Half-size pixels fall between depth texels, so snap to one or flat ground gets striped.
          vec2 size = vec2(textureSize(uDepth, 0));
          uv = (floor(uv * size) + 0.5) / size;
          vec4 p = uUnproject * vec4(vec3(uv, texture2D(uDepth, uv).r) * 2.0 - 1.0, 1.0);
          return p.xyz / p.w;
        }
        void main() {
          vec3 p = at(vUv);
          float far = -p.z;
          gl_FragColor = vec4(1.0, far, 0.0, 1.0);
          if (far > ${FADES[1].toFixed(1)}) return;
          // The surface direction, from whichever neighbours lie on the same surface.
          vec3 l = p - at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0)) - p;
          vec3 d = p - at(vUv - vec2(0.0, uTexel.y)), u = at(vUv + vec2(0.0, uTexel.y)) - p;
          vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
          // A spiral of samples, turned by a different angle in each cell of a 4 by 4 pattern.
          vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
          float turn = mod(cell.x * 5.0 + cell.y * 4.0 + floor(cell.x * 0.5) * 2.0, 16.0) / 16.0 * 6.2832;
          vec2 reach = min(uScale * ${RADIUS.toFixed(2)} / far, vec2(0.16));
          float shut = 0.0;
          for (int i = 0; i < ${SAMPLES}; i++) {
            float k = (float(i) + 0.5) / ${SAMPLES.toFixed(1)}, a = turn + float(i) * 2.39996;
            vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * reach) - p;
            float d2 = dot(v, v);
            shut += max(dot(v, n) - 0.012 - far * 0.0016, 0.0) / (d2 + 0.02) * max(0.0, 1.0 - d2 / ${(RADIUS * RADIUS).toFixed(3)}) * (0.35 + k);
          }
          float open = 1.0 - clamp(shut * ${(4.2 / SAMPLES).toFixed(4)}, 0.0, 0.85);
          gl_FragColor.r = mix(open, 1.0, smoothstep(${FADES[0].toFixed(1)}, ${FADES[1].toFixed(1)}, far));
        }`,
    })
    this.quad = new FullScreenQuad(this.material)
  }

  setSize(width, height) {
    this.target.setSize(Math.max(1, width >> 1), Math.max(1, height >> 1))
    this.material.uniforms.uTexel.value.set(1 / this.target.width, 1 / this.target.height)
  }

  render(renderer, depth, camera) {
    const u = this.material.uniforms, m = camera.projectionMatrix.elements
    u.uDepth.value = depth
    u.uUnproject.value.copy(camera.projectionMatrixInverse)
    u.uScale.value.set(m[0] / 2, m[5] / 2)
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
  }

  dispose() {
    this.target.dispose()
    this.material.dispose()
    this.quad.dispose()
  }
}

export const AO_GLSL = /* glsl */ `
  uniform sampler2D uOcclusion;
  uniform vec2 uOcclusionTexel;
  // Averages the 4 by 4 pattern away, without letting shade leak between near and far things.
  float openness(vec2 uv, float far) {
    float sum = 0.0, weight = 0.0001;
    // Centred on a texel corner, the four blended reads cover the pattern exactly once.
    uv = floor(uv / uOcclusionTexel + 0.5) * uOcclusionTexel;
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(float(i % 2) * 2.0 - 1.0, float(i / 2) * 2.0 - 1.0);
      vec2 s = texture2D(uOcclusion, uv + o * uOcclusionTexel).rg;
      float w = 1.0 / (0.02 + abs(s.g - far) / far);
      sum += s.r * w;
      weight += w;
    }
    return sum / weight;
  }
`
