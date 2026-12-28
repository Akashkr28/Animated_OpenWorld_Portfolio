import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useRapier } from '@react-three/rapier'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import * as THREE from 'three'
import { distToPath, distToRiver, distToZone, heightAt, heightBefore, mulberry32, openGround, slopeBefore, smoothstep, WALKWAYS } from './heightfield'
import { addSeasonal, addSway } from './uniforms'
import FallingLeaves from './FallingLeaves'
import Splashes from './Splashes'
import SeasonLife from './SeasonLife'
import { buildTrees } from './trees'
import { buildPines, pineGirth } from './pines'
import { seeThrough } from '../player/playerState'
import PineForest from './PineForest'
import { rockGeometries, rockMaterial } from '../zones/Yard'
import { HOUSE, ISLET, landmark, nearSocial, villageGreen, WATERFALL } from './layout'
import { RIVER_ROCKS, SEA_ROCKS } from './seaMaps'

function part(geometry, color, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(...scale),
  ))
  const c = new THREE.Color(color)
  const colors = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.deleteAttribute('uv')
  return g
}

function scatter({ seed, tries, spacing, accept }) {
  const rand = mulberry32(seed)
  const placed = []
  for (let i = 0; i < tries; i++) {
    const x = (rand() - 0.5) * 460, z = (rand() - 0.5) * 460
    if (!accept(x, z, heightBefore(x, z), rand)) continue
    if (placed.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < spacing * spacing)) continue
    placed.push({ x, z, y: heightAt(x, z), scale: 0.8 + rand() * 0.55, rot: rand() * 6.28, tint: 0.88 + rand() * 0.2 })
  }
  return placed
}

function placeInstances(mesh, items, hue = 0) {
  const dummy = new THREE.Object3D()
  const color = new THREE.Color()
  items.forEach((item, i) => {
    dummy.position.set(item.x, item.y - 0.05, item.z)
    dummy.rotation.set(0, item.rot, 0)
    dummy.scale.setScalar(item.scale)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    // Trees also drift a little warmer or cooler, so a forest isn't one flat green.
    const shift = Math.sin(item.rot * 7) * hue
    mesh.setColorAt(i, color.setRGB(item.tint * (1 + shift), item.tint, item.tint * (1 - shift)))
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
}

function Instances({ geometry, items, sway, flat = true, castShadow = true }) {
  const mesh = useRef()
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, flatShading: flat })
    return addSeasonal(sway ? addSway(m, sway) : m, { dry: !!sway })
  }, [flat, sway])

  useLayoutEffect(() => placeInstances(mesh.current, items), [items])

  return <instancedMesh ref={mesh} args={[geometry, material, items.length]} castShadow={castShadow} frustumCulled={false} />
}

function Rocks({ geometry: shape, items }) {
  const mesh = useRef()
  const geometry = useMemo(() => {
    const g = shape.clone()
    g.setAttribute('aLevel', new THREE.InstancedBufferAttribute(Float32Array.from(items, (r) => r.level ?? 0), 1))
    return g
  }, [shape, items])
  useLayoutEffect(() => placeInstances(mesh.current, items), [items])
  return <instancedMesh ref={mesh} args={[geometry, rockMaterial, items.length]} castShadow receiveShadow frustumCulled={false} />
}

// Each species has a few variants so neighbouring trees don't look cloned.
function Forest({ species, items }) {
  return species.variants.map((geometry, v) => {
    const mine = items.filter((_, i) => i % species.variants.length === v)
    return mine.length > 0 && <TreeInstances key={v} geometry={geometry} items={mine} species={species} />
  })
}

function TreeInstances({ geometry, items, species }) {
  const mesh = useRef()
  useLayoutEffect(() => placeInstances(mesh.current, items, 0.09), [items])
  return (
    <instancedMesh
      ref={mesh} args={[geometry, species.material, items.length]} customDepthMaterial={species.depth}
      castShadow receiveShadow frustumCulled={false}
    />
  )
}

const clear = (x, z, gap) => distToPath(x, z) > gap && distToZone(x, z) > 1.5 && distToRiver(x, z) > 1.6 && !nearSocial(x, z, 2.5) && openGround(x, z) > gap

