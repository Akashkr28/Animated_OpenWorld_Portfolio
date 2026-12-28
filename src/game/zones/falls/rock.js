import * as THREE from 'three'
import { CAMP_GLSL, campfire } from '../../world/campfire'
import { AO_LAYER, snowMap, surfaces } from '../../world/textures'
import { SEASON_GLSL, world } from '../../world/uniforms'
import { across, foot, LANDS, lip, out } from './place'

const n = (v) => v.toFixed(4)
// How soaked a place is by the falls: 1 in the water's path and the spray, fading out to the sides.
export const SOAKED_GLSL = /* glsl */ `
  float soakedAt(vec3 p) {
    vec2 q = p.xz - vec2(${n(lip.x)}, ${n(lip.z)});
    float s = dot(q, vec2(${across.map(n)})), d = dot(q, vec2(${out.map(n)})), low = 1.0 - smoothstep(0.5, 7.0, p.y - ${n(foot.y)});
    return (1.0 - smoothstep(0.0, 1.5 + low * 2.4, abs(s) - 2.4 - low * 1.6)) * (1.0 - smoothstep(${n(LANDS + 1.5)}, ${n(LANDS + 5)}, d)) * smoothstep(-5.0, -1.0, d);
  }`

// Bedded rock. The stone is laid from the world's own axes, so it never stretches and neighbouring
// blocks match, with thin beds, upright cracks, wet stone by the water and snow on every ledge.
export const cliffMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9 })
cliffMaterial.customProgramCacheKey = () => 'cliff'
cliffMaterial.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, surfaces, snowMap, campfire, { uSpring: world.uSpring, uAutumn: world.uAutumn, uSnow: world.uSnow, uWet: world.uWet, uNight: world.uNight })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vOn, vFaces;\nvarying float vOwn;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      mat4 set_ = modelMatrix;
      vOwn = 0.0;
      #ifdef USE_INSTANCING
        set_ = set_ * instanceMatrix;
        vOwn = fract(instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.9);
      #endif
      vOn = (set_ * vec4(transformed, 1.0)).xyz;
      // Blocks are stretched to size, so their faces need the inverse of that stretch.
      vec3 grow = vec3(dot(set_[0].xyz, set_[0].xyz), dot(set_[1].xyz, set_[1].xyz), dot(set_[2].xyz, set_[2].xyz));
      vFaces = mat3(set_) * (normal / grow);`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      uniform highp sampler2DArray uSurfColor, uSurfDetail;
      uniform sampler2D uSnowMap;
      uniform float uWet, uNight;
      varying vec3 vOn, vFaces;
      varying float vOwn;
      vec3 lean3 = vec3(0.0);
      float shut = 1.0, soaked = 0.0, lying = 0.0;
      ${SEASON_GLSL}
      ${CAMP_GLSL}
      ${SOAKED_GLSL}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 faces = normalize(vFaces), side = pow(abs(faces), vec3(5.0));
      side /= side.x + side.y + side.z;
      vec3 stone = vec3(0.0), big = vOn / 3.4 + vOwn * 3.0, small = vOn / 1.15;
      float open_ = 0.0;
      for (int k = 0; k < 3; k++) {
        float w = k == 0 ? side.x : k == 1 ? side.y : side.z;
        if (w < 0.04) continue;
        ivec2 a = k == 0 ? ivec2(2, 1) : k == 1 ? ivec2(0, 2) : ivec2(0, 1);
        vec2 b = vec2(big[a.x], big[a.y]), c = vec2(small[a.x], small[a.y]);
        vec2 bx = dFdx(vOn.xz) * 0.0 + vec2(dFdx(vOn)[a.x], dFdx(vOn)[a.y]) / 3.4, by = vec2(dFdy(vOn)[a.x], dFdy(vOn)[a.y]) / 3.4;
        stone += w * textureGrad(uSurfColor, vec3(b, 2.0), bx, by).rgb * textureGrad(uSurfColor, vec3(c, 2.0), bx * 2.96, by * 2.96).rgb / 0.16;
        vec2 tilt = (textureGrad(uSurfDetail, vec3(b, 2.0), bx, by).rg - 0.5) * 1.3 + (textureGrad(uSurfDetail, vec3(c, 2.0), bx * 2.96, by * 2.96).rg - 0.5) * 1.0;
        lean3[a.x] += w * tilt.x;
        lean3[a.y] += w * tilt.y;
        open_ += w * textureGrad(uSurfDetail, vec3(b, ${AO_LAYER}.0), bx, by).b;
      }
      float upright = 1.0 - smoothstep(0.45, 0.8, abs(faces.y)), pixel = length(fwidth(vOn)), close_ = 1.0 - smoothstep(0.02, 0.12, pixel);
      vec2 rough_ = texture2D(uSnowMap, vec2(dot(vOn.xz, vec2(0.7, 0.71)), vOn.y) * 0.16).rb;
      // Thin beds within each block, some softer and worn back into dark lines.
      float bed = vOn.y * 2.9 + vOn.x * 0.22 - vOn.z * 0.13 + rough_.y * 1.6, soft_ = fract(sin(floor(bed) * 47.3) * 91.7);
      float line_ = (1.0 - smoothstep(0.02, 0.1 + soft_ * 0.06, abs(fract(bed) - 0.5))) * step(0.35, soft_) * upright * close_;
      // Upright cracks, wandering, and closed in places.
      vec2 flat_ = normalize(vec2(-faces.z, faces.x) + 1e-4);
      float run_ = dot(vOn.xz, flat_) * 0.85 + vOwn * 5.0 + (rough_.x - 0.5) * 1.6;
      float crack = (1.0 - smoothstep(0.004, 0.03, abs(fract(run_) - 0.5) * (0.6 + rough_.y))) * step(0.42, fract(sin(floor(run_) * 12.7 + floor(bed * 0.35) * 3.1) * 437.5)) * upright * close_;
      diffuseColor.rgb *= vec3(0.25, 0.229, 0.2) * mix(0.78, 1.22, soft_ * 0.6 + rough_.y * 0.5) * stone * mix(0.55, 1.0, open_);
      shut = (1.0 - line_ * 0.55) * (1.0 - crack * 0.75);
      diffuseColor.rgb *= shut;
      lean3.y += line_ * 0.5 * sign(fract(bed) - 0.5);
      soaked = max(soakedAt(vOn) - (rough_.y - 0.4) * 0.7, 0.0);
      soaked = smoothstep(0.15, 0.7, soaked);
      diffuseColor.rgb *= mix(1.0, 0.42, max(soaked, uWet * 0.85 * (1.0 - uSnow)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.075, 0.03), soaked * smoothstep(0.5, 0.75, rough_.x) * 0.35 * (1.0 - uSnow)); // moss in the spray
      float crumbs = texture2D(uSnowMap, vOn.xz / 0.8).b;
      lying = smoothstep(0.5, 0.72, faces.y + (crumbs - 0.45) * 0.45);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.125, 0.045) * (0.6 + crumbs), lying * (1.0 - uSnow) * (1.0 - smoothstep(18.0, 25.0, vOn.y)) * 0.55 * (1.0 - soaked)); // turf on the ledges
      lying *= snowAt(vOn.y) * (1.0 - soaked * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.8, 0.9), lying);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize((viewMatrix * vec4(normalize(faces + lean3 * (1.0 - lying * 0.8)), 0.0)).xyz);
      roughnessFactor = mix(mix(0.9, 0.24, max(soaked, uWet * 0.8 * (1.0 - uSnow))), 0.7, lying);`)
    .replace('#include <opaque_fragment>', `
      vec3 warm = campLight(vOn, faces);
      outgoingLight = outgoingLight * mix(0.7, 1.0, shut) + diffuseColor.rgb * warm;
      // Night light off the snow and the pale water. Without it, rock facing away from the moon is lost.
      outgoingLight += diffuseColor.rgb * vec3(0.26, 0.34, 0.6) * uNight * mix(0.5, 1.0, uSnow) * (0.75 + 0.25 * faces.y);
      #include <opaque_fragment>`)
}

