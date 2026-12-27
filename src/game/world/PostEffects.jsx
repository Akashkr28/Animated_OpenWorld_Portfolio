import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, Effect, EffectAttribute, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { env } from './environment'
import { AO_GLSL, Occlusion } from './occlusion'
import { player } from '../player/playerState'
import { world } from './uniforms'

// Colour moods through the day: shadow tint, highlight tint, saturation, contrast and exposure.
// Dim scenes get more exposure, because the film curve trims their darkest tones.
const v = (r, g, b) => new THREE.Vector3(r, g, b)
const NIGHT = { shadow: v(0.9, 0.95, 1.1), light: v(0.98, 1, 1.06), saturation: 1.02, contrast: 1.0, exposure: 1.12 }
const MOODS = [
  { t: 0, ...NIGHT },
  { t: 0.21, ...NIGHT },
  { t: 0.27, shadow: v(1.01, 0.97, 1.0), light: v(1.06, 1.01, 0.93), saturation: 1.16, contrast: 1.03, exposure: 1.2 },
  { t: 0.38, shadow: v(1, 1, 1), light: v(1.01, 1, 1), saturation: 1.14, contrast: 1.06, exposure: 1.02 },
  { t: 0.63, shadow: v(1, 1, 1), light: v(1.01, 1, 1), saturation: 1.14, contrast: 1.06, exposure: 1.02 },
  { t: 0.74, shadow: v(1.0, 0.96, 1.0), light: v(1.08, 1, 0.9), saturation: 1.16, contrast: 1.05, exposure: 1.2 },
  { t: 0.8, ...NIGHT },
  { t: 1, ...NIGHT },
]
const STORM = v(0.92, 0.97, 1.06)
const season = new THREE.Vector3()

const GRADE = /* glsl */ `
  uniform vec3 uShadow, uLight;
  uniform float uSaturation, uContrast, uExposure, uLift;
  // Graded in display brightness, the way the eye judges it, then handed back as linear light.
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = pow(max(inputColor.rgb, 0.0), vec3(1.0 / 2.2)) * uExposure;
    c += uLift * (1.0 - c);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, uSaturation);
    c = (c - 0.5) * uContrast + 0.5;
    c *= mix(uShadow, uLight, smoothstep(0.1, 0.8, l));
    outputColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(2.2)), inputColor.a);
  }
`

