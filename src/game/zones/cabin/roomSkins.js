import * as THREE from 'three'
import { canvasMap, scratchMap, snowMap, surfaces } from '../../world/textures'
import { world } from '../../world/uniforms'
import { indoor, indoors, ROOM_GLSL } from './indoors'
import { LEAN } from './materials'

// What things in the cabin's room are made of. They read the same wood, metal, stone and cloth textures as the outside, lit
// by the room. Every part says which it wears in `aInfo`: [surface, worn edge, paint], as the Mesher writes it. Besides the
// surfaces in world/textures.js there are two more, drawn from noise, and a marker for boards that get walked on.
export const PLASTER = 6, LEATHER = 7, TRODDEN = -1

// Each piece of furniture can dissolve, so as not to hide the robot, and glow, when he's near enough to use it. Which piece a
// vertex belongs to is in `aPiece`, numbered as in cabin/furnish.js.
export const pieces = { uGone: { value: new Float32Array(11) }, uNear: { value: new Float32Array(11) } }
const PIECE = {
  head: 'uniform float uGone[11], uNear[11];\nvarying float vPiece;',
  color: /* glsl */ `
    int piece_ = int(vPiece + 0.5);
    float gone_ = uGone[piece_];
    if (gone_ > 0.01 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < gone_) discard;
    roomGlow = vec3(1.0, 0.62, 0.26) * uNear[piece_];`,
}

