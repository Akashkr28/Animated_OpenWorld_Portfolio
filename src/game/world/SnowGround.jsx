import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { player } from '../player/playerState'
import { indoors } from '../zones/cabin/indoors'
import { cabinUniforms, LIGHT } from '../zones/cabin/materials'
import { env } from './environment'
import { CAMP_GLSL } from './campfire'
import { COVER_GLSL, coverUniforms, STEEP, YARD_GLSL } from './snowCover'
import { SNOW_GLSL } from './textures'
import { TRODDEN_GLSL } from './trodden'
import { groundUniforms } from './ground'
import { LASTING_GLSL, world } from './uniforms'

// Two sheets of snow that travel with the visitor: a fine one close by, and a coarse one around it
// that melts into the plain snowy ground further out. They slide in whole cells, so the surface
// itself stays perfectly still.
const SHEETS = {
  full: [{ size: 50, cell: 0.25 }, { size: 168, cell: 1.2 }],
  light: [{ size: 40, cell: 0.4 }, { size: 120, cell: 1.5 }],
}

function sheet({ size, cell }, inner) {
  const n = Math.round(size / cell)
  const geometry = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2)
  const uAt = { value: new THREE.Vector2() }
  const uniforms = { ...cabinUniforms, ...coverUniforms, uAt, uWindDir: world.uWindDir, uBlown: world.uBlown, uGale: world.uGale, uMoonDir: world.uMoonDir, uPaths: groundUniforms.uPaths, uWithin: indoors.uWithin }
  const material = new THREE.MeshStandardMaterial({ roughness: 0.66, color: '#ccd5e6' })
  const fade = (size / 2).toFixed(1), hole = inner ? (inner.size / 2 - 1.5).toFixed(1) : null
  material.customProgramCacheKey = () => `snow-ground-${size}`
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec2 uAt;
        uniform float uSnow;
        varying vec3 vOn;
        varying float vDeep;
        ${COVER_GLSL}
        float coverHere(vec2 p, float land) {
          ${hole ? `float out_ = 1.0 - smoothstep(${fade} * 0.72, ${fade} * 0.97, length(p - uAt));` : 'const float out_ = 1.0;'}
          return max(coverAt(p, land), 0.0) * max(uSnow, lastingAt(land)) * out_;
        }`)
      .replace('#include <beginnormal_vertex>', `
        vec2 here = position.xz + uAt;
        float land0 = landAt(here), step_ = ${(cell * 1.2).toFixed(3)};
        vec2 hx = here + vec2(step_, 0.0), hz = here + vec2(0.0, step_);
        float landX = landAt(hx), landZ = landAt(hz);
        // Too steep to hold snow. Measured over a couple of metres, like the ground's own triangles.
        vec2 fall = vec2(landAt(here + vec2(1.5, 0.0)) - landAt(here - vec2(1.5, 0.0)), landAt(here + vec2(0.0, 1.5)) - landAt(here - vec2(0.0, 1.5))) / 3.0;
        float holds = 1.0 - smoothstep(${STEEP[0].toFixed(2)}, ${STEEP[1].toFixed(2)}, length(fall));
        // The mountain's edges are sharper than that, and none may hang on a rock face.
        if (land0 > 22.0) holds *= 1.0 - smoothstep(0.72, 0.95, length(vec2(landX - land0, landZ - land0)) / step_);
        vDeep = coverHere(here, land0) * holds;
        float top0 = land0 + vDeep;
        vec3 objectNormal = normalize(vec3(top0 - landX - coverHere(hx, landX) * holds, step_, top0 - landZ - coverHere(hz, landZ) * holds));`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(here.x, top0 + 0.012, here.y);
        ${hole ? `// Tucked well below the fine sheet wherever that one covers it.
        vec2 from = abs(position.xz);
        transformed.y -= 0.7 * (1.0 - smoothstep(${hole} - 1.3, ${hole}, max(from.x, from.y)));` : ''}
        vOn = transformed;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSnow;
        uniform vec2 uWindDir, uBlown;
        uniform float uGale, uWithin;
        uniform vec3 uMoonDir;
        uniform sampler2D uPaths;
        varying vec3 vOn;
        varying float vDeep;
        float glint = 0.0;
        ${LIGHT}
        ${CAMP_GLSL}
        ${SNOW_GLSL}
        ${YARD_GLSL}
        ${TRODDEN_GLSL}
        float trod = 0.0;
        float lastingAt(float y) { return ${LASTING_GLSL}; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // You can see it from inside, through the windows, but none of it lies in the room.
        if (vOn.x - uHouse.x > -3.95 && vOn.x - uHouse.x < 3.95 + uWithin * 3.0 && abs(vOn.z - uHouse.z) < 3.45) discard;
        // Edges crumble away instead of ending in a line.
        float torn = texture2D(uSnowMap, vOn.xz / 0.7).b * 0.05;
        // Over the mountain's rock they're torn finer, with grit showing through the last of the snow.
        if (vOn.y > 23.0) torn += (texture2D(uSnowMap, vOn.zx / 0.23).b - 0.45) * 0.05 + (texture2D(uSnowMap, vOn.xz / 2.6).b - 0.45) * 0.09;
        if (vDeep < 0.02 + max(torn, 0.0)) discard;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 upW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        float pixel = length(fwidth(vOn)), near = 1.0 - smoothstep(0.006, 0.05, pixel), pit;
        vec2 lean_ = snowLean(vOn.xz, near, pit);
        // Wind ripples: close, wavering ridges, sharper on the sheltered side, in patches on open snow.
        vec2 wander = texture2D(uSnowMap, vOn.xz / 9.0).rg - 0.5;
        float along = dot(vOn.xz, vec2(0.83, 0.55)) + dot(wander, vec2(1.6, 1.1)) * 0.55 + sin(dot(vOn.xz, vec2(-0.55, 0.83)) * 0.9) * 0.22;
        float wave = along * 15.0, patchy = smoothstep(0.34, 0.6, texture2D(uSnowMap, vOn.zx / 23.0).b) * max(smoothstep(0.12, 0.3, vDeep), smoothstep(27.0, 33.0, vOn.y) * smoothstep(0.04, 0.12, vDeep));
        // A sine leaning downwind: a long gentle rise, then a quicker fall.
        float slope = cos(wave + 0.55 * sin(wave));
        lean_ = lean_ * 0.85 + vec2(0.83, 0.55) * slope * (0.2 + 0.12 * smoothstep(27.0, 33.0, vOn.y)) * patchy * (1.0 - smoothstep(0.025, 0.09, pixel));
        // Paths are trodden. The same surface is on the ground below, for wherever this sheet runs thin.
        vec3 trodColour;
        vec2 trodLean;
        float trodRough;
        trod = trodden(vOn.xz, pixel, trodColour, trodLean, trodRough) * max(uSnow, lastingAt(vOn.y));
        lean_ = mix(lean_, trodLean, trod);
        roughnessFactor = mix(roughnessFactor, trodRough, trod);
        upW = normalize(upW + vec3(lean_.x, 0.0, lean_.y));
        normal = normalize((viewMatrix * vec4(upW, 0.0)).xyz);
        vec3 eyeW = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
        glint = snowSparkle(vOn, eyeW, pixel) * (1.0 - trod * 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb * pit, trodColour, trod);
        if (uGale > 0.01) {
          // In a blizzard loose snow streams low over the ground in long ribbons.
          vec2 flow = vOn.xz - uBlown * 13.0, runs = vec2(dot(flow, uWindDir) / 9.0, dot(flow, vec2(-uWindDir.y, uWindDir.x)) / 1.7);
          float ribbon = smoothstep(0.46, 0.68, texture2D(uSnowMap, runs * 0.5).b * 0.65 + texture2D(uSnowMap, runs * vec2(0.9, 1.7) + 0.4).b * 0.35);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.9, 0.96), ribbon * uGale * 0.7 * (1.0 - trod));
        }`)
      .replace('#include <opaque_fragment>', `
        vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
        float bright = dot(lit, vec3(0.333)), thin = exp(-vDeep * 16.0);
        outgoingLight += vec3(0.1, 0.32, 0.85) * thin * bright * 0.3 * (1.0 - trod) + vec3(0.9, 0.96, 1.0) * glint * (bright * 5.0 + 0.04);
        vec3 warm = campLight(vOn, upW);
        outgoingLight = besideLamp(outgoingLight, warm) + diffuseColor.rgb * warm;
        vec3 toHouse = vOn - uHouse;
        float away = boxAway(toHouse.xz, vec2(${(4.1).toFixed(1)}, 3.6));
        if (away < 6.4) outgoingLight += diffuseColor.rgb * cabinLight(toHouse, upW) * (1.0 - smoothstep(2.8, 6.3, away));
        #include <opaque_fragment>`)
  }
  return { geometry, material, uAt, cell }
}

export default function SnowGround({ detail }) {
  const group = useRef()
  const sheets = useMemo(() => {
    const [near, far] = SHEETS[detail ? 'full' : 'light']
    return [sheet(near), sheet(far, near)]
  }, [detail])
  useEffect(() => () => sheets.forEach((s) => { s.geometry.dispose(); s.material.dispose() }), [sheets])

  useFrame(() => {
    group.current.visible = (env.seasonMix.winter > 0.02 || player.position.y > 17)
    for (const { uAt, cell } of sheets) uAt.value.set(Math.round(player.position.x / cell) * cell, Math.round(player.position.z / cell) * cell)
  })
  return (
    <group ref={group}>
      {sheets.map((s, i) => <mesh key={i} geometry={s.geometry} material={s.material} frustumCulled={false} receiveShadow />)}
    </group>
  )
}
