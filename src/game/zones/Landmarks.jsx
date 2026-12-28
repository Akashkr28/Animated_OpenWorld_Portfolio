import { WALKWAYS } from '../world/heightfield'
import LanternTower from './lamps/LanternTower'
import LampPosts from './lamps/LampPosts'
import Campsite from './camp/Campsite'
import Boat from './bridges/Boat'
import Flag from './bridges/Flag'
import Walkway from './bridges/Walkway'
import Grove from './grove/Grove'
import Ruins from './ruins/Ruins'
import Summit from './summit/Summit'
import Windmill from './mill/Windmill'
import { frames } from './bridges/frame'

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
