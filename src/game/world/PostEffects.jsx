import { useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing'
import { BlendFunction, Effect, EffectAttribute, ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { env } from './environment'
import { AO_GLSL, Occlusion } from './occlusion'
import { ROOM_BOX } from '../zones/cabin/indoors'
import { heightAt } from './heightfield'
import { camera as view, player } from '../player/playerState'
import { thrust } from '../player/thrust'
import { summit } from './summit'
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
  uniform vec4 uBank; // fog on the ground: how dense, how high its floor is, how deep it lies, and how dense the thin air above it is
  uniform vec3 uBankColor;
  uniform vec2 uBankDrift;
  uniform float uBankPuff;
  uniform vec4 uRoom; // the cabin: its middle, and half its size
  uniform float uInRoom;
  float mHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float mNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y);
  }
  // Air that thins with height, added up along the line of sight.
  float column(float from, float to, float far, float deep) {
    float a = max(from / deep, -1.2), b = max(to / deep, -1.2);
    return far * (abs(b - a) > 0.01 ? (exp(-a) - exp(-b)) / (b - a) : exp(-a));
  }
  // Thickest over the ground, in slow banks that drift by, and thin enough overhead for treetops to stand out.
  vec3 fogged(vec3 c, vec3 eye, vec3 gaze, float far) {
    if (uBank.x + uBank.w < 0.0005) return c;
    float top = eye.y + gaze.y * far - uBank.y, reach = max(far - 6.0, 0.0);
    vec2 p1 = eye.xz + gaze.xz * min(far, 13.0), p2 = eye.xz + gaze.xz * min(far, 32.0);
    float banks = mNoise(p1 * 0.13 - uBankDrift) * 0.35 + mNoise(p1 * 0.34 - uBankDrift * 1.7) * 0.2 + mNoise(p2 * 0.06 - uBankDrift * 0.5) * 0.45;
    float amount = uBank.x * column(eye.y - uBank.y, top, reach, uBank.z) * mix(1.0, 0.35 + banks * 1.3, uBankPuff) + uBank.w * column(eye.y - uBank.y, top, reach, 30.0);
    return mix(c, uBankColor * (0.93 + banks * 0.14), (1.0 - exp(-amount)) * 0.985);
  }
  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    vec4 view = uInverseProjection * vec4(vec3(uv, min(depth, 0.99999)) * 2.0 - 1.0, 1.0);
    vec3 at = (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
    vec3 eye = uCameraWorld[3].xyz, gaze = normalize(at - eye);
    // From inside the cabin there's weather beyond the windows, but none in the room.
    bool home = uInRoom > 0.5 && depth < 0.9999 && abs(at.x - uRoom.x) < uRoom.z && abs(at.z - uRoom.y) < uRoom.w;
    // A bank of sea mist along the horizon, the same colour over sky and water, so the line between
    // them dissolves. Thicker in some directions than others.
    float around_ = atan(gaze.z, gaze.x), bank = 0.75 + 0.25 * sin(around_ * 3.0 + 1.0) * sin(around_ * 7.0);
    float up = gaze.y > 0.0 ? exp(-gaze.y * (44.0 - bank * 22.0)) : exp(gaze.y * 30.0);
    float veil = up * uSeaMist;
    if (depth >= 0.9999) { outputColor = vec4(fogged(mix(inputColor.rgb, uSeaMistColor, veil), eye, gaze, 420.0), inputColor.a); return; }
    // Density falls off with height, integrated along the line of sight.
    float from = max(eye.y - 2.2, -4.0) / 2.6, to = max(at.y - 2.2, -4.0) / 2.6;
    float layer = abs(to - from) > 0.01 ? (exp(-from) - exp(-to)) / (to - from) : exp(-from);
    float far = distance(at, eye);
    // Creases lose their fill light. Lit windows and lamps keep theirs.
    vec3 c = inputColor.rgb;
    if (uCreases > 0.0) {
      float shut = (1.0 - openness(uv, -view.z / view.w)) * uCreases * (1.0 - smoothstep(0.7, 1.6, max(c.r, c.g)));
      c *= mix(vec3(1.0), home ? vec3(0.3, 0.27, 0.25) : uCreaseTone, clamp(shut, 0.0, 1.0));
    }
    if (home) { outputColor = vec4(c, inputColor.a); return; }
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
    outputColor = vec4(fogged(c, eye, gaze, min(far, 420.0)), inputColor.a);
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
        ['uBank', new THREE.Uniform(new THREE.Vector4(0, 2, 3, 0))],
        ['uBankColor', new THREE.Uniform(new THREE.Color())],
        ['uBankDrift', new THREE.Uniform(new THREE.Vector2())],
        ['uBankPuff', new THREE.Uniform(0)],
        ['uRoom', new THREE.Uniform(ROOM_BOX)],
        ['uInRoom', new THREE.Uniform(0)],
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
    if (this.uniforms.get('uCreases').value > 0 && this.depth && this.camera) this.occlusion.render(renderer, this.depth, this.camera, view.inside)
  }

  dispose() {
    super.dispose()
    this.occlusion.dispose()
  }

  follow(camera, time, rich) {
    const u = this.uniforms
    this.camera = camera
    u.get('uCreases').value = rich ? 1 : 0
    u.get('uInRoom').value = view.inside ? 1 : 0
    u.get('uAutumnMist').value = env.seasonMix.autumn
    // By day plenty of light still finds its way into corners, and it has no colour of its own. Only at
    // night do they go deep blue.
    u.get('uCreaseTone').value.lerpColors(CREASE_DAY, CREASE_NIGHT, env.night)
    u.get('uInverseProjection').value.copy(camera.projectionMatrixInverse)
    u.get('uCameraWorld').value.copy(camera.matrixWorld)
    const i = MIST_BY_TIME.findIndex(([t]) => t > time)
    const [t0, d0] = MIST_BY_TIME[Math.max(0, i - 1)], [t1, d1] = MIST_BY_TIME[Math.max(0, i)]
    const k = t1 > t0 ? (time - t0) / (t1 - t0) : 0
    u.get('uDensity').value = (d0 + (d1 - d0) * k) * (1 - env.rain * 0.6) * (1 + env.seasonMix.autumn * 2.6) // autumn's lies thick and low, and storms already bring their own fog
    u.get('uHaze').value = env.seasonMix.winter * 0.017 * (1 - summit.here * 0.8)
    u.get('uSeaMist').value = 0.97
    u.get('uSeaMistColor').value.copy(world.uHorizon.value).lerp(MIST_NIGHT, env.night * 0.55)
    u.get('uHazeColor').value.lerpColors(HAZE_DAY, HAZE_NIGHT, env.night).lerp(world.uHorizon.value, 0.35)
    // Fog settles where the visitor is, but not up a mountain: climb high enough and you look down on it.
    const fog = env.murk, gale = env.gale, bank = u.get('uBank').value
    const floor = THREE.MathUtils.clamp(heightAt(player.position.x, player.position.z), 0.6, 9)
    bank.set(fog * 0.11 + gale * 0.045, bank.y + (floor - bank.y) * 0.03, 2.6 + gale * 3, fog * 0.016 + gale * 0.055)
    u.get('uBankPuff').value = Math.min(1, fog + gale * 0.7)
    u.get('uBankDrift').value.copy(world.uBlown.value).multiplyScalar(0.6).addScalar(world.uTime.value * 0.02)
    u.get('uBankColor').value.copy(world.uHorizon.value).lerp(MIST_NIGHT, env.night * 0.45)
    u.get('uMistColor').value.copy(world.uHorizon.value).lerp(white, 0.2 * (1 - env.night)).multiplyScalar(0.5 + (1 - env.night) * 0.3)
  }
}

