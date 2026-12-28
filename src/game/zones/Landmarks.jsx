import { CylinderCollider, RigidBody } from '@react-three/rapier'
import { heightAt, WALKWAYS } from '../world/heightfield'
import { landmark } from '../world/layout'
import LanternTower from './lamps/LanternTower'
import LampPosts from './lamps/LampPosts'
import Campsite from './camp/Campsite'
import Boat from './bridges/Boat'
import Flag from './bridges/Flag'
import Walkway from './bridges/Walkway'
import Grove from './grove/Grove'
import Ruins from './ruins/Ruins'
import Windmill from './mill/Windmill'
import { frames } from './bridges/frame'

const STONE = '#9a948a'

const at = (id) => { const l = landmark(id); return [l.x, heightAt(l.x, l.z), l.z] }

function Summit() {
  const [x, y, z] = at('summit')
  const stones = [[0, 0.4, 0, 1.2], [0.1, 1.2, 0.1, 0.8], [-0.1, 1.8, 0, 0.55], [0, 2.25, 0, 0.36]]
  return (
    <>
      {stones.map(([sx, sy, sz, r], i) => (
        <mesh key={i} position={[x + sx, y + sy, z + sz]} rotation-y={i} scale={[r, r * 0.68, r]} castShadow>
          <dodecahedronGeometry />
          <meshStandardMaterial roughness={0.85} color={STONE} flatShading />
        </mesh>
      ))}
      <Flag position={[x + 1.6, y, z + 0.6]} />
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[1.3, 1.1]} position={[x, y + 1.3, z]} />
      </RigidBody>
    </>
  )
}

function Pier() {
  const pier = WALKWAYS[0]
  return (
    <>
      <Flag position={[pier.b.x - 1.2, pier.yb - 0.12, pier.b.z - 0.5]} color="#2a9d90" foot="deck" />
      <Boat x={pier.b.x + 3.6} z={pier.b.z - 6} />
    </>
  )
}

export default function Landmarks() {
  return (
    <>
      {frames.map((f) => <Walkway key={f.id} frame={f} />)}
      <Windmill />
      <Grove />
      <Ruins />
      <Campsite />
      <Summit />
      <Pier />
      <LanternTower />
      <LampPosts />
    </>
  )
}