class GradeEffect extends Effect {
  constructor() {
    super('Grade', GRADE, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([
        ['uShadow', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ['uLight', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ['uSaturation', new THREE.Uniform(1)],
        ['uContrast', new THREE.Uniform(1)],
        ['uExposure', new THREE.Uniform(1)],
        ['uLift', new THREE.Uniform(0.035)],
      ]),
    })
  }

  follow(time, gloom) {
    const i = MOODS.findIndex((m) => m.t > time)
    const a = MOODS[Math.max(0, i - 1)], b = MOODS[Math.max(0, i)]
    const k = b.t > a.t ? (time - a.t) / (b.t - a.t) : 0
    const u = this.uniforms
    u.get('uShadow').value.lerpVectors(a.shadow, b.shadow, k).lerp(STORM, gloom)
    u.get('uLight').value.lerpVectors(a.light, b.light, k).lerp(STORM, gloom * 0.8)
    u.get('uSaturation').value = THREE.MathUtils.lerp(a.saturation, b.saturation, k) * (1 - gloom * 0.28)
    u.get('uContrast').value = THREE.MathUtils.lerp(a.contrast, b.contrast, k)
    u.get('uExposure').value = THREE.MathUtils.lerp(a.exposure, b.exposure, k)
    // Autumn light runs warm, winter cool and bright, spring a touch fresher.
    const { spring, autumn, winter } = env.seasonMix
    u.get('uLight').value.multiply(season.set(1 + autumn * 0.03 - winter * 0.02, 1 + spring * 0.01, 1 - autumn * 0.025 + winter * 0.03))
    u.get('uShadow').value.multiply(season.set(1 - winter * 0.02, 1, 1 + winter * 0.03))
    u.get('uSaturation').value *= 1 + env.seasonMix.summer * 0.05 + autumn * 0.06 - winter * 0.12
  }
}

// Low mist that pools in the valleys and over the river. It thickens around dawn and after dark.
const MIST = /* glsl */ `
  ${AO_GLSL}
  uniform float uCreases;
  uniform vec3 uCreaseTone;
  uniform float uAutumnMist;
  uniform mat4 uInverseProjection, uCameraWorld;
  uniform vec3 uMistColor;
  uniform float uDensity, uHaze, uSeaMist;
  uniform vec3 uSeaMistColor;
  uniform vec3 uHazeColor;
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    vec4 view = uInverseProjection * vec4(vec3(uv, min(depth, 0.99999)) * 2.0 - 1.0, 1.0);
    vec3 at = (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
    vec3 eye = uCameraWorld[3].xyz, gaze = normalize(at - eye);
    // A bank of sea mist along the horizon, the same colour over sky and water, so the line between
    // them dissolves. Thicker in some directions than others.
    float around_ = atan(gaze.z, gaze.x), bank = 0.75 + 0.25 * sin(around_ * 3.0 + 1.0) * sin(around_ * 7.0);
    float up = gaze.y > 0.0 ? exp(-gaze.y * (44.0 - bank * 22.0)) : exp(gaze.y * 30.0);
    float veil = up * uSeaMist;
    if (depth >= 0.9999) { outputColor = vec4(mix(inputColor.rgb, uSeaMistColor, veil), inputColor.a); return; }
    // Density falls off with height, integrated along the line of sight.
    float from = max(eye.y - 2.2, -4.0) / 2.6, to = max(at.y - 2.2, -4.0) / 2.6;
    float layer = abs(to - from) > 0.01 ? (exp(-from) - exp(-to)) / (to - from) : exp(-from);
    float far = distance(at, eye);
    // Creases lose their fill light. Lit windows and lamps keep theirs.
    vec3 c = inputColor.rgb;
    if (uCreases > 0.0) {
      float shut = (1.0 - openness(uv, -view.z / view.w)) * uCreases * (1.0 - smoothstep(0.7, 1.6, max(c.r, c.g)));
      c *= mix(vec3(1.0), uCreaseTone, clamp(shut, 0.0, 1.0));
    }
    // Close by the air stays clear, so the robot and its surroundings keep their colour.
    float amount = (1.0 - exp(-uDensity * far * layer)) * smoothstep(mix(12.0, 7.0, uAutumnMist), mix(60.0, 34.0, uAutumnMist), far);
    c = mix(c, uMistColor, clamp(amount, 0.0, 0.8));
    // Winter air hangs between the ranks of trees. It's thickest low down and thins out by the treetops.
    if (uHaze > 0.0) {
      float low = max(eye.y - 2.0, 0.0) / 9.0, high = max(at.y - 2.0, 0.0) / 9.0;
      float hang = abs(high - low) > 0.01 ? (exp(-low) - exp(-high)) / (high - low) : exp(-low);
      c = mix(c, uHazeColor, (1.0 - exp(-uHaze * max(far - 13.0, 0.0) * hang)) * 0.86 * (1.0 - smoothstep(26.0, 48.0, at.y))); // clouds are above it
    }
    c = mix(c, uSeaMistColor, veil * smoothstep(120.0, 620.0, far));
    outputColor = vec4(c, inputColor.a);
  }
`
const MIST_BY_TIME = [[0, 0.006], [0.2, 0.0065], [0.28, 0.008], [0.36, 0.003], [0.64, 0.0025], [0.74, 0.005], [0.82, 0.006], [1, 0.006]]
const CREASE_DAY = new THREE.Color(0.4, 0.39, 0.37), CREASE_NIGHT = new THREE.Color(0.05, 0.075, 0.14)
const white = new THREE.Color('#ffffff'), HAZE_DAY = new THREE.Color('#c9d6e8'), HAZE_NIGHT = new THREE.Color('#3a4f88'), MIST_NIGHT = new THREE.Color('#33477c')

class MistEffect extends Effect {
  constructor() {
    super('Mist', MIST, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uInverseProjection', new THREE.Uniform(new THREE.Matrix4())],
        ['uCameraWorld', new THREE.Uniform(new THREE.Matrix4())],
        ['uMistColor', new THREE.Uniform(new THREE.Color())],
        ['uDensity', new THREE.Uniform(0)],
        ['uHaze', new THREE.Uniform(0)],
        ['uSeaMist', new THREE.Uniform(0)],
        ['uSeaMistColor', new THREE.Uniform(new THREE.Color())],
        ['uHazeColor', new THREE.Uniform(new THREE.Color())],
        ['uCreases', new THREE.Uniform(0)],
        ['uAutumnMist', new THREE.Uniform(0)],
        ['uCreaseTone', new THREE.Uniform(new THREE.Color())],
        ['uOcclusion', new THREE.Uniform(null)],
        ['uOcclusionTexel', new THREE.Uniform(new THREE.Vector2())],
      ]),
    })
    this.occlusion = new Occlusion()
    this.uniforms.get('uOcclusion').value = this.occlusion.target.texture
  }

  setDepthTexture(texture) { this.depth = texture }

  setSize(width, height) {
    this.occlusion.setSize(width, height)
    this.uniforms.get('uOcclusionTexel').value.copy(this.occlusion.material.uniforms.uTexel.value)
  }

  // Runs after the scene is drawn and just before this effect is.
  update(renderer) {
    if (this.uniforms.get('uCreases').value > 0 && this.depth && this.camera) this.occlusion.render(renderer, this.depth, this.camera)
  }

  dispose() {
    super.dispose()
    this.occlusion.dispose()
  }

  follow(camera, time, rich) {
    const u = this.uniforms
    this.camera = camera
    u.get('uCreases').value = rich ? 1 : 0
    u.get('uAutumnMist').value = env.seasonMix.autumn
    // By day plenty of light still finds its way into corners, and it has no colour of its own. Only at
    // night do they go deep blue.
    u.get('uCreaseTone').value.lerpColors(CREASE_DAY, CREASE_NIGHT, env.night)
    u.get('uInverseProjection').value.copy(camera.projectionMatrixInverse)
    u.get('uCameraWorld').value.copy(camera.matrixWorld)
    const i = MIST_BY_TIME.findIndex(([t]) => t > time)
    const [t0, d0] = MIST_BY_TIME[Math.max(0, i - 1)], [t1, d1] = MIST_BY_TIME[Math.max(0, i)]
    const k = t1 > t0 ? (time - t0) / (t1 - t0) : 0
    u.get('uDensity').value = (d0 + (d1 - d0) * k) * (1 - env.rain * 0.6) * (1 + env.seasonMix.autumn * 2.6) * (player.indoors ? 0 : 1) // autumn's lies thick and low, and storms already bring their own fog
    u.get('uHaze').value = env.seasonMix.winter * 0.017 * (player.indoors ? 0 : 1)
    u.get('uSeaMist').value = player.indoors ? 0 : 0.97
    u.get('uSeaMistColor').value.copy(world.uHorizon.value).lerp(MIST_NIGHT, env.night * 0.55)
    u.get('uHazeColor').value.lerpColors(HAZE_DAY, HAZE_NIGHT, env.night).lerp(world.uHorizon.value, 0.35)
    u.get('uMistColor').value.copy(world.uHorizon.value).lerp(white, 0.2 * (1 - env.night)).multiplyScalar(0.5 + (1 - env.night) * 0.3)
  }
}

const SHARP_ENOUGH = 3.2e6 // pixels: past this, edges are fine without extra smoothing

// Film-like light handling for the whole island. Phones and low quality skip the glow and the
// extra edge smoothing, which are the costly parts.
export default function PostEffects({ rich }) {
  const grade = useMemo(() => new GradeEffect(), [])
  const mist = useMemo(() => new MistEffect(), [])
  const pixels = useThree((s) => s.size.width * s.size.height * s.viewport.dpr ** 2)

  useFrame(({ camera }) => {
    const time = env.solar
    grade.follow(time, Math.max(env.cloud * env.rain, env.fog * 0.7))
    mist.follow(camera, time, rich)
  })

  return (
    <EffectComposer multisampling={rich && pixels < SHARP_ENOUGH ? 4 : 0} frameBufferType={THREE.HalfFloatType}>
      <primitive object={mist} />
      {rich ? <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.2} intensity={0.34} radius={0.62} /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={grade} />
      <Vignette offset={0.35} darkness={0.32} />
    </EffectComposer>
  )
}
