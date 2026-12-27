import { AROUND, DECK, RADIUS_GLSL, WINDOWS, WRAP } from './plan'

// Lime plaster on brick, for `lampLit` in cabin/materials.js. `vBrick` is metres round the wall and
// metres up it. The windows are cut out here, and their deep sides, marked in vInfo.z, are left alone.
const f = (v) => v.toFixed(3), round = (n) => f(n / AROUND) // whole repeats round the tower, so nothing shows a seam
const cells = (n) => `vec2(${f(n / AROUND)}, ${f(n / AROUND)})`
// `crackAt` is shared with the standing stones in the grove.
export const CRACK_GLSL = /* glsl */ `
    vec2 cellHash(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
    // Distance to the nearest join in a crazy paving of cells, where plaster cracks.
    float crackAt(vec2 p, float wrap) {
      vec2 id = floor(p), in_ = fract(p);
      float d1 = 9.0, d2 = 9.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(float(i), float(j)), c = id + o;
        c.x = mod(c.x, wrap);
        vec2 v = o + cellHash(c) * 0.9 - in_;
        float d = dot(v, v);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      return sqrt(d2) - sqrt(d1);
    }`
export const PLASTER = {
  head: /* glsl */ `
    float wallRise = 0.0, windowEdge = 9.0;
    ${CRACK_GLSL}
    float drifts(vec2 p, float wrap) {
      vec2 id = floor(p), t = fract(p);
      t = t * t * (3.0 - 2.0 * t);
      vec2 a = vec2(mod(id.x, wrap), id.y), b = vec2(mod(id.x + 1.0, wrap), id.y);
      return mix(mix(cellHash(a).x, cellHash(b).x, t.x), mix(cellHash(a + vec2(0.0, 1.0)).x, cellHash(b + vec2(0.0, 1.0)).x, t.x), t.y);
    }`,
  color: /* glsl */ `
    float up_ = vBrick.y, inside_ = vInfo.z;
    if (inside_ < 0.5) {
      float squeeze = ${RADIUS_GLSL} / ${f(WRAP)};
      vec4 wins[${WINDOWS.length}] = vec4[${WINDOWS.length}](${WINDOWS.map(([a, y, w, h]) => `vec4(${f(a * WRAP)}, ${f(y)}, ${f(w / 2)}, ${f(h / 2)})`).join(', ')});
      for (int i = 0; i < ${WINDOWS.length}; i++) {
        vec2 q = vec2((vBrick.x - wins[i].x) * squeeze, up_ - wins[i].y);
        windowEdge = min(windowEdge, q.y > wins[i].w ? length(vec2(q.x, q.y - wins[i].w)) - wins[i].z : max(abs(q.x) - wins[i].z, -wins[i].w - q.y));
      }
      if (windowEdge < 0.0) discard;
    }
    float soft = texture2D(uSnowMap, vBrick * ${cells(3)} + 0.3).b, mid_ = texture2D(uSnowMap, vBrick * ${cells(8)}).b, fine_ = texture2D(uSnowMap, vBrick * ${cells(26)} + 0.6).b;
    float px_ = length(fwidth(vBrick)), close_ = 1.0 - smoothstep(0.02, 0.09, px_);
    vec3 speck = texture(uSurfColor, vec3(vUvs, 2.0)).rgb / 0.4;
    // Trowelled by hand: broad pale and ochre patches with a fine grain.
    vec3 lime = vColor.rgb * (0.8 + soft * 0.26 + mid_ * 0.14) * mix(vec3(1.0), speck, 0.24);
    lime = mix(lime, lime * vec3(1.02, 0.9, 0.7), smoothstep(0.42, 0.7, soft * 0.6 + mid_ * 0.4) * 0.55);

    // Where it has come away: low down, under the balcony, and round the windows.
    float loose = drifts(vBrick * ${cells(11)} + 0.4, 11.0) * 0.55 + drifts(vBrick * ${cells(29)}, 29.0) * 0.2 + (mid_ - 0.45) * 0.22 + (fine_ - 0.45) * 0.12 + 0.12 + 0.04 * exp(-max(windowEdge, 0.0) * 3.5)
      + 0.05 * (1.0 - smoothstep(0.9, 2.6, up_)) + 0.035 * smoothstep(0.7, 0.0, abs(up_ - ${f(DECK + 0.9)}));
    float bare = inside_ > 0.5 ? 0.0 : smoothstep(0.655, 0.667, loose);
    vec2 laid = vec2(vBrick.x * ${round(56)}, up_ / 0.092);
    float course = floor(laid.y);
    laid.x += 0.5 * mod(course, 2.0);
    vec2 one = vec2(mod(floor(laid.x), 56.0), course), in_ = fract(laid), toEdge = min(in_, 1.0 - in_) * vec2(0.247, 0.092);
    float odd = fract(sin(dot(one, vec2(12.99, 78.23))) * 43758.55), clear_ = 1.0 - smoothstep(0.02, 0.07, px_);
    float joint = (1.0 - smoothstep(0.005, 0.011, min(toEdge.x, toEdge.y) + (fine_ - 0.45) * 0.006)) * clear_;
    vec3 brick_ = mix(vec3(0.33, 0.12, 0.07), vec3(0.44, 0.2, 0.12), odd) * (0.65 + fine_ * 0.7) * mix(vec3(1.0), speck, 0.5);
    brick_ = mix(brick_, vec3(0.36, 0.32, 0.27) * (0.7 + fine_ * 0.5), joint);
    // Bricks still wear smears of lime.
    brick_ = mix(brick_, vColor.rgb * 0.75, smoothstep(0.52, 0.72, fine_ * 0.7 + (0.72 - loose) * 2.2) * 0.5);

    // Cracks run between patches, wide ones first and hairlines off them.
    vec2 bend = (vec2(mid_, soft) - 0.45) * 0.55 + (fine_ - 0.45) * 0.1;
    float gate = smoothstep(0.4, 0.58, drifts(vBrick * ${cells(7)} + 0.8, 7.0) + 0.06 * exp(-max(windowEdge, 0.0) * 2.5));
    float crack = inside_ > 0.5 ? 0.0 : (1.0 - smoothstep(0.004, 0.011 + px_ * 0.5, crackAt(vBrick * ${cells(9)} + bend, 9.0))) * gate * (1.0 - smoothstep(0.02, 0.06, px_) * 0.55);
    if (close_ > 0.0 && inside_ < 0.5) crack = max(crack, (1.0 - smoothstep(0.004, 0.018 + px_ * 1.2, crackAt(vBrick * ${cells(27)} + bend * 1.6, 27.0))) * smoothstep(0.56, 0.7, drifts(vBrick * ${cells(13)}, 13.0)) * 0.6 * close_);
    crack *= 1.0 - bare;

    // Rain has washed dirt down from the cap, the balcony and every sill.
    float streak = smoothstep(0.38, 0.72, texture2D(uSnowMap, vec2(vBrick.x * ${round(18)}, up_ * 0.05)).b);
    float washed = streak * max(smoothstep(6.2, 8.3, up_), smoothstep(1.7, ${f(DECK - 0.1)}, up_) * step(up_, ${f(DECK)}));
    lime *= mix(vec3(1.0), vec3(0.6, 0.55, 0.47), washed * 0.62);
    diffuseColor.rgb = mix(lime, brick_, bare);
    // A pale broken lip round each hole, with its shadow on the bricks below.
    float lip = smoothstep(0.636, 0.655, loose) * (1.0 - bare) * step(inside_, 0.5);
    diffuseColor.rgb *= 1.0 + lip * 0.1 - bare * (1.0 - smoothstep(0.667, 0.688, loose)) * 0.42;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.27, 0.23, 0.19), crack * 0.85);
    // Damp and algae climb a little way up from the stones.
    float damp_ = 1.0 - smoothstep(0.9, 2.5, up_ + (soft - 0.45) * 2.2);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.62, 0.5), damp_ * 0.75);
    diffuseColor.rgb *= 1.0 - uWet * 0.22 * (1.0 - uSnow);
    // The sides of a window get darker the deeper they go.
    if (inside_ > 0.5) diffuseColor.rgb *= 1.0 - vInfo.y * 0.45;
    wallRise = (1.0 - bare) * 0.022 - crack * 0.007 + (bare * (1.0 - joint) * 0.007) + (mid_ * 0.02 + fine_ * 0.004) * (1.0 - bare);
    surfOpen = 1.0 - bare * joint * 0.45 - crack * 0.4;
    surfTilt *= 0.25;
    surfMetal = 0.0;
    surfRough = mix(0.93, 0.6, uWet * 0.5 * (1.0 - uSnow));
    surfFrost *= 0.4;`,
  normal: /* glsl */ `
    {
      vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
      float det = dot(px, r1);
      vec3 slope_ = sign(det) * (dFdx(wallRise) * r1 + dFdy(wallRise) * r2) * close_;
      normal = normalize(abs(det) * normal - slope_ * 0.8);
    }`,
  // Lamplight from inside, soaking the deep sides of each window and spilling just past its edge.
  light: /* glsl */ `
    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.5, 0.16) * uLit * uFire * (vInfo.z > 0.5 ? 0.12 + vInfo.y * 1.5 : 0.3 * exp(-max(windowEdge, 0.0) * 7.0));`,
}
