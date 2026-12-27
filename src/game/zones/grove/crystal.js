import * as THREE from 'three'
import { mulberry32 } from '../../world/heightfield'
import { MIRROR_GLSL, mirror } from '../../world/mirror'
import { world } from '../../world/uniforms'

// A clear crystal, cut from flat planes: six sides, and six slopes at each end, none quite even. The
// shader knows the same planes, so it can follow light in through one facet, round the inside, and out.
const V = (x, y, z) => new THREE.Vector3(x, y, z)
const planes = (() => {
  const rand = mulberry32(717), list = []
  for (let k = 0; k < 6; k++) list.push([(k / 6) * Math.PI * 2 + (rand() - 0.5) * 0.16, 0, 0.215 + rand() * 0.05])
  for (const [end, peak] of [[1, 0.66], [-1, 0.55]]) for (let k = 0; k < 6; k++) {
    const slope = 0.5 + rand() * 0.16
    list.push([(k / 6) * Math.PI * 2 + (rand() - 0.5) * 0.2, end * slope, Math.sin(slope) * (peak + rand() * 0.07)])
  }
  return list.map(([a, tilt, d]) => new THREE.Vector4(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt), d))
})()

export function crystalGeometry() {
  const at = (p) => V(p.x, p.y, p.z), corners = [], position = [], normal = [], m = new THREE.Matrix3()
  // Every point where three planes meet, and that no other plane cuts off.
  for (let a = 0; a < planes.length; a++) for (let b = a + 1; b < planes.length; b++) for (let c = b + 1; c < planes.length; c++) {
    const [p, q, r] = [planes[a], planes[b], planes[c]]
    m.set(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z)
    if (Math.abs(m.determinant()) < 1e-5) continue
    const v = V(p.w, q.w, r.w).applyMatrix3(m.invert())
    if (planes.every((o) => at(o).dot(v) <= o.w + 1e-6)) corners.push(v)
  }
  for (const p of planes) {
    const n = at(p), x = V(-n.z, 0, n.x).normalize(), y = n.clone().cross(x), face = corners.filter((v) => Math.abs(n.dot(v) - p.w) < 1e-5)
    if (face.length < 3) continue
    const mid = face.reduce((s, v) => s.add(v), V(0, 0, 0)).multiplyScalar(1 / face.length), turn = (v) => { const d = v.clone().sub(mid); return Math.atan2(d.dot(y), d.dot(x)) }
    face.sort((v, w) => turn(v) - turn(w))
    for (let k = 0; k < face.length; k++) {
      const tri = [mid, face[k], face[(k + 1) % face.length]]
      if (tri[1].clone().sub(mid).cross(tri[2].clone().sub(mid)).dot(n) < 0) tri.reverse()
      for (const v of tri) { position.push(v.x, v.y, v.z); normal.push(n.x, n.y, n.z) }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  return g
}

export const crystalMaterial = () => new THREE.ShaderMaterial({
  uniforms: { ...mirror, uPlanes: { value: planes }, uSpin: { value: new THREE.Vector2(1, 0) }, uTint: { value: new THREE.Color() }, uLight: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunlight: { value: 1 }, uTime: world.uTime },
  vertexShader: /* glsl */ `
    varying vec3 vIn, vEye;
    flat varying vec3 vFacet;
    void main() {
      vIn = position;
      vFacet = normal;
      vEye = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix) / dot(modelMatrix[0].xyz, modelMatrix[0].xyz); // seen from inside the crystal's own frame
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec4 uPlanes[${planes.length}];
    uniform vec2 uSpin;
    uniform vec3 uTint, uSun;
    uniform float uLight, uSunlight, uTime;
    varying vec3 vIn, vEye;
    flat varying vec3 vFacet;
    ${MIRROR_GLSL}
    vec3 out_(vec3 d) { return vec3(d.x * uSpin.x + d.z * uSpin.y, d.y, d.z * uSpin.x - d.x * uSpin.y); }
    void main() {
      vec3 n = normalize(vFacet), eye = normalize(vIn - vEye), p = vIn, d = refract(eye, n, 1.0 / 1.55), face = n;
      float facing = max(dot(-eye, n), 0.0), far = 0.0, turns = 0.0;
      vec3 left = d;
      // Straight on until it meets a facet, then out through it, or back in if it strikes at too low a slant.
      for (int k = 0; k < 5; k++) {
        float near = 9.0;
        for (int i = 0; i < ${planes.length}; i++) {
          float along = dot(uPlanes[i].xyz, d);
          if (along < 0.0001) continue;
          float t = (uPlanes[i].w - dot(uPlanes[i].xyz, p)) / along;
          if (t < near) { near = t; face = uPlanes[i].xyz; }
        }
        near = max(near, 0.0);
        p += d * near;
        far += near;
        left = refract(d, -face, 1.55);
        if (dot(left, left) > 0.0) break;
        d = reflect(d, -face);
        p -= face * 0.0005;
        turns += 1.0;
        left = d;
      }
      // Each colour bends by its own amount, which fringes the edges.
      vec3 red = refract(d, -face, 1.51), blue = refract(d, -face, 1.61);
      if (dot(red, red) == 0.0) red = left;
      if (dot(blue, blue) == 0.0) blue = left;
      vec3 seen = vec3(surroundings(out_(red), 0.6).r, surroundings(out_(left), 0.6).g, surroundings(out_(blue), 0.6).b);
      seen = seen / (1.0 + seen * 0.55); // a lantern behind it would otherwise fill a whole facet with white
      seen *= exp(-far * (1.0 - uTint) * 1.9) * (1.0 - turns * 0.07);
      // The far facets catch light by the way they lie, so they can be told apart through the near ones.
      float cut = 0.5 + 0.5 * dot(face, normalize(vec3(0.4, 0.7, 0.55)));
      float slant = 0.5 + 0.5 * dot(n, normalize(vec3(-0.6, 0.55, 0.3)));
      vec3 c = seen * (0.72 + cut * 0.45);
      c += uTint * (0.04 + uLight * (0.05 + 0.5 * cut * cut * cut + 0.16 * smoothstep(0.1, 0.9, far) + 0.2 * slant * slant) * (0.94 + 0.06 * sin(uTime * 1.3)));
      float mirrorLike = 0.045 + 0.955 * pow(1.0 - facing, 5.0);
      c = mix(c, surroundings(out_(reflect(eye, n)), 0.0), mirrorLike);
      // Polished edges.
      float rim = 9.0;
      for (int i = 0; i < ${planes.length}; i++) {
        float lies = dot(uPlanes[i].xyz, n);
        if (lies > 0.999) continue;
        rim = min(rim, (uPlanes[i].w - dot(uPlanes[i].xyz, vIn)) / sqrt(max(1.0 - lies * lies, 0.001)));
      }
      float wide = max(fwidth(vIn.x) + fwidth(vIn.y) + fwidth(vIn.z), 0.004);
      c += mix(vec3(0.8, 0.9, 1.0), uTint, 0.5) * (1.0 - smoothstep(0.0, wide * 1.2, rim)) * (0.16 + uLight * 0.3);
      c += vec3(1.0, 0.95, 0.88) * pow(max(dot(out_(reflect(eye, n)), uSun), 0.0), 160.0) * uSunlight;
      gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
      #include <colorspace_fragment>
    }`,
})
