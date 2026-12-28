import { summit, updateSummit } from './summit'
import * as THREE from 'three'
import { rainUniforms } from './rain'
import { world } from './uniforms'
import { camera } from '../player/playerState'
import { arrival } from '../Arrival'
import { updateBulbs } from './glow'
import { useGameStore } from '../../store/useGameStore'
import { prefersReducedMotion } from '../../lib/device'
import { setAmbience, thunder } from '../../lib/audio'

const DAY_SECONDS = 360
export const SEASON_SECONDS = 3.6
export const WEATHER = {
  clear: { label: 'Clear', cloud: 0.12, rain: 0, wind: 0.22, fog: 0, next: ['cloudy', 'windy', 'clear'] },
  cloudy: { label: 'Cloudy', cloud: 0.72, rain: 0, wind: 0.36, fog: 0.15, next: ['rain', 'clear', 'fog'] },
  windy: { label: 'Windy', cloud: 0.38, rain: 0, wind: 1, fog: 0, next: ['clear', 'cloudy', 'rain'] },
  rain: { label: 'Rain', cloud: 0.93, rain: 0.6, wind: 0.5, fog: 0.4, next: ['storm', 'cloudy', 'clear'] },
  storm: { label: 'Storm', cloud: 1, rain: 1, wind: 1, fog: 0.55, next: ['rain'] },
  fog: { label: 'Fog', cloud: 0.78, rain: 0, wind: 0.08, fog: 1, next: ['clear', 'cloudy'] },
}
export const WEATHER_ORDER = Object.keys(WEATHER)
// The same skies bring snow in winter, and are called what they are.
export const weatherLabel = (name, season) => (season === 'winter' && { rain: 'Snowfall', storm: 'Blizzard' }[name]) || WEATHER[name].label

export const SEASONS = {
  spring: { label: 'Spring', line: 'Blossom on the trees, petals on the grass.' },
  summer: { label: 'Summer', line: 'Deep green, strong sun and long evenings.' },
  autumn: { label: 'Autumn', line: 'Leaves are piling up. Run through them.' },
  winter: { label: 'Winter', line: 'Snow is settling, and the days are short.' },
}
export const SEASON_ORDER = Object.keys(SEASONS)
// The island starts in the visitor's real season, counted for the northern hemisphere.
const seasonOfMonth = (m) => (m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'autumn' : 'winter')
// How much of the 24 hours is daylight. The sky and the sun run on `env.solar`, where the sun always rises
// at 0.25 and sets at 0.75. The clock stretches or squeezes to fit, so summer evenings really are long.
const DAYLIGHT = { spring: 0.53, summer: 0.66, autumn: 0.45, winter: 0.34 }
function daylight() {
  const m = env.seasonMix
  return m.spring * DAYLIGHT.spring + m.summer * DAYLIGHT.summer + m.autumn * DAYLIGHT.autumn + m.winter * DAYLIGHT.winter
}
function solarAt(clock) {
  const day = daylight(), rise = 0.5 - day / 2, set = 0.5 + day / 2, t = ((clock % 1) + 1) % 1
  if (t >= rise && t <= set) return 0.25 + ((t - rise) / day) * 0.5
  return (0.75 + ((((t - set) + 1) % 1) / (1 - day)) * 0.5) % 1
}
export function clockAt(solar) {
  const day = daylight(), s = ((solar % 1) + 1) % 1
  if (s >= 0.25 && s <= 0.75) return 0.5 - day / 2 + ((s - 0.25) / 0.5) * day
  return (0.5 + day / 2 + ((((s - 0.75) + 1) % 1) / 0.5) * (1 - day)) % 1
}
export const TIMES = [['Dawn', 0.27], ['Noon', 0.5], ['Dusk', 0.745], ['Night', 0.96]]

const c = (hex) => new THREE.Color(hex)
// `sun` is the key light and `sky` / `ground` the fill. The fill is only gently cool: a strong blue there
// turned every shaded stone purple. Warm, hazy horizons belong to dawn and dusk. In between, the sky
// is clear blue and the sun close to white.
const NIGHT = { top: c('#0a0d26'), horizon: c('#1b2348'), sun: c('#a9c0ff'), sky: c('#46568a'), ground: c('#20264a'), sunI: 2.5, skyI: 0.7 }
const DAY = { top: c('#2470cf'), horizon: c('#b4dbf3'), sun: c('#fff4e4'), sky: c('#c6d4e4'), ground: c('#8f9078'), sunI: 4.1, skyI: 1.6 }
const KEYS = [
  { t: 0, ...NIGHT },
  { t: 0.21, ...NIGHT },
  { t: 0.27, top: c('#5468a8'), horizon: c('#ffb58c'), sun: c('#ffab74'), sky: c('#a9b0cc'), ground: c('#857a70'), sunI: 3.4, skyI: 1.5 },
  { t: 0.32, top: c('#4b8ed4'), horizon: c('#f3d9bd'), sun: c('#ffd9b0'), sky: c('#bac8de'), ground: c('#8b8776'), sunI: 3.9, skyI: 1.55 },
  { t: 0.39, ...DAY },
  { t: 0.63, ...DAY },
  { t: 0.69, top: c('#4d86c8'), horizon: c('#f8d2a4'), sun: c('#ffcb94'), sky: c('#bcc4d6'), ground: c('#8b8272'), sunI: 4.1, skyI: 1.55 },
  { t: 0.745, top: c('#474a90'), horizon: c('#ff9564'), sun: c('#ffa062'), sky: c('#a8a8c6'), ground: c('#80716a'), sunI: 4.1, skyI: 1.5 },
  { t: 0.8, ...NIGHT },
  { t: 1, ...NIGHT },
]

