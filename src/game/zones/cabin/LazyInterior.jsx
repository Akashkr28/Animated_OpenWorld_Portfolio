import { lazy, Suspense, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { player } from '../../player/playerState'
import { HOUSE } from '../../world/layout'

// The room comes in a file of its own, fetched and built a little at a time when someone walks up to the door. The door only
// starts to open at six metres, so there's time. Until then the windows show painted rooms, as they always did from outside.
const Interior = lazy(async () => { const room = await import('../HouseInterior'); await room.prepare(); return room })
const COMES_AT = 8 // metres from the door

export default function LazyInterior() {
  const [open, setOpen] = useState(false), asked = useRef(false)
  useFrame(() => {
    if (asked.current || Math.hypot(player.position.x - HOUSE.doorX, player.position.z - HOUSE.doorZ) > COMES_AT) return
    asked.current = true
    setOpen(true)
  })
  return open && <Suspense fallback={null}><Interior /></Suspense>
}