const HASH = 'float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }'
const SURFACE = {
  key: 'surface', uniforms: { ...surfaces, ...scratchMap, ...snowMap, uDamp: indoors.uDamp },
  vertexHead: 'attribute vec2 aUv;\nattribute float aPiece;\nattribute vec3 aInfo;\nvarying vec2 vUvs;\nvarying vec3 vInfo;\nvarying float vPiece;', vertex: 'vUvs = aUv;\nvInfo = aInfo;\nvPiece = aPiece;',
  head: /* glsl */ `
    uniform highp sampler2DArray uSurfColor, uSurfDetail;
    uniform sampler2D uScratches, uSnowMap;
    uniform float uDamp;
    varying vec2 vUvs;
    varying vec3 vInfo;
    float surfRough = 0.85, surfMetal = 0.0;
    vec2 surfTilt = vec2(0.0);
    ${HASH}
    ${LEAN}`,
  color: /* glsl */ `
    float layer = floor(vInfo.x + 0.5), paint = max(vInfo.z, 0.0), trod = step(vInfo.z, -0.5);
    if (layer < 4.5) {
      vec3 grain = texture(uSurfColor, vec3(vUvs, layer)).rgb / 0.4, data = texture(uSurfDetail, vec3(vUvs, layer)).rgb, open3 = texture(uSurfDetail, vec3(vUvs, 5.0)).rgb;
      float light = dot(grain, vec3(0.333));
      roomOpen = layer == 0.0 ? open3.r : layer == 1.0 ? open3.g : layer == 2.0 ? open3.b : 1.0;
      surfTilt = (data.rg - 0.502) * (layer == 0.0 ? 1.7 : 2.0) * (1.0 - paint * 0.5);
      surfRough = clamp(data.b * 1.15 + 0.08, 0.3, 1.0);
      if (layer == 0.0) {
        // Indoors the wood has never seen rain: smoother and warmer than outside, with its knots showing.
        vec3 bare = diffuseColor.rgb * mix(vec3(1.0), grain, 0.82);
        float board = floor(vUvs.y * 13.0), side = fract(vUvs.y * 13.0) - 0.5, along_ = vUvs.x * 1.6, cell = floor(along_ / 0.62);
        vec2 id = vec2(cell, board);
        if (rHash(id) > 0.79) {
          float big = 0.007 + rHash(id + 3.1) * 0.011, d = length(vec2((along_ - (cell + 0.25 + rHash(id + 7.7) * 0.5) * 0.62) * 0.6, (side - (rHash(id + 1.3) - 0.5) * 0.55) * 0.12));
          float knot = 1.0 - smoothstep(big * 0.7, big * 1.25, d), rings = 0.5 + 0.5 * sin(d * 1500.0);
          bare *= mix(vec3(1.0), vec3(0.42, 0.33, 0.27) * (0.85 + rings * 0.4), knot);
          bare *= 1.0 - 0.2 * (1.0 - smoothstep(big, big * 2.8, d)) * rings;
          surfRough = mix(surfRough, 0.45, knot);
        }
        vec3 painted = diffuseColor.rgb * mix(vec3(1.0), grain, 0.35);
        diffuseColor.rgb = mix(bare * (1.0 + vInfo.y * 0.3 * smoothstep(0.6, 1.1, light)), painted, paint);
        surfRough = mix(surfRough * 0.86, 0.5, paint);
        roomShine = 0.035;
        if (trod > 0.5) {
          // The floor: waxed once, scuffed since, and rubbed dull and pale where most feet go.
          float scuff = texture2D(uScratches, vRoom.xz * 0.55).r + texture2D(uScratches, vRoom.zx * 0.93 + 0.37).r * 0.7, patchy = texture2D(uSnowMap, vRoom.xz * 0.23).b;
          float busy = (1.0 - smoothstep(0.7, 2.6, length((vRoom.xz - vec2(1.6, 0.0)) * vec2(0.55, 1.0)))) * 0.6 + smoothstep(0.42, 0.62, patchy) * 0.4;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(1.17, 1.13, 1.06), busy * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.012, clamp(scuff, 0.0, 1.0) * (0.22 + busy * 0.25));
          surfRough = clamp(surfRough * 0.72 + busy * 0.16 + scuff * 0.25, 0.25, 1.0);
          roomShine = 0.17 * (1.0 - surfRough);
          // What the weather brings in: a wet patch by the door, thinning to drips further into the room.
          if (uDamp > 0.01) {
            vec2 from = (vRoom.xz - vec2(3.5, 0.0)) * vec2(0.62, 0.95);
            float far_ = length(from), blot = texture2D(uSnowMap, vRoom.xz * 0.47 + 0.2).b * 0.7 + texture2D(uSnowMap, vRoom.xz * 1.9).b * 0.3;
            vec2 cell_ = floor(vRoom.xz * 9.0), in_ = fract(vRoom.xz * 9.0) - 0.5;
            float drip = rHash(cell_ + 5.0) < 0.34 * (1.0 - smoothstep(0.7, 1.9, far_)) ? 1.0 - smoothstep(0.1, 0.16, length(in_ - (vec2(rHash(cell_), rHash(cell_ + 2.0)) - 0.5) * 0.6) / (0.5 + rHash(cell_ + 9.0) * 0.8)) : 0.0;
            float wet_ = max(smoothstep(0.0, 0.17, blot - 0.27 - far_ * 0.19), drip) * uDamp;
            diffuseColor.rgb *= 1.0 - wet_ * 0.5;
            roomWet = wet_;
            surfRough = mix(surfRough, 0.16, wet_);
            surfTilt *= 1.0 - wet_ * 0.8;
            roomShine = mix(roomShine, 0.75, wet_);
          }
        }
      } else if (layer == 3.0) {
        // No sky in here to mirror, so metal keeps some of its own colour and gets its gleam from the fire and lamps.
        vec3 mask = texture(uSurfDetail, vec3(vUvs, 6.0)).rgb;
        roomOpen = mix(1.0, mask.r, 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), grain, 0.55), diffuseColor.rgb * mix(vec3(1.0), grain, 0.15), paint) * (1.0 + vInfo.y * 0.7 * (1.0 - paint));
        surfRough = clamp(mix(data.b * 0.95, 0.38, paint) - vInfo.y * 0.1, 0.24, 1.0);
        surfTilt *= 1.0 - paint * 0.4;
        roomShine = mix(0.42 * mask.g, 0.2, paint);
      } else {
        diffuseColor.rgb *= mix(vec3(1.0), grain, 0.85) * (1.0 + vInfo.y * 0.25);
      }
    } else if (layer == ${PLASTER}.0) {
      // Lime plaster, laid by hand: broad sweeps of the trowel, a sandy grain and a few hairline cracks.
      vec3 broad = texture2D(uSnowMap, mat2(0.96, -0.28, 0.28, 0.96) * vUvs * 0.21).rgb, mid_ = texture2D(uSnowMap, mat2(0.8, 0.6, -0.6, 0.8) * vUvs * 0.87 + 0.3).rgb, fine = texture2D(uSnowMap, vUvs * 5.2).rgb;
      diffuseColor.rgb *= 0.82 + broad.b * 0.26 + mid_.b * 0.09 + (fine.b - 0.45) * 0.1;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.93, 0.81), smoothstep(0.42, 0.66, broad.b * 0.6 + mid_.b * 0.4));
      surfTilt = (broad.rg - 0.5) * 0.75 + (mid_.rg - 0.5) * 0.7 + (fine.rg - 0.5) * 0.45;
      surfRough = 0.95;
      roomOpen = 0.84 + fine.b * 0.3;
    } else if (layer == ${LEATHER}.0) {
      // Bookcloth and leather, faded in patches and rubbed through to the board along every edge.
      vec3 hide = texture2D(uSnowMap, vUvs * 2.6).rgb, worn = texture2D(uSnowMap, vUvs * 0.8 + 0.2).rgb;
      diffuseColor.rgb *= 0.78 + hide.b * 0.26 + worn.b * 0.2;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.29, 0.19) * (0.7 + hide.b * 0.6), vInfo.y * smoothstep(0.52, 0.68, worn.b * 0.5 + hide.b * 0.6) * 0.5);
      surfTilt = (hide.rg - 0.5) * 0.5;
      surfRough = 0.62;
      roomShine = 0.05;
    } else {
      // Plain things, from paper to glazed clay. Their paint value is how glossy they are.
      surfRough = mix(0.88, 0.22, paint);
      roomShine = paint * 0.34;
    }`,
  normal: 'if (!(dot(normal, normal) > 0.1)) normal = vec3(0.0, 0.0, 1.0); // a sliver with no direction would turn the whole screen black\nnormal = lean(normal, vUvs, surfTilt);\nroughnessFactor = surfRough;\nmetalnessFactor = surfMetal;',
}