// Nothing stands between the end of the long bridge and the lantern tower. A boulder there is rolled
// round to the far side.
const summit = landmark('summit')
const tower = landmark('isle'), bridgeEnd = WALKWAYS.find((w) => w.id === 'isle').b
const onIslet = (x, z) => Math.hypot(x - ISLET.x, z - ISLET.z) < ISLET.radius + 4
function betweenBridgeAndTower(x, z) {
  const dx = tower.x - bridgeEnd.x, dz = tower.z - bridgeEnd.z, l = Math.hypot(dx, dz)
  const along = ((x - bridgeEnd.x) * dx + (z - bridgeEnd.z) * dz) / l, off = Math.abs((x - bridgeEnd.x) * dz - (z - bridgeEnd.z) * dx) / l
  return along > -2 && along < l + 2 && off < 3.4
}
function asideFromTower(rock) {
  const dx = tower.x - bridgeEnd.x, dz = tower.z - bridgeEnd.z, l = Math.hypot(dx, dz)
  const along = ((rock.x - bridgeEnd.x) * dx + (rock.z - bridgeEnd.z) * dz) / l, off = Math.abs((rock.x - bridgeEnd.x) * dz - (rock.z - bridgeEnd.z) * dx) / l
  if (along < 0 || along > l + 2 || off > 5) return rock
  const x = tower.x - 7.5, z = tower.z + 7
  return { ...rock, x, z, y: rock.y - heightAt(rock.x, rock.z) + heightAt(x, z) }
}

// Static colliders are created directly: hundreds of React components would slow startup.
function useTreeColliders(trees, rocks) {
  const { rapier, world } = useRapier()
  useEffect(() => {
    const made = [
      ...trees.map((t) => { const c = world.createCollider(rapier.ColliderDesc.cylinder(1.6, t.girth ?? 0.42 * t.scale).setTranslation(t.x, t.y + 1.5, t.z)); seeThrough.add(c.handle); return c }),
      ...rocks.map((r) => world.createCollider(rapier.ColliderDesc.ball(0.75 * r.scale).setTranslation(r.x, r.y + 0.2, r.z))),
    ]
    return () => { seeThrough.clear(); made.forEach((c) => world.removeCollider(c, false)) }
  }, [rapier, world, trees, rocks])
}