const reduced = prefersReducedMotion()
const grey = new THREE.Color()

// The island starts at the visitor's real time of day, matching their greeting.
const now = new Date()

export const env = {
  time: (now.getHours() * 60 + now.getMinutes()) / 1440, // 0 = midnight, 0.5 = noon
  solar: 0, // the same, but by the sun: 0.25 is sunrise and 0.75 sunset in any season
  timeTarget: null,
  weather: 'clear',
  weatherTimer: 60,
  cloud: 0.12, rain: 0, wind: 0.22, fog: 0, wet: 0, pool: 0,
  night: 0, dark: 0, flash: 0, rainbow: 0, bolt: 0,
  windAngle: 0.65,
  gale: 0, // a storm in winter
  murk: 0, // how thick fog lies, once the arrival is over
  sunUp: 1,
  strikeTimer: 5,
  sun: new THREE.Vector3(),
  moon: new THREE.Vector3(),
  light: { color: new THREE.Color(), intensity: 1, dir: new THREE.Vector3() },
  sky: new THREE.Color(), ground: new THREE.Color(), skyI: 1,
  season: seasonOfMonth(now.getMonth()),
  seasonMix: { spring: 0, summer: 0, autumn: 0, winter: 0 },
}
env.seasonMix[env.season] = 1
const turning = { ...env.seasonMix } // how far each has got, before easing
useGameStore.setState({ season: env.season })

export function setSeason(name) {
  if (name === env.season) return
  env.season = name
  useGameStore.setState({ season: name })
  announce(SEASONS[name].label, SEASONS[name].line)
}

export function setWeather(name) {
  env.weather = name
  env.weatherTimer = 80 + Math.random() * 70
  useGameStore.setState({ weather: name })
}
export const skipToTime = (solar) => { env.timeTarget = clockAt(solar) }

function announce(title, text) {
  useGameStore.getState().showToast(title, text)
}

function applyPalette(t) {
  let i = 0
  while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++
  const a = KEYS[i], b = KEYS[i + 1]
  const f = THREE.MathUtils.smoothstep(t, a.t, b.t)
  const cover = env.cloud * env.cloud * 0.95
  const blend = (out, x, y) => {
    out.lerpColors(x, y, f)
    const l = out.r * 0.3 + out.g * 0.55 + out.b * 0.15
    return out.lerp(grey.setRGB(l * 0.8, l * 0.84, l * 0.92), cover)
  }
  blend(world.uTop.value, a.top, b.top)
  blend(world.uHorizon.value, a.horizon, b.horizon)
  world.uHorizon.value.lerp(grey.setRGB(0.72, 0.76, 0.8).multiplyScalar(1 - env.night * 0.85), env.fog * 0.6 * (1 - env.rain * 0.5))
  // Rain clouds block most of the light, so heavy weather gets properly dark. Falling snow scatters it instead.
  const gloom = env.rain * (1 - env.seasonMix.winter * 0.78)
  world.uTop.value.multiplyScalar(1 - gloom * 0.62)
  world.uHorizon.value.multiplyScalar(1 - gloom * 0.5)
  world.uHorizon.value.lerp(grey.setRGB(0.5, 0.57, 0.67).multiplyScalar(1 - env.night * 0.84), env.gale * 0.85)
  world.uSunColor.value.lerpColors(a.sun, b.sun, f)
  env.sky.lerpColors(a.sky, b.sky, f)
  env.ground.lerpColors(a.ground, b.ground, f)
  env.skyI = (a.skyI + (b.skyI - a.skyI) * f) * (1 - env.cloud * 0.28) * (1 - gloom * 0.4)
  env.light.intensity = (a.sunI + (b.sunI - a.sunI) * f) * (1 - cover * 0.8) * (1 - env.rain * 0.4)
  // Summer sun is strong and a little golden, spring's is gentle.
  env.light.intensity *= 1 + (env.seasonMix.summer * 0.13 - env.seasonMix.spring * 0.03 - env.seasonMix.autumn * 0.06) * (1 - env.night)
  env.light.color.copy(world.uSunColor.value)
}

