import { lazy, Suspense, useEffect, useState } from 'react'
import { useGameStore } from '../../../store/useGameStore'

// The travel stop comes in its own file, fetched and built only once the rest of the island is ready, so it never makes
// anyone wait at the loading screen.
const TravelStop = lazy(async () => { const stop = await import('./TravelStop'); await stop.prepare(); return stop })

export default function LazyTravelStop() {
  const settled = useGameStore((s) => s.ready && !s.arriving), [open, setOpen] = useState(false)
  useEffect(() => {
    if (!settled) return
    const id = setTimeout(() => setOpen(true), 60)
    return () => clearTimeout(id)
  }, [settled])
  return open && <Suspense fallback={null}><TravelStop /></Suspense>
}