// Woven cloth, from the tent's own canvas. `aCloth` is [how coarse the threads are, how much daylight comes through, how freely it hangs].
const CLOTH = {
  key: 'cloth', uniforms: { ...canvasMap, ...pieces, uTime: world.uTime, uWind: world.uWind },
  vertexHead: 'attribute vec2 aUv;\nattribute vec3 aCloth;\nattribute float aPiece;\nuniform float uTime, uWind;\nvarying vec2 vWeave, vCloth;\nvarying float vPiece;',
  // Whatever hangs stirs in the draught, its foot most, and more when it's blowing outside.
  vertex: 'vWeave = aUv;\nvCloth = aCloth.xy;\nvPiece = aPiece;\nif (aCloth.z > 0.0) { float a_ = uTime * 1.05 + position.x * 1.7 + position.z * 2.3; transformed.xz += vec2(sin(a_ * 0.83 + 1.0) * 0.6, sin(a_) + 0.45 * sin(a_ * 1.9 + position.x * 3.0)) * aCloth.z * aCloth.z * (0.012 + uWind * 0.03); }',
  head: `uniform sampler2D uCanvas;\nvarying vec2 vWeave, vCloth;\nvec3 weave;\n${PIECE.head}\n${LEAN}`,
  color: /* glsl */ `
    ${PIECE.color}
    weave = texture2D(uCanvas, vWeave / (0.42 * vCloth.x)).rgb;
    float soiled = texture2D(uCanvas, vWeave.yx / 2.3).b;
    diffuseColor.rgb *= (0.62 + weave.b * 0.72) * (0.9 + soiled * 0.18);
    roomOpen = 0.7 + weave.b * 0.45;
    roomSheer = vCloth.y * (0.6 + weave.b * 0.7);`,
  normal: 'normal = lean(normal, vWeave, (weave.rg - 0.5) * 1.7);\nroughnessFactor = 1.0;',
}