// The sun keeps low all day, about 34 degrees at its highest, and swings from east through south to
// west. It hurries past due south, where light from right behind the camera would flatten everything.
const SUN_HEIGHT = 0.56
const compass = (out, angle, y) => {
  const flat = Math.sqrt(Math.max(0, 1 - y * y))
  return out.set(Math.sin(angle) * flat, y, Math.cos(angle) * flat)
}
function placeSun(t) {
  const lift = Math.sin((t - 0.25) * Math.PI * 2)
  const u = (t - 0.44) / 0.28
  const swing = -1.75 * u / (0.3 + 0.7 * Math.abs(u))
  compass(env.sun, swing, lift > 0 ? lift * SUN_HEIGHT : lift * 0.95)
  // The moon keeps to the north, beside and a little behind the cabin and the plaza as you first see
  // them. That rims their edges with light and lays long shadows out over the snow toward you.
  const n = (t + 0.25) % 1 * 2
  compass(env.moon, -3.05 + n * 0.35, 0.26 + Math.max(0, Math.sin(n * Math.PI)) * 0.24)
}

export function updateEnvironment(dt) {
  if (env.timeTarget !== null) {
    const remaining = (env.timeTarget - env.time + 1) % 1
    const step = dt * 0.14
    if (remaining <= step) { env.time = env.timeTarget; env.timeTarget = null } else env.time = (env.time + step) % 1
  } else if (!reduced) env.time = (env.time + dt / DAY_SECONDS) % 1

  env.solar = solarAt(env.time)
  placeSun(env.solar)
  env.sunUp = THREE.MathUtils.smoothstep(env.sun.y, -0.04, 0.1)
  const night = 1 - THREE.MathUtils.smoothstep(env.sun.y, -0.16, 0.06)

  if (!reduced) {
    env.weatherTimer -= dt
    if (env.weatherTimer <= 0) {
      const options = WEATHER[env.weather].next
      const next = options[Math.floor(Math.random() * options.length)]
      if (next !== env.weather) announce(weatherLabel(next, env.season), weatherLine(next))
      setWeather(next)
    }
  }

  const w = WEATHER[env.weather]
  const k = 1 - Math.exp(-dt * 0.45)
  const wasRaining = env.rain
  env.cloud += (w.cloud - env.cloud) * k
  env.rain += (w.rain - env.rain) * (w.rain < env.rain ? 1 - Math.exp(-dt * 0.9) : k) // rain stops sooner than it builds
  if (w.rain === 0 && env.rain < 0.02) env.rain = 0
  env.fog += (w.fog - env.fog) * k
  env.night = night
  env.dark = Math.max(night, env.cloud * env.rain * 0.8)
  env.gale = env.seasonMix.winter * THREE.MathUtils.smoothstep(env.rain, 0.62, 0.95)
  // Everything is wet through after about twelve seconds of rain, sooner in a storm, and takes a minute or two to dry.
  // Puddles take longer both ways, and a storm fills them higher.
  const falling = env.rain * (1 - env.seasonMix.winter), raining = falling > 0.08
  env.wet += ((raining ? 1 : 0) - env.wet) * (1 - Math.exp(-dt * (raining ? 0.13 + falling * 0.13 : 0.03)))
  const fills = raining ? 0.3 + falling * 0.7 : 0
  env.pool += THREE.MathUtils.clamp(fills - env.pool, -dt / 100, (dt * (0.4 + falling * 0.6)) / 22)
  rainUniforms.uPool.value = env.pool

  const t = world.uTime.value
  const gusting = 1 + Math.sin(t * 0.23) * 0.3 + Math.sin(t * 0.71 + 1) * 0.18
  env.wind += (w.wind * gusting - env.wind) * k
  env.windAngle += Math.sin(t * 0.05) * dt * 0.05
  // Driving rain and snow only look driven from the side. In a storm the wind comes slowly round until it
  // crosses the view, from whichever side is nearer.
  const across = Math.atan(Math.tan(-camera.yaw - env.windAngle)), spare = Math.sign(across) * Math.max(0, Math.abs(across) - 0.3)
  env.windAngle += spare * (1 - Math.exp(-Math.max(0, dt) * 0.8)) * Math.max(env.gale, env.rain)

  world.uBlown.value.x += Math.cos(env.windAngle) * env.wind * Math.max(0, dt)
  world.uBlown.value.y += Math.sin(env.windAngle) * env.wind * Math.max(0, dt)

  if (env.season !== 'winter' && wasRaining > 0.25 && env.rain <= 0.25 && env.sunUp > 0.5 && w.rain === 0) {
    env.rainbow = 1
    announce('A rainbow', 'The rain has passed.')
  }
  env.rainbow = Math.max(0, env.rainbow - dt / 50)

  if (env.weather === 'storm' && env.season !== 'winter' && env.rain > 0.7 && !reduced) {
    env.strikeTimer -= dt
    if (env.strikeTimer <= 0) {
      env.strikeTimer = 5 + Math.random() * 11
      env.flash = 1
      env.bolt++
      setTimeout(thunder, 350 + Math.random() * 1400)
    }
  }
  env.flash = Math.max(0, env.flash - dt * 5)

  applyPalette(env.solar)
  updateBulbs(env.dark)
  env.light.dir.copy(env.sun.y > 0.02 ? env.sun : env.moon)
  // One light plays both parts, so it dims to nothing while it swaps places.
  env.light.intensity *= THREE.MathUtils.smoothstep(Math.abs(env.sun.y - 0.02), 0, 0.05)

  world.uSunDir.value.copy(env.sun)
  world.uMoonDir.value.copy(env.moon)
  world.uNight.value = night
  world.uCloud.value = env.cloud
  world.uRain.value = env.rain
  world.uWet.value = env.wet
  world.uWind.value = env.wind
  world.uWindDir.value.set(Math.cos(env.windAngle), Math.sin(env.windAngle))
  world.uFlash.value = env.flash
  // A new season takes the same few seconds to arrive every time, easing in and out.
  const turn = Math.max(0, dt) / SEASON_SECONDS
  let whole = 0
  for (const key of SEASON_ORDER) {
    const goal = env.season === key ? 1 : 0
    turning[key] += Math.max(-turn, Math.min(turn, goal - turning[key]))
    whole += env.seasonMix[key] = turning[key] ** 2 * (3 - 2 * turning[key])
  }
  // Always adds up to one year, whatever is on its way in or out.
  for (const key of SEASON_ORDER) env.seasonMix[key] /= whole || 1
  world.uSummer.value = env.seasonMix.summer
  world.uSpring.value = env.seasonMix.spring
  world.uAutumn.value = env.seasonMix.autumn
  world.uSnow.value = env.seasonMix.winter

  // The arrival looks down from high up, so the haze lifts until the robot lands.
  // So does climbing out above it all, unless the weather's really in.
  updateSummit(Math.max(0, dt), t, env.wind, env.windAngle)
  const clearAir = arrival.active ? arrival.blend : summit.here * 0.72 * (1 - THREE.MathUtils.smoothstep(Math.max(env.fog, env.gale), 0.3, 0.8))
  const thick = Math.max(env.fog, env.gale)
  world.uFogNear.value = 42 - thick * 32 + clearAir * 470
  world.uFogFar.value = 400 - thick * 305 + clearAir * 1230
  // Rain and cloud bring a little haze, but only real fog lies on the ground.
  env.murk = THREE.MathUtils.smoothstep(env.fog, 0.58, 0.95) * (1 - clearAir)
  world.uGale.value = env.gale

  // Light rain drops away faster than it falls, so the sound ends with the last visible streaks.
  // In winter the rain falls as snow, which is silent.
  const rainHeard = env.rain * Math.min(1, env.rain * 2.5) * (1 - env.seasonMix.winter)
  setAmbience({ wind: env.wind + env.gale * 1.3 + summit.here * (0.8 + summit.gust * 2.1), howl: summit.here * (0.12 + summit.gust ** 2 * 0.88), rain: rainHeard, night: night * (1 - env.rain) })
  publishClock()
}

function weatherLine(name) {
  if (env.season === 'winter' && name === 'storm') return 'Snow is driving in sideways. Follow the lanterns.'
  if (env.season === 'winter' && name === 'rain') return 'Snow is falling thick and soft.'
  return {
    clear: 'The sky opens up.', cloudy: 'Clouds are rolling in.', windy: 'The wind is picking up.',
    rain: 'Rain is starting to fall.', storm: 'A storm is breaking overhead.', fog: 'Fog is creeping across the island.',
  }[name]
}

function phaseOf(t) {
  if (t < 0.22 || t >= 0.8) return 'Night'
  if (t < 0.32) return 'Dawn'
  if (t < 0.68) return 'Day'
  return 'Dusk'
}

const PHASE_LINES = { Night: 'Lanterns are lighting across the island.', Dawn: 'A new day begins.', Dusk: 'The sun is going down.' }

function publishClock() {
  const minutes = Math.floor((env.time * 1440) / 10) * 10
  const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  const game = useGameStore.getState()
  if (game.clock === clock) return
  const phase = phaseOf(env.solar)
  if (game.phase && phase !== game.phase && PHASE_LINES[phase]) announce(phase, PHASE_LINES[phase])
  useGameStore.setState({ clock, phase })
}