export default function Scatter({ dense }) {
  const data = useMemo(() => {
    const forest = (x) => smoothstep(-40, -95, x)
    // Only the snowy pines stand round the waterfall, and right up to the top of its cliff.
    const falls = (x, z) => 1 - smoothstep(38, 52, Math.hypot(x - WATERFALL.x, z - WATERFALL.z))
    // Nothing grows between the falls and where people stand to look at them.
    const inView = (x, z) => { const dx = x - WATERFALL.x, dz = z - WATERFALL.z, d = Math.hypot(dx, dz); return d < 46 && d > 1 && (dx * -0.48 + dz * 0.877) / d > 0.84 }
    const fromHouse = (x, z) => Math.hypot(x - HOUSE.x, z - HOUSE.z)
    // The cabin's woods stand in three bands, with open ground between them for the mist to lie in.
    const band = (d, a, b) => smoothstep(a - 2.5, a + 1, d) * (1 - smoothstep(b - 1, b + 2.5, d))
    const woods = (x, z) => {
      const d = fromHouse(x, z) + Math.sin(Math.atan2(z - HOUSE.z, x - HOUSE.x) * 5) * 2.5
      if (d > 104) return null
      return Math.max(band(d, 15, 23) * 0.75, band(d, 36, 52) * 0.95, band(d, 70, 100) * 0.95)
    }
    const pines = scatter({
      seed: 11, tries: dense ? 15000 : 7000, spacing: 4.4,
      accept: (x, z, h, rand) => !onIslet(x, z) && h > 1 && h < 21 + falls(x, z) * 7 && !inView(x, z) && clear(x, z, 4.4) && slopeBefore(x, z) < 0.62 + falls(x, z) * 0.12 && rand() < (woods(x, z) ?? 0.14 + forest(x) * 0.8 + falls(x, z) * 0.6),
    })
    const blossoms = scatter({
      seed: 23, tries: 2600, spacing: 6,
      accept: (x, z, h, rand) => h > 1 && h < 12 && clear(x, z, 3.2) && falls(x, z) < 0.5 && fromHouse(x, z) > 24 && (distToZone(x, z) < 11 || rand() < 0.04),
    }).filter((b) => !pines.some((p) => (p.x - b.x) ** 2 + (p.z - b.z) ** 2 < 9))
    const oaks = scatter({
      seed: 37, tries: dense ? 3000 : 1500, spacing: 8,
      accept: (x, z, h, rand) => h > 1 && h < 13 && falls(x, z) < 0.5 && fromHouse(x, z) > 56 && clear(x, z, 4) && slopeBefore(x, z) < 0.5 && rand() < 0.3,
    }).filter((o) => !pines.some((p) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < 16))
    // Palms belong to the little island and nowhere else, and it has no pines.
    const palms = scatter({ seed: 31, tries: 60000, spacing: 4.6, accept: (x, z, h) => onIslet(x, z) && h > 0.35 && clear(x, z, 1.6) && !betweenBridgeAndTower(x, z) })
    const rocks = scatter({ seed: 47, tries: 2600, spacing: 7, accept: (x, z, h) => h > 0.1 && slopeBefore(x, z) < 0.6 && clear(x, z, 3) }).map(asideFromTower).filter((r) => Math.hypot(r.x - summit.x, r.z - summit.z) > 7)
    const tufts = scatter({
      seed: 59, tries: dense ? 16000 : 7000, spacing: 1.5,
      accept: (x, z, h) => h > 0.9 && h < 16 && distToPath(x, z) > 2.4 && distToZone(x, z) > 0 && distToRiver(x, z) > 1 && slopeBefore(x, z) < 0.7 && !nearSocial(x, z, 0.5) && openGround(x, z) > 0.3,
    })
    // Taken out afterwards, so clearing the village moves nothing anywhere else on the island.
    const kept = (list) => list.filter((q) => { const open = villageGreen(q.x, q.z); return open < 1 && (open === 0 || Math.abs(Math.sin(q.x * 12.9898 + q.z * 78.233) * 43758.5453) % 1 > open) })
    return { pines: kept(pines), oaks: kept(oaks), blossoms: kept(blossoms), palms, rocks: kept(rocks), tufts: kept(tufts) }
  }, [dense])

  const trees = useMemo(() => [...data.pines.map((p) => ({ ...p, girth: pineGirth(p) })), ...data.oaks, ...data.blossoms, ...data.palms], [data])
  const stones = useMemo(() => [...data.rocks, ...SEA_ROCKS, ...RIVER_ROCKS], [data])
  useTreeColliders(trees, stones)
  if (import.meta.env.DEV) window.__scatter = data // for checking placement

  const kit = useMemo(() => {
    const trees = buildTrees(dense)
    return { ...trees, pine: { ...trees.pine, levels: buildPines(dense) } }
  }, [dense])
  const geo = useMemo(() => ({
    tuft: mergeGeometries([
      ...Array.from({ length: 9 }, (_, i) => {
        const a = i * 2.4
        return part(new THREE.ConeGeometry(0.035, 0.42 + (i % 3) * 0.13, 3), i % 2 ? '#6fb35a' : '#88c768', {
          at: [Math.cos(a) * 0.11, 0.24, Math.sin(a) * 0.11], rot: [Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32],
        })
      }),
      part(new THREE.IcosahedronGeometry(0.05, 0), '#ffd27a', { at: [0.09, 0.5, 0.03] }),
    ]),
  }), [])

  return (
    <>
      <PineForest kit={kit.pine} items={data.pines} dense={dense} />
      <Forest species={kit.oak} items={data.oaks} />
      <Forest species={kit.blossom} items={data.blossoms} />
      <Forest species={kit.palm} items={data.palms} />
      <FallingLeaves blossoms={data.blossoms} oaks={data.oaks} dense={dense} />
      {rockGeometries.map((geometry, i) => <Rocks key={i} geometry={geometry} items={stones.filter((r, k) => (r.shape ?? k % 3) === i)} />)}
      <Splashes rocks={stones} />
      <SeasonLife blossoms={data.blossoms} oaks={data.oaks} pines={data.pines} dense={dense} />
      <Instances geometry={geo.tuft} items={data.tufts} sway={0.42} castShadow={false} />
    </>
  )
}
