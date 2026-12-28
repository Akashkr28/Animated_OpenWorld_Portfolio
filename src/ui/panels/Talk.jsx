import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Arrow, Close, Github } from '../icons'
import { projects } from '../../data/portfolio'
import { homeOf } from '../../data/village'

// Talking to a keeper. Everything said and every link is the project's own entry in data/portfolio.js: its greeting or
// summary to begin with, then what it does, then how it was made.
function script(project) {
  const hello = project.greeting ?? `${project.title}. ${project.summary}.`
  if (project.sections) return { hello, what: project.sections, how: '' }
  const sentences = project.description.replace(/([.!?])\s+(?=[A-Z])/g, '$1\n').split('\n'), made = sentences.filter((s) => s.startsWith('Built '))
  return { hello, what: [{ text: sentences.filter((s) => !made.includes(s)).join(' ') }], how: made.join(' ') }
}

export default function Talk({ id, onClose }) {
  const project = projects.find((p) => p.id === id), { keeper, asks = {} } = homeOf(id), lines = script(project)
  const [topic, setTopic] = useState('hello')
  const card = useRef(), choices = useRef(), words = useRef()

  useEffect(() => {
    const before = document.activeElement
    choices.current.querySelector('button').focus({ preventScroll: true })
    return () => before?.focus?.()
  }, [])
  useEffect(() => { words.current.scrollTop = 0 }, [topic])

  // Arrows walk through the choices, a number picks one, and Tab stays inside. Escape is handled for every panel at once.
  const onKeyDown = (e) => {
    const all = [...choices.current.querySelectorAll('a, button')], at = all.indexOf(document.activeElement)
    const go = (i) => { e.preventDefault(); all[(i + all.length) % all.length].focus() }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(at + 1)
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(at < 0 ? all.length - 1 : at - 1)
    else if (e.key === 'Tab') go(at + (e.shiftKey ? -1 : 1))
    else if (/^[1-9]$/.test(e.key) && all[e.key - 1]) { e.preventDefault(); all[e.key - 1].focus(); all[e.key - 1].click() }
  }

  const options = [
    ['What it does', { onClick: () => setTopic('what'), 'aria-pressed': topic === 'what' }],
    [asks.how ?? 'How I built it', { onClick: () => setTopic('how'), 'aria-pressed': topic === 'how' }],
    project.demo && [asks.demo ?? 'Live demo', { href: project.demo }, Arrow],
    project.github && ['GitHub', { href: project.github }, Github],
    ['Close', { onClick: onClose }, Close],
  ].filter(Boolean)

  return (
    <motion.div
      className="fixed inset-0 z-30 flex items-end justify-center bg-gradient-to-t from-night/75 via-night/10 to-transparent px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-8"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <motion.div
        ref={card} role="dialog" aria-modal="true" aria-labelledby="talk-who" aria-describedby="talk-words" onKeyDown={onKeyDown}
        className="hud hud-corners flex max-h-[min(78dvh,36rem)] w-full max-w-3xl flex-col rounded-3xl p-4 sm:p-6"
        initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 30 }}
      >
        <p id="talk-who" className="flex shrink-0 items-center gap-2 font-display text-sm font-bold text-apricot">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: project.color, boxShadow: `0 0 10px ${project.color}` }} />
          {keeper.role} <span className="min-w-0 truncate font-semibold text-cream/60">· {project.title}</span>
        </p>
        {project.label && <p className="mt-1 shrink-0 text-xs font-semibold text-cream/75">{project.label}</p>}
        <div ref={words} id="talk-words" aria-live="polite" className="mt-2 min-h-14 overflow-y-auto overscroll-contain pr-1 text-[0.9375rem] leading-relaxed text-cream sm:text-base">
          {topic === 'hello' && <p className="font-display text-lg leading-snug font-bold sm:text-xl">{lines.hello}</p>}
          {topic === 'what' && (
            <>
              {project.images && (
                <div className="mb-3 grid grid-cols-3 gap-2 [@media(max-height:499px)]:hidden">
                  {project.images.map((i) => <img key={i.src} src={i.src} alt={i.alt} width="1120" height="630" className="aspect-video w-full rounded-lg object-cover object-top ring-1 ring-cream/15" />)}
                </div>
              )}
              {project.sections && <p className="mb-2">{project.summary}</p>}
              {lines.what.map((s) => <p key={s.text} className="mt-2 first:mt-0">{s.heading && <strong className="font-bold text-apricot">{s.heading}: </strong>}{s.text}</p>)}
            </>
          )}
          {topic === 'how' && (
            <>
              {lines.how && <p className="mb-2.5">{lines.how}</p>}
              <ul className="flex flex-wrap gap-1.5" aria-label="Built with">{project.tech.map((t) => <li key={t} className="chip">{t}</li>)}</ul>
            </>
          )}
        </div>
        <div ref={choices} className="mt-4 grid shrink-0 grid-cols-2 gap-2 sm:flex">
          {options.map(([label, props, Glyph], i) => {
            const chosen = props['aria-pressed'], Tag = props.href ? 'a' : 'button'
            return (
              <Tag
                key={label} {...props} {...(props.href ? { target: '_blank', rel: 'noreferrer' } : { type: 'button' })}
                className={`${chosen ? 'btn-primary' : 'btn-ghost'} min-h-11 justify-center !px-3 whitespace-nowrap sm:flex-auto ${label === 'Close' ? 'max-sm:col-span-2' : ''}`}
              >
                <span aria-hidden="true" className="hidden text-xs opacity-60 md:inline">{i + 1}</span>{label}{Glyph && <Glyph className="size-4" />}
              </Tag>
            )
          })}
        </div>
      </motion.div>
    </motion.div>
  )
}
