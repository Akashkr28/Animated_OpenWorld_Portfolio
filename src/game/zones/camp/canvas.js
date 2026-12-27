import * as THREE from 'three'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { heightAt } from '../../world/heightfield'
import { CAMP } from '../../world/layout'
import { canvasMap, snowMap } from '../../world/textures'
import { world } from '../../world/uniforms'

// Woven cloth that lets some light through, so the lamp glows in the tent's walls and the fire shows
// faintly from inside. Seams, hems and stitches are drawn from how far each point is from an edge.
export const canvas = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 })
canvas.customProgramCacheKey = () => 'camp-canvas'
canvas.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, campfire, canvasMap, snowMap, { uSnow: world.uSnow, uWet: world.uWet, uNight: world.uNight, uFloor: { value: heightAt(CAMP.x, CAMP.z) } })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aUv, aCloth;\nvarying vec2 vWeave, vCloth;\nvarying vec3 vPlace;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWeave = aUv;\nvCloth = aCloth;\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform sampler2D uCanvas, uSnowMap;
      uniform float uSnow, uWet, uNight, uFloor;
      varying vec2 vWeave, vCloth;
      varying vec3 vPlace;
      vec3 weave;
      float seamRise = 0.0;
      ${CAMP_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      weave = texture2D(uCanvas, vWeave / 0.42).rgb;
      vec3 stain = texture2D(uSnowMap, vWeave / 1.9).rgb;
      diffuseColor.rgb *= 0.72 + weave.b * 0.56;
      diffuseColor.rgb *= 0.88 + stain.b * 0.26;
      // Panels are joined every metre with a doubled, stitched seam, and hems are doubled too.
      float seam = abs(fract(vWeave.x + 0.5) - 0.5), join = vCloth.y * smoothstep(0.026, 0.02, seam), hem = smoothstep(0.05, 0.042, vCloth.x);
      float row = max(vCloth.y * smoothstep(0.0035, 0.002, abs(seam - 0.016)), smoothstep(0.0035, 0.002, abs(vCloth.x - 0.036)));
      float dash = smoothstep(0.38, 0.3, abs(fract((vWeave.x + vWeave.y) * 42.0) - 0.5));
      seamRise = max(join, hem);
      diffuseColor.rgb *= 1.0 - seamRise * 0.16;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.55, 0.42), row * dash * 0.65);
      // Mud and damp creep up from the ground.
      float up = vPlace.y - uFloor, damp = smoothstep(0.42, 0.02, up + (stain.b - 0.45) * 0.35);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.45, 0.4), damp * (0.5 + 0.5 * max(uSnow, uWet)));`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), q0 = cross(py, normal), q1 = cross(normal, px);
      vec2 tx = dFdx(vWeave), ty = dFdy(vWeave);
      vec3 T = q0 * tx.x + q1 * ty.x, B = q0 * tx.y + q1 * ty.y;
      float most = max(dot(T, T), dot(B, B));
      vec2 tilt = (weave.rg - 0.5) * 1.5;
      if (most > 0.0) normal = normalize(normal + (T * tilt.x + B * tilt.y) * inversesqrt(most));
      vec3 facingUp = (vec4(normal, 0.0) * viewMatrix).xyz;
      float dusted = uSnow * smoothstep(0.35, 0.75, facingUp.y) * smoothstep(0.35, 0.62, texture2D(uSnowMap, vWeave / 0.8).b) * step(0.5, vCloth.y) * 0.6;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.92), dusted);`)
    .replace('#include <opaque_fragment>', `
      vec3 out_ = normalize(facingUp), through = vec3(0.62, 0.5, 0.36) * (1.0 - seamRise * 0.45) * (0.75 + weave.b * 0.5);
      outgoingLight += diffuseColor.rgb * (fireLight(vPlace, out_) + fireLight(vPlace, -out_) * through * 0.35);
      // Straight from the lamp on the inside, and soaked through the cloth on the outside.
      vec3 toLamp = uTentLamp.xyz - vPlace;
      float d2 = dot(toLamp, toLamp), side_ = dot(out_, toLamp / sqrt(d2));
      outgoingLight += diffuseColor.rgb * vec3(1.0, 0.6, 0.25) * uTentLamp.w * (max(side_, 0.0) * 1.15 + max(-side_, 0.0) * through * 6.0 + 0.08) / (0.45 + d2 * 0.75) * (1.0 - smoothstep(2.2, 4.0, sqrt(d2)));
      // Pale cloth picks up what moonlight there is.
      outgoingLight += diffuseColor.rgb * vec3(0.1, 0.14, 0.26) * uNight * smoothstep(1.2, 3.5, up);
      outgoingLight += diffuseColor.rgb * postLight(vPlace, out_);
      outgoingLight *= mix(0.62, 1.0, smoothstep(0.0, 0.3, up));
      #include <opaque_fragment>`)
}