const standard = (options) => new THREE.MeshStandardMaterial({ vertexColors: true, ...options })
export const surfaceSkin = () => indoor(standard(), SURFACE)
// The same for furniture, which can fade and glow. The walls and floor never do, and are quicker to draw without it.
export const furnitureSkin = () => indoor(standard(), { ...SURFACE, key: 'furniture', uniforms: { ...SURFACE.uniforms, ...pieces }, head: `${PIECE.head}\n${SURFACE.head}`, color: `${PIECE.color}\n${SURFACE.color}` })
export const clothSkin = (options) => indoor(standard({ side: THREE.DoubleSide, ...options }), CLOTH)

// ---- Inside the stove. It's lit only by its own fire, so it has a light of its own: brick and iron glowing nearest the
// flames, and logs burnt black with embers breathing in their cracks. `aHeat` is how much of a thing is on fire.
export const hearthSkin = () => new THREE.ShaderMaterial({
  vertexColors: true, uniforms: { ...snowMap, uTime: world.uTime, uBlaze: indoors.uBlaze },
  vertexShader: 'attribute float aHeat;\nvarying vec3 vAt, vN, vC;\nvarying float vHeat;\nvoid main() { vAt = position; vN = normal; vC = color; vHeat = aHeat; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform float uTime, uBlaze;
    varying vec3 vAt, vN, vC;
    varying float vHeat;
    void main() {
      vec2 on = abs(vN.y) > 0.6 ? vAt.xz : abs(vN.x) > 0.6 ? vAt.zy : vAt.xy;
      float rough_ = texture2D(uSnowMap, on * 4.1).b, fine = texture2D(uSnowMap, on * 11.0 + 0.3).b;
      vec3 to = vec3(0.04, 0.05, 0.0) - vAt;
      float d2 = dot(to, to);
      vec3 c = vC * (0.5 + rough_ * 0.6) * vec3(1.0, 0.42, 0.12) * uBlaze * (0.25 + 0.75 * max(dot(normalize(vN), to / sqrt(d2)), 0.0)) * 0.19 / (0.03 + d2);
      if (vHeat > 0.01) {
        float crack = rough_ * 0.62 + fine * 0.38, breathe = 0.65 + 0.35 * sin(uTime * 1.6 + vAt.z * 21.0 + vAt.y * 13.0) * sin(uTime * 0.8 + vAt.x * 17.0);
        float ember = (1.0 - smoothstep(0.0, 0.055, abs(crack - 0.44))) * 0.8 + smoothstep(0.5, 0.4, crack) * 0.35;
        c += mix(vec3(0.55, 0.05, 0.0), vec3(1.0, 0.5, 0.1), ember * breathe) * ember * breathe * vHeat * (0.55 + uBlaze * 0.6);
      }
      gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
      #include <colorspace_fragment>
    }`,
})

// One sheet of flame. Three stand one behind another, each with its own height, pace and colour.
export const flameSkin = (pace, tall, shift, hot) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...snowMap, uTime: world.uTime, uBlaze: indoors.uBlaze },
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform float uTime, uBlaze;
    varying vec2 vUv;
    void main() {
      float t = uTime * ${pace.toFixed(2)};
      float sway = (texture2D(uSnowMap, vec2(vUv.x * 0.3 + ${shift.toFixed(2)}, vUv.y * 0.24 - t * 0.33)).b - 0.45) * 0.55 * vUv.y;
      float x = vUv.x + sway, licks = texture2D(uSnowMap, vec2(x * 0.62 + ${shift.toFixed(2)}, vUv.y * 0.17 - t * 0.3)).b * 0.65 + texture2D(uSnowMap, vec2(x * 1.5 + ${(shift * 2.3).toFixed(2)}, vUv.y * 0.42 - t * 0.62)).b * 0.35;
      float bed = smoothstep(0.02, 0.28, vUv.x) * smoothstep(0.98, 0.72, vUv.x), high = ${tall.toFixed(2)} * (0.7 + uBlaze * 0.3) * (0.45 + licks * 1.15) * (0.35 + bed * 0.65);
      float heat = clamp((high - vUv.y) * 3.4, 0.0, 1.0) * bed * smoothstep(0.0, 0.05, vUv.y);
      heat *= smoothstep(0.28, 0.5, licks + (1.0 - vUv.y) * 0.34);
      vec3 c = mix(vec3(0.75, 0.09, 0.01), vec3(1.0, 0.4, 0.06), smoothstep(0.05, 0.5, heat));
      c = mix(c, vec3(1.0, 0.8, 0.4), smoothstep(0.45, 1.0, heat) * ${hot.toFixed(2)});
      float a = smoothstep(0.02, 0.35, heat);
      gl_FragColor = vec4(c * a, a * 0.75);
      #include <colorspace_fragment>
    }`,
})
// The stove's glass: soot in the corners and the lamps caught faintly across it.
export const stoveGlass = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { ...snowMap, uBlaze: indoors.uBlaze, uLamps: indoors.uLamps, uSkyIn: indoors.uSkyIn },
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform vec3 uSkyIn;
    uniform float uBlaze, uLamps;
    varying vec2 vUv;
    void main() {
      vec2 q = abs(vUv * 2.0 - 1.0);
      float smoke = texture2D(uSnowMap, vUv * 0.8).b, soot = smoothstep(0.95, 1.75, q.x + q.y + (smoke - 0.45) * 0.9) * 0.85;
      float streak = smoothstep(0.06, 0.0, abs(vUv.x + vUv.y * 0.4 - 0.92)) * 0.5 + smoothstep(0.03, 0.0, abs(vUv.x + vUv.y * 0.4 - 1.03)) * 0.3;
      gl_FragColor = vec4(vec3(0.05, 0.022, 0.01) * soot * uBlaze + (uSkyIn * 0.1 + vec3(0.1, 0.06, 0.03) * uLamps) * streak, soot);
      #include <colorspace_fragment>
    }`,
})

// Steam off the mug: two slow threads that wander, widen and thin out.
export const steamSkin = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { ...snowMap, uTime: world.uTime, uSkyIn: indoors.uSkyIn, uBlaze: indoors.uBlaze, uLamps: indoors.uLamps },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      // Always turned to face you, but standing upright.
      vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      vec2 side = normalize(vec2(cameraPosition.z - root.z, root.x - cameraPosition.x) + 1e-4);
      gl_Position = projectionMatrix * viewMatrix * vec4(root + vec3(side.x, 0.0, side.y) * position.x + vec3(0.0, position.y, 0.0), 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uSnowMap;
    uniform vec3 uSkyIn;
    uniform float uTime, uBlaze, uLamps;
    varying vec2 vUv;
    void main() {
      float y = clamp(vUv.y, 0.0, 1.0), a = 0.0;
      for (int k = 0; k < 2; k++) {
        float s = float(k), wander = (texture2D(uSnowMap, vec2(0.13 + s * 0.41, y * 0.19 - uTime * 0.045)).b - 0.45) * (0.15 + y * 0.85) * 0.8;
        float d = abs(vUv.x - 0.5 - (s - 0.5) * 0.16 - wander);
        a += smoothstep(0.05 + y * 0.13, 0.0, d) * (0.5 + texture2D(uSnowMap, vec2(vUv.x * 0.5 + s * 0.3, y * 0.5 - uTime * 0.11)).b);
      }
      a *= smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.3) * 0.24;
      gl_FragColor = vec4(uSkyIn * 0.5 + vec3(0.42, 0.22, 0.1) * uBlaze * (0.3 + uLamps * 0.7) + 0.05, a);
      #include <colorspace_fragment>
    }`,
})

