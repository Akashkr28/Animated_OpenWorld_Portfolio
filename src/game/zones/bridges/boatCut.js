import * as THREE from 'three'
import { HULL } from './boatShape'

// Where the boat is: x, z, then the cosine and sine of its heading. The sea reads this to leave out
// the water inside the hull, froth along its sides and darken beneath it.
export const boatCut = { value: new THREE.Vector4(1e5, 1e5, 1, 0) }
export const BOAT_GLSL = /* glsl */ `
  uniform vec4 uBoat;
  // Metres outside the hull at the waterline. Negative is inside.
  float outsideBoat(vec2 p) {
    vec2 q = p - uBoat.xy;
    if (dot(q, q) > 16.0) return 9.0;
    vec2 l = vec2(q.x * uBoat.z - q.y * uBoat.w, q.x * uBoat.w + q.y * uBoat.z);
    float t = l.x / ${(HULL.half - 0.26).toFixed(2)}, wide = ${(HULL.beam * 0.66).toFixed(3)} * (t < -0.15 ? 0.72 + 0.28 * smoothstep(-1.0, -0.15, t) : sqrt(max(0.0, 1.0 - pow((t + 0.15) / 1.12, 2.2))));
    return max(abs(l.y) - wide, (abs(t) - 1.0) * 2.0);
  }
`
