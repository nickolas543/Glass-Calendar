import clsx from 'clsx'
import { useLayoutEffect, useRef, useState } from 'react'
import { addMonths, cap, day as mk, fmt, longDay, weekStart, ymd } from '../lib/dates.ts'
import { byKeys, calm, slide, zoom } from '../lib/motion.ts'
import { useSwipe } from '../lib/swipe.ts'
import { rangeOf, set, setSettings, useSettings, useStore } from '../store.ts'
import type { View } from '../types.ts'
import { Icon, IconButton, Segmented } from './bits.tsx'
import { useMobile, useOccs } from './hooks.ts'
import Agenda from './Agenda.tsx'
import Month from './Month.tsx'
import TimeGrid from './TimeGrid.tsx'

export function step(k: number) {
  const { view, day } = useStore.getState()
  set({ day: view === 'month' ? addMonths(day, k) : day + k * (view === 'day' ? 1 : view === 'three' ? 3 : view === 'week' ? 7 : 30) })
}
export function setView(view: View) {
  set({ view, page: 'cal' })
  setSettings({ view })
}
const VIEWS: [View, string][] = [['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['agenda', 'Agenda']]
const MVIEWS: [View, string][] = [['day', 'Día'], ['three', '3 días'], ['month', 'Mes'], ['agenda', 'Lista']]

/** De lo más cercano a lo más amplio. */
const WIDE: View[] = ['day', 'three', 'week', 'agenda', 'month']

export default function Calendar({ side, onSide }: { side: boolean; onSide(): void }) {
  const s = useSettings(), mobile = useMobile()
  const view = useStore((x) => x.view), day = useStore((x) => x.day), now = useStore((x) => x.today)
  const inbox = useStore((x) => x.inbox), partner = useStore((x) => x.partner), online = useStore((x) => x.online)
  const [from, n] = rangeOf(view, day, s)
  const grid = view === 'day' || view === 'three' || view === 'week'
  const a = ymd(from), b = ymd(from + n - 1)
  const title = grid && a.m !== b.m
    ? `${cap(fmt(from, { month: 'short' }))} – ${fmt(from + n - 1, { month: 'short' })}`
    : cap(fmt(grid ? from : day, { month: 'long' }))
  const body = useRef<HTMLDivElement>(null), at = grid ? from : view === 'month' ? ymd(day).y * 12 + ymd(day).m : day
  const was = useRef({ view, at }), swiped = useRef(false)
  const [peek, setPeek] = useState(false)
  useSwipe(body, mobile && view !== 'agenda', (k) => { swiped.current = !calm(); step(k) }, setPeek)
  useLayoutEffect(() => {
    const p = was.current
    was.current = { view, at }
    if (swiped.current) { swiped.current = false; return }
    if (!byKeys() && (p.view !== view || p.at !== at)) p.view === view ? slide(body.current!, Math.sign(at - p.at)) : zoom(body.current!, WIDE.indexOf(view) < WIDE.indexOf(p.view))
  }, [view, at])
  const note = inbox.find((x) => x.data.date === new Date(now * 864e5).toISOString().slice(0, 10))

  const year = ymd(grid ? from + n - 1 : day).y
  return (
    <main className="cal">
      <header className="cal-head">
        <h1>{title} {!(mobile && year === ymd(now).y) && <span>{mobile ? `’${year % 100}` : year}</span>}</h1>
        {!online && <span className="pill off"><Icon n="offline" /><span className="only-wide">Sin conexión</span></span>}
        {note && (online || !mobile) && <button type="button" className="pill love" onClick={() => set({ page: 'us' })}>💌 <span className="only-wide">Notita de {partner?.name}</span></button>}
        <span className="grow" />
        {!mobile && <Segmented label="Vista" value={view === 'three' ? 'week' : view} options={VIEWS} onChange={setView} />}
        <div className="nav">
          <IconButton n="left" label="Anterior" onClick={() => step(-1)} />
          <button type="button" className="btn small" onClick={() => set({ day: now })}>Hoy</button>
          <IconButton n="right" label="Siguiente" onClick={() => step(1)} />
        </div>
        {mobile ? <IconButton n="gear" label="Ajustes" onClick={() => set({ modal: 'settings' })} />
          : <IconButton n="panel" label={side ? 'Ocultar tareas' : 'Mostrar tareas'} aria-pressed={side} onClick={onSide} />}
      </header>
      {mobile && <Segmented label="Vista" value={view === 'week' ? 'day' : view} options={MVIEWS} onChange={setView} />}
      {view === 'day' && <Strip />}
      <div className="cal-body" ref={body}>
        {grid ? <TimeGrid from={from} n={n} peek={peek} /> : view === 'month' ? <Month peek={peek} /> : <Agenda />}
      </div>
    </main>
  )
}

/** La semana en una fila, para saltar de día con un toque. */
function Strip() {
  const day = useStore((x) => x.day), now = useStore((x) => x.today), { firstDay } = useSettings()
  const from = weekStart(day, firstDay), occs = useOccs(from, from + 6)
  return (
    <div className="strip">{Array.from({ length: 7 }, (_, i) => from + i).map((d) => (
      <button key={d} type="button" aria-label={longDay(d)} aria-current={d === day ? 'date' : undefined} className={clsx(d === now && 'today')} onClick={() => set({ day: d })}>
        <small>{fmt(d, { weekday: 'short' })}</small><b>{fmt(d, { day: 'numeric' })}</b><i className={clsx(occs.some((o) => o.day <= d && o.endDay >= d) && 'has')} />
      </button>))}</div>
  )
}

export function MiniMonth() {
  const day = useStore((x) => x.day), now = useStore((x) => x.today), { firstDay } = useSettings()
  const [seen, setSeen] = useState({ day, at: day })
  if (seen.day !== day) setSeen({ day, at: day })
  const { y, m } = ymd(seen.at), from = weekStart(mk(y, m, 1), firstDay)
  return (
    <div className="mini">
      <div className="mini-head"><b>{cap(fmt(seen.at, { month: 'long' }))}</b><IconButton n="left" size={16} label="Mes anterior" onClick={() => setSeen({ day, at: addMonths(seen.at, -1) })} /><IconButton n="right" size={16} label="Mes siguiente" onClick={() => setSeen({ day, at: addMonths(seen.at, 1) })} /></div>
      <div className="mini-grid">
        {Array.from({ length: 7 }, (_, i) => <small key={i} aria-hidden="true">{fmt(from + i, { weekday: 'narrow' })}</small>)}
        {Array.from({ length: 42 }, (_, i) => from + i).map((d) => (
          <button key={d} type="button" aria-label={longDay(d)} aria-current={d === day ? 'date' : undefined} className={clsx(d === now && 'today', ymd(d).m !== m && 'other')} onClick={() => set({ day: d, page: 'cal' })}>{ymd(d).d}</button>))}
      </div>
    </div>
  )
}