// Dust, drifting in the warm air. Each speck only shows where light finds it: in a shaft of sun, or near the fire and lamps.
export const dustSkin = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { ...indoors, uTime: world.uTime, uSunward: { value: new THREE.Vector3(0, 1, 0) }, uSunTint: { value: new THREE.Color() }, uPixels: { value: 600 } },
  vertexShader: /* glsl */ `
    attribute vec3 aSeed;
    uniform float uTime, uPixels;
    uniform vec3 uSunward, uSunTint;
    varying vec3 vTint;
    ${ROOM_GLSL}
    void main() {
      float t = uTime * (0.5 + aSeed.y * 0.5);
      vec3 p = position + vec3(sin(t * 0.21 + aSeed.x * 40.0) * 0.5 + sin(t * 0.57 + aSeed.z * 30.0) * 0.12, sin(t * 0.17 + aSeed.z * 50.0) * 0.34, cos(t * 0.19 + aSeed.y * 60.0) * 0.45);
      vec3 to = uFlame - p, lamp = vec3(-2.15, 1.35, -2.22) - p;
      float beam = sunGate(p, uSunward), glow = 0.16 * uBlaze / (0.5 + dot(to, to)) + 0.1 * uLamps / (0.25 + dot(lamp, lamp) * 2.0);
      vTint = uSunTint * beam * 0.28 + vec3(1.0, 0.5, 0.18) * glow;
      vec4 view = modelViewMatrix * vec4(p, 1.0);
      vTint *= smoothstep(0.35, 1.1, -view.z) * (0.45 + 0.55 * sin(t * 1.3 + aSeed.x * 60.0) * sin(t * 0.9 + aSeed.y * 20.0) + 0.3);
      gl_PointSize = clamp((0.006 + aSeed.z * 0.007) * uPixels / max(-view.z, 0.3), 1.6, 7.0);
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: 'varying vec3 vTint;\nvoid main() { float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(max(vTint, vec3(0.0)) * a, 1.0);\n#include <colorspace_fragment>\n}',
})
// Sparks that snap off the logs and wink out on the way up.
export const sparkSkin = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: world.uTime, uBlaze: indoors.uBlaze, uPixels: { value: 600 } },
  vertexShader: /* glsl */ `
    attribute vec3 aSeed;
    uniform float uTime, uBlaze, uPixels;
    varying float vHot;
    void main() {
      float life = fract(uTime * (0.35 + aSeed.x * 0.5) + aSeed.y), round_ = floor(uTime * (0.35 + aSeed.x * 0.5) + aSeed.y), k = fract(sin(round_ * 12.99 + aSeed.z * 78.2) * 43758.5);
      vec3 p = vec3((aSeed.x - 0.5) * 0.16, -0.12 + life * 0.33, (aSeed.z - 0.5) * 0.24) + vec3(0.06, 0.0, (k - 0.5) * 0.2) * life;
      vHot = step(0.45, k) * (1.0 - life) * uBlaze;
      vec4 view = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = clamp(0.006 * uPixels / max(-view.z, 0.3), 1.4, 6.0);
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: 'varying float vHot;\nvoid main() { gl_FragColor = vec4(vec3(1.0, 0.55, 0.16) * max(vHot, 0.0) * smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)), 1.0);\n#include <colorspace_fragment>\n}',
})
