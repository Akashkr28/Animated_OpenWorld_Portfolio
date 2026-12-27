import { useEffect, useMemo, useRef } from 'react'
import { islandRadius } from '../game/world/heightfield'
import { ISLET, LANDMARKS, MOUNTAIN, PATHS, RIVER, SOCIAL, ZONES } from '../game/world/layout'
import { SEASON_SECONDS } from '../game/world/environment'
import { player } from '../game/player/playerState'
import { teleportTo } from '../game/teleport'
import { zoneText } from '../data/portfolio'
import { useGameStore } from '../store/useGameStore'

export const WORLD = 240 // world units from centre to the map's edge
export const pct = (v) => ((v + WORLD) / (WORLD * 2)) * 100
const VIEW = 80 // units shown from the player to the minimap's edge
const ZOOM = WORLD / VIEW

// The map wears the season too, changing over the same few seconds as the island.
const PALETTE = {
  spring: { land: '#9fcb66', shore: '#f3dfb0', hill: '#9a958c', peak: '#f4f6fb', river: '#5fd6c6', road: '#ead2a0' },
  summer: { land: '#5c9a45', shore: '#f1d9a8', hill: '#8d877d', peak: '#eef1f6', river: '#3fc4b6', road: '#ecd09a' },
  autumn: { land: '#c98f3e', shore: '#ead0a0', hill: '#8b8277', peak: '#eef1f6', river: '#4fa9a4', road: '#f0dcb4' },
  winter: { land: '#e6ecf4', shore: '#cfd8e4', hill: '#b3bac6', peak: '#ffffff', river: '#9ccbe0', road: '#b9ab98' },
}
const SEA = { spring: '#2a80b0', summer: '#1f74a6', autumn: '#2a6788', winter: '#3b6888' }
const fade = (property) => `${property} ${SEASON_SECONDS}s ease-in-out`
export const useSea = () => ({ backgroundColor: SEA[useGameStore((s) => s.season) ?? 'summer'], transition: fade('background-color') })

export function MapBase() {
  const tone = PALETTE[useGameStore((s) => s.season) ?? 'summer']
  const fill = (key) => ({ fill: tone[key], transition: fade('fill') }), line_ = (key) => ({ stroke: tone[key], transition: fade('stroke') })
  const { shore, roads, river } = useMemo(() => {
    const pts = []
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2, r = islandRadius(a) * 0.96
      pts.push(`${pct(Math.cos(a) * r).toFixed(1)},${pct(Math.sin(a) * r).toFixed(1)}`)
    }
    const line = (points) => points.map((p) => `${pct(p.x).toFixed(1)},${pct(p.z).toFixed(1)}`).join(' ')
    return { shore: pts.join(' '), roads: PATHS.map((p) => line(p.points)), river: line(RIVER) }
  }, [])
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
      <polygon points={shore} style={{ fill: tone.land, stroke: tone.shore, transition: `${fade('fill')}, ${fade('stroke')}` }} strokeWidth="0.8" strokeLinejoin="round" />
      <circle cx={pct(ISLET.x)} cy={pct(ISLET.z)} r="3.4" style={{ fill: tone.land, stroke: tone.shore, transition: `${fade('fill')}, ${fade('stroke')}` }} strokeWidth="0.6" />
      <circle cx={pct(MOUNTAIN.x)} cy={pct(MOUNTAIN.z)} r="8" style={fill('hill')} />
      <circle cx={pct(MOUNTAIN.x)} cy={pct(MOUNTAIN.z)} r="3.4" style={fill('peak')} />
      <polyline points={river} fill="none" style={line_('river')} strokeWidth="1.1" strokeLinejoin="round" />
      {roads.map((r, i) => <polyline key={i} points={r} fill="none" style={line_('road')} strokeWidth="0.55" strokeLinejoin="round" />)}
    </svg>
  )
}

export default function Minimap() {
  const layer = useRef()
  const sea = useSea()
  const arrow = useRef()
  const visited = useGameStore((s) => s.visited)
  const discovered = useGameStore((s) => s.discovered)

  // The map slides under a fixed arrow, so the player is always in the centre.
  useEffect(() => {
    let frame
    const tick = () => {
      if (layer.current) {
        const x = pct(player.position.x) / 100, z = pct(player.position.z) / 100
        layer.current.style.transform = `translate(${(0.5 / ZOOM - x) * 100}%, ${(0.5 / ZOOM - z) * 100}%)`
        arrow.current.style.transform = `translate(-50%,-50%) rotate(${Math.PI - player.yaw}rad)`
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <nav aria-label="Island map" className="hud relative size-32 rounded-full p-1.5 sm:size-40">
      <div style={sea} className="relative size-full overflow-clip rounded-full shadow-[inset_0_0_18px_rgb(6_5_22/0.7)]">
      <div ref={layer} className="absolute top-0 left-0" style={{ width: `${ZOOM * 100}%`, height: `${ZOOM * 100}%` }}>
        <MapBase />
        <span aria-hidden="true" title="Find me online" className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-[#4aa3ff]" style={{ left: `${pct(SOCIAL.x)}%`, top: `${pct(SOCIAL.z)}%` }} />
        {LANDMARKS.filter((l) => discovered[l.id]).map((l) => (
          <span key={l.id} className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-apricot" style={{ left: `${pct(l.x)}%`, top: `${pct(l.z)}%` }} />
        ))}
        {Object.entries(ZONES).map(([id, zone]) => (
          <button
            key={id}
            type="button"
            onClick={(e) => { teleportTo(id); e.currentTarget.blur() }}
            aria-label={`Go to ${zoneText[id].label}${visited[id] ? ' (visited)' : ''}`}
            title={zoneText[id].label}
            className="group absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center"
            style={{ left: `${pct(zone.x)}%`, top: `${pct(zone.z)}%` }}
          >
            <span
              className="block size-3 rounded-full border-2 border-night transition-transform group-hover:scale-150 group-focus-visible:scale-150"
              style={{ background: zone.color }}
            />
          </button>
        ))}
      </div>
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 size-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgb(255_244_227/0.35),transparent_70%)]" />
      <svg ref={arrow} viewBox="0 0 12 12" className="pointer-events-none absolute top-1/2 left-1/2 size-4 drop-shadow-[0_0_4px_rgb(255_194_122)]" aria-hidden="true">
        <path d="M6 0 11 12 6 9 1 12Z" fill="#fff4e3" stroke="#1b1838" strokeWidth="1" strokeLinejoin="round" />
      </svg>
      </div>
      <span aria-hidden="true" className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/3 rounded-md bg-night px-1.5 font-display text-[10px] font-extrabold text-apricot ring-1 ring-apricot/50">N</span>
    </nav>
  )
}