// Ice that has frozen in columns beside the water: blue in its depths, white where it's rough, and
// grown from its ledge each winter, using the same `aDrop` as the snow.
export const columnIce = new THREE.MeshStandardMaterial({ roughness: 0.2, color: '#9fc4e2' })
columnIce.customProgramCacheKey = () => 'column-ice'
columnIce.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, snowMap, { uSnow: world.uSnow, uNight: world.uNight })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aDrop;\nuniform float uSnow;\nvarying vec3 vOn;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= aDrop * (1.0 - uSnow);\nvOn = (modelMatrix * vec4(transformed, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uSnowMap;\nuniform float uNight;\nvarying vec3 vOn;\nfloat milky = 0.0;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      // Drawn out downward, the way it froze.
      float long_ = texture2D(uSnowMap, vec2(dot(vOn.xz, vec2(1.3, 1.1)), vOn.y * 0.12)).b, grain = texture2D(uSnowMap, vec2(dot(vOn.xz, vec2(4.1, -3.7)), vOn.y * 0.6)).b;
      milky = smoothstep(0.32, 0.62, long_ * 0.65 + grain * 0.35);
      diffuseColor.rgb = mix(vec3(0.2, 0.38, 0.5), vec3(0.74, 0.85, 0.93), milky);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      roughnessFactor = mix(0.12, 0.5, milky);
      normal = normalize(normal + (viewMatrix * vec4((grain - 0.45) * 0.5, (long_ - 0.45) * 0.12, (0.45 - grain) * 0.4, 0.0)).xyz);`)
    .replace('#include <opaque_fragment>', `
      float rim = pow(clamp(1.0 - dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.5);
      outgoingLight += mix(vec3(0.16, 0.36, 0.5), vec3(0.09, 0.17, 0.29), uNight) * (0.3 + rim * 0.9);
      #include <opaque_fragment>`)
}