// Hot air under the robot's jets bends the view through it: a small patch of the finished frame, wavering.
const SHIMMER = /* glsl */ `
  uniform vec4 uHeat; // where on screen, how big, how strong
  void mainUv(inout vec2 uv) {
    if (uHeat.w < 0.01) return;
    vec2 d = (uv - uHeat.xy) * vec2(aspect, 1.0) / uHeat.z;
    float m = (1.0 - smoothstep(0.25, 1.0, length(d * vec2(1.25, 0.85)))) * uHeat.w;
    if (m <= 0.0) return;
    vec2 sway = vec2(sin(d.y * 17.0 + time * 11.0 + sin(d.x * 9.0 + time * 3.0) * 1.6), sin(d.x * 13.0 - time * 7.0 + d.y * 6.0) * 0.6);
    uv += sway * m * uHeat.z * 0.014 / vec2(aspect, 1.0);
  }
`
const heatAt = new THREE.Vector3()
class ShimmerEffect extends Effect {
  constructor() { super('Shimmer', SHIMMER, { uniforms: new Map([['uHeat', new THREE.Uniform(new THREE.Vector4())]]) }) }

  follow(camera) {
    const u = this.uniforms.get('uHeat').value, far = heatAt.copy(thrust.nozzle).setY(thrust.nozzle.y - 0.24).distanceTo(camera.position)
    heatAt.project(camera)
    const size = (0.34 * camera.projectionMatrix.elements[5]) / Math.max(far, 0.5) / 2
    u.set(heatAt.x / 2 + 0.5, heatAt.y / 2 + 0.5, size, heatAt.z < 1 ? Math.min(1, thrust.power * 0.75) * (1 - THREE.MathUtils.smoothstep(far, 9, 16)) : 0)
  }
}

const SHARP_ENOUGH = 3.2e6 // pixels: past this, edges are fine without extra smoothing

// Film-like light handling for the whole island. Phones and low quality skip the glow and the
// extra edge smoothing, which are the costly parts.
export default function PostEffects({ rich }) {
  const grade = useMemo(() => new GradeEffect(), [])
  const mist = useMemo(() => new MistEffect(), [])
  const shimmer = useMemo(() => new ShimmerEffect(), [])
  const pixels = useThree((s) => s.size.width * s.size.height * s.viewport.dpr ** 2)

  useFrame(({ camera }) => {
    const time = env.solar
    grade.follow(time, Math.max(env.cloud * env.rain * (1 - env.seasonMix.winter * 0.6), env.fog * 0.4))
    mist.follow(camera, time, rich)
    shimmer.follow(camera)
  })

  return (
    <EffectComposer multisampling={rich && pixels < SHARP_ENOUGH ? 4 : 0} frameBufferType={THREE.HalfFloatType}>
      <primitive object={shimmer} />
      <primitive object={mist} />
      {rich ? <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.2} intensity={0.34} radius={0.62} /> : <></>}
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={grade} />
      <Vignette offset={0.35} darkness={0.32} />
    </EffectComposer>
  )
}
