import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { useAnimations, useGLTF } from '@react-three/drei'
import Greeting from './Greeting'
import { character } from './characterConfig'
import { player } from './playerState'
import { arrival } from '../Arrival'
import { env } from '../world/environment'
import { life } from '../zones/cabin/life'
import { HOUSE } from '../world/layout'
import { heightAt } from '../world/heightfield'
import { MIRROR_GLSL, mirror, NOT_REFLECTED } from '../world/mirror'
import { CAMP_GLSL, campfire } from '../world/campfire'
import { scratchMap } from '../world/textures'

const FADE = 0.22
const WALK_SPEED = 3.8
const RUN_SPEED = 7.2

// Light only he needs, worked out in his own materials so nothing else on the island pays for it:
// the porch lantern as he nears it, and a faint fill so his dark side stays readable at night.
const porch = { uPorch: { value: new THREE.Vector4() }, uFill: { value: 0 } }
const houseY = heightAt(HOUSE.x, HOUSE.z)
function lightRobot(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, porch, mirror, scratchMap, campfire)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest, vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvRestN = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uPorch;
        uniform float uFill;
        uniform sampler2D uScratches;
        varying vec3 vRest, vRestN;
        float visor, scuffs;
        ${MIRROR_GLSL}
        ${CAMP_GLSL}`)
      // Fine scratches and wear, mapped from whichever side each part faces. The visor stays clean.
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 c0 = diffuseColor.rgb;
        visor = smoothstep(0.08, 0.25, c0.b - c0.g * 1.25) * step(c0.r, c0.b * 0.6);
        vec3 side = abs(vRestN);
        vec2 on = side.x > side.y && side.x > side.z ? vRest.zy : side.y > side.z ? vRest.xz : vRest.xy;
        scuffs = min(texture2D(uScratches, on * 0.5).r * 2.2 + texture2D(uScratches, on.yx * 0.85 + 0.3).r * 1.3, 1.0) * (1.0 - visor);
        diffuseColor.rgb *= 1.0 - scuffs * 0.42;
        roughnessFactor = mix(clamp(roughnessFactor + scuffs * 0.4, 0.05, 1.0), 0.05, visor);`)
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition), to = (viewMatrix * vec4(uPorch.xyz, 1.0)).xyz + vViewPosition;
        float away = length(to), power = uPorch.w * (1.0 - smoothstep(3.0, 8.0, away)) / (0.6 + away * away * 0.45);
        to /= away;
        outgoingLight += vec3(1.0, 0.56, 0.22) * power * (diffuseColor.rgb * max(dot(normal, to) * 0.7 + 0.3, 0.0) + pow(max(dot(normal, normalize(to + eye)), 0.0), 60.0) * 0.5);
        outgoingLight += diffuseColor.rgb * vec3(0.6, 0.78, 1.0) * uFill * (0.35 + 0.65 * max(dot(normal, eye), 0.0));
        // Firelight, when he stops by the camp.
        outgoingLight += diffuseColor.rgb * campLight(cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, normalize((vec4(normal, 0.0) * viewMatrix).xyz));
        // What's around him, sharp in the visor and soft in the shell.
        vec3 seen = reflect(-eye, normal), worldSeen = normalize((vec4(seen, 0.0) * viewMatrix).xyz);
        float slant = pow(1.0 - max(dot(normal, eye), 0.0), 4.0);
        vec3 scene3 = surroundings(worldSeen, mix(4.2, 0.3, visor));
        outgoingLight += scene3 * mix((0.03 + slant * 0.22) * (1.0 - scuffs * 0.5), 0.2 + slant * 0.8, visor);
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'robot'
  material.needsUpdate = true
}

// The visor lights itself, so it needs its own glass: the surroundings over the glow, strongest where
// it curves away, and one crisp highlight from the moon or sun.
function glassVisor(material) {
  const light = { uLightDir: { value: env.light.dir }, uLightColor: { value: env.light.color } }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mirror, light)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFace, vFrom;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFace = transformedNormal;\nvFrom = -mvPosition.xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFace, vFrom;
        uniform vec3 uLightDir, uLightColor;
        ${MIRROR_GLSL}`)
      .replace('#include <opaque_fragment>', `
        float glassy = smoothstep(0.05, 0.3, vColor.b - vColor.g * 1.2) * step(vColor.r, vColor.b * 0.6);
        vec3 n = normalize(vFace), eye = normalize(vFrom), back = normalize((vec4(reflect(-eye, n), 0.0) * viewMatrix).xyz);
        float slant = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
        vec3 seen = surroundings(back, 0.0) * (0.16 + slant * 0.9) + uLightColor * pow(max(dot(back, uLightDir), 0.0), 350.0) * 3.0;
        // A deeper colour under the glass keeps the reflections readable.
        outgoingLight = mix(outgoingLight, outgoingLight * 0.72 + seen, glassy);
        #include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => 'visor'
  material.needsUpdate = true
}

export default function CharacterModel() {
  const group = useRef()
  const { scene, animations } = useGLTF(character.url)
  const { actions } = useAnimations(animations, group)
  const current = useRef(null)

  useEffect(() => {
    scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.layers.set(NOT_REFLECTED)
        if (o.material.isMeshStandardMaterial && !o.material.userData.lit) {
          lightRobot(o.material)
          o.material.userData.lit = true
        }
        o.frustumCulled = false
        // His eyes, core and jets are unlit. Kept just under white, so their shape survives and only a soft bloom shows.
        if (o.material.isMeshBasicMaterial && !o.material.userData.boosted) {
          o.material.color.multiplyScalar(1.02)
          o.material.userData.boosted = true
          glassVisor(o.material)
        }
      }
    })
  }, [scene])

  useFrame(() => {
    porch.uPorch.value.set(HOUSE.x + life.lamp.x, houseY + life.lamp.y, HOUSE.z + life.lamp.z, player.indoors ? 0 : life.lampPower * env.dark * 2.6)
    porch.uFill.value = env.dark * (player.indoors ? 0 : 0.11)
    // Runs after the clips: asleep, his eyes stay shut and his thrusters go out.
    if (player.sleeping) {
      scene.getObjectByName('eyesOpen')?.scale.set(1, 0.08, 1)
      scene.getObjectByName('thrust')?.scale.setScalar(0.001)
    }

    if (arrival.active) scene.getObjectByName('thrust')?.scale.setScalar(1 + arrival.boost)

    const next = actions[character.clips[player.anim]] ?? actions[character.clips.idle]
    if (!next) return
    if (current.current !== next) {
      current.current?.fadeOut(FADE)
      next.reset().fadeIn(FADE).play()
      current.current = next
    }
    // Keeps stride in step with ground speed so feet don't slide.
    if (player.anim === 'walk') next.timeScale = Math.max(0.6, player.speed / WALK_SPEED)
    else if (player.anim === 'run') next.timeScale = Math.max(0.7, player.speed / RUN_SPEED)
    else next.timeScale = 1
  })

  return (
    <group ref={group} scale={character.scale} rotation-y={character.rotationY}>
      <primitive object={scene} />
      <Greeting />
    </group>
  )
}

useGLTF.preload(character.url)
