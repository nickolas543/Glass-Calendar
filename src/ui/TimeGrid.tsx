import clsx from 'clsx'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type PointerEvent } from 'react'
import { cap, dn, dow, ds, fmt, longDay, mins, range, time } from '../lib/dates.ts'
import { carry, drop, isDragging, track, type Spot } from '../lib/drag.ts'
import { goHome, land } from '../lib/motion.ts'
import { bars, blocks, type Block } from '../lib/repeat.ts'
import { draftEvent, moveOcc, openOcc, set, toggleTask, useSettings, useStore } from '../store.ts'
import type { Occ } from '../types.ts'
import { Check, Icon } from './bits.tsx'
import { colorOf, useNow, useOccs } from './hooks.ts'

const SNAP = 15
const snap = (m: number) => Math.round(m / SNAP) * SNAP

const EventBlock = memo(function EventBlock({ b, col, hh, h12, color }: { b: Block; col: number; hh: number; h12: boolean; color: string }) {
  const o = b.occ, height = ((b.bottom - b.top) / 60) * hh
  const small = height < 38
  return (
    <div className={clsx('ev', `c-${color}`, small && 'small', o.done && 'done', !b.head && 'cut-top', !b.tail && 'cut-end')} data-key={o.key} data-land={o.id} data-day={b.day}
      style={{ '--col': col, '--lane': b.lane, '--lanes': b.lanes, top: (b.top / 60) * hh, height: height - 2 } as CSSProperties}>
      {o.type === 'task' && <Check on={!!o.done} onChange={() => toggleTask(o.id, o.day)} label={`Marcar ${o.title}`} />}
      <button type="button" className="ev-open" onClick={(e) => openOcc(o, e.currentTarget.parentElement!.getBoundingClientRect())}>
        <b>{o.emoji && <span className="em">{o.emoji} </span>}{o.title}</b>
        <span className="ev-time">{small ? time(o.min, h12) : range(o.min, o.endMin, h12)}{o.shared && <Icon n="heart" size={11} />}{o.repeats && <Icon n="repeat" size={11} />}</span>
        {o.location && height > 66 && <span className="ev-loc">{o.location}</span>}
      </button>
      {b.tail && <i className="ev-grip" data-grip="" />}
    </div>
  )
})

function NowLine({ col, n, hh }: { col: number; n: number; hh: number }) {
  const m = useNow()
  return <div className="now" style={{ '--col': col, '--n': n, top: (m / 60) * hh } as CSSProperties}><i /></div>
}

/** Con `peek` se dibujan también las páginas de los lados, para verlas llegar mientras se desliza. */
export default function TimeGrid({ from, n, peek }: { from: number; n: number; peek: boolean }) {
  const s = useSettings(), hh = s.hour
  const now = useStore((x) => x.today)
  const cats = useStore((x) => x.docs.category)
  const editing = useStore((x) => x.editing)
  const side = peek ? n : 0
  const occs = useOccs(from - side, from + n - 1 + side)
  const list = useMemo(() => blocks(occs, from - side, n + side * 2), [occs, from, n, side])
  const all = useMemo(() => bars(occs, from, n, true), [occs, from, n])
  const near = useMemo(() => (side ? [-n, n].flatMap((k) => bars(occs, from + k, n, true).map((b) => ({ ...b, col: b.col + k }))) : []), [occs, from, n, side])
  const scroller = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null)
  const top = useRef<HTMLDivElement>(null), ghost = useRef<HTMLDivElement>(null), allGhost = useRef<HTMLDivElement>(null)
  const byKey = useMemo(() => new Map(occs.map((o) => [o.key, o])), [occs])
  const days = Array.from({ length: n + side * 2 }, (_, i) => from - side + i)

  useLayoutEffect(() => {
    const at = now >= from && now < from + n ? Math.max(0, new Date().getHours() - 2) : s.dayStart
    scroller.current!.scrollTop = Math.min(at, s.dayStart + 6) * hh - 8
  }, []) // solo al abrir: al cambiar de semana se conserva la hora que se estaba mirando

  const paint = (day: number, min: number, len: number, label: string, color: string) => {
    const g = ghost.current!
    g.className = `ev ghost c-${color}`
    g.style.cssText = `--col:${day - from};top:${(min / 60) * hh}px;height:${(len / 60) * hh - 2}px`
    g.firstElementChild!.textContent = label
    g.lastElementChild!.textContent = range(min, min + len, s.h12)
  }
  const zone = {
    hit(x: number, y: number): Spot | null {
      const r = body.current!.getBoundingClientRect(), t = top.current!.getBoundingClientRect(), v = scroller.current!.getBoundingClientRect()
      if (x < r.left || x >= r.right || y < t.top || y > v.bottom) return null
      const day = from + Math.min(n - 1, Math.floor(((x - r.left) / r.width) * n))
      return y < t.bottom ? { day, min: null } : { day, min: ((y - r.top) / hh) * 60 }
    },
    show(at: Spot, len: number, label: string, color: string) {
      const g = allGhost.current!
      g.hidden = at.min !== null
      if (at.min === null) { g.style.setProperty('--col', String(at.day - from)); ghost.current!.className = 'ev ghost off' }
      else paint(at.day, clampStart(snap(at.min), len), len, label, color)
    },
    hide() { ghost.current!.className = 'ev ghost off'; allGhost.current!.hidden = true },
    edge(y: number) {
      const v = scroller.current!, r = v.getBoundingClientRect(), t = top.current!.getBoundingClientRect().bottom
      const d = y < t + 36 && y > t ? y - t - 36 : y > r.bottom - 48 ? y - r.bottom + 48 : 0
      if (d) v.scrollTop += Math.max(-12, Math.min(12, d / 3))
    },
  }
  useEffect(() => {
    // La ficha que llega de la lista de tareas cae en cuartos de hora.
    drop.zone = { ...zone, hit: (x, y) => { const a = zone.hit(x, y); return a && a.min !== null ? { ...a, min: clampStart(snap(a.min - 15), 30) } : a } }
    return () => { drop.zone = null }
  })

  function down(e: PointerEvent) {
    const el = e.target as HTMLElement
    const block = el.closest<HTMLElement>('[data-key]')
    if (block) {
      const o = byKey.get(block.dataset.key!)
      if (!o || o.type === 'special') return
      return el.closest('[data-grip]') ? resize(e, o, block) : move(e, o, block)
    }
    let a = 0, b = 0, day = from
    track(e, {
      start(x, y) { const at = zone.hit(x, y)!; day = at.day; a = Math.floor((at.min ?? 0) / SNAP) * SNAP; b = a + SNAP },
      move(_, y) {
        const r = body.current!.getBoundingClientRect()
        b = Math.max(0, Math.min(1440, snap(((y - r.top) / hh) * 60)))
        const [lo, hi] = span(a, b)
        paint(day, lo, hi - lo, 'Nuevo evento', 'sky')
      },
      end() {
        const [lo, hi] = span(a, b)
        const rect = ghost.current!.getBoundingClientRect()
        zone.hide()
        draftEvent(day, lo, hi - lo, rect)
      },
      cancel: zone.hide,
    }, true)
  }

  function move(e: PointerEvent, o: Occ, el: HTMLElement) {
    const len = (o.endDay - o.day) * 1440 + o.endMin - o.min
    const color = colorOf(cats, o), label = `${o.emoji ? o.emoji + ' ' : ''}${o.title}`
    let grab = 0, at: Spot | null = null
    const end = () => { zone.hide(); el.classList.remove('lifted') }
    track(e, {
      // Se respeta el punto exacto de donde se agarró.
      start(x, y) { const h = zone.hit(x, y)!; grab = (h.day - o.day) * 1440 + (h.min ?? o.min) - o.min; el.classList.add('lifted') },
      move(x, y) {
        const h = zone.hit(x, y)
        if (!h) { at = null; zone.hide(); return }
        if (h.min === null) { at = h; return zone.show(h, len, label, color) }
        const abs = snap(h.day * 1440 + h.min - grab)
        at = len >= 1440 ? { day: Math.floor(abs / 1440), min: abs % 1440 }
          : { day: h.day - Math.floor(grab / 1440), min: clampStart(snap(h.min - (((grab % 1440) + 1440) % 1440)), Math.min(len, 60)) }
        zone.show(at, Math.max(len, 20), label, color)
      },
      async end(x, y) {
        if (!at) return end()
        const timed = at.min !== null, from = !timed ? new DOMRect(x - 40, y - 11, 80, 22) : ghost.current!.getBoundingClientRect()
        // Si hay que preguntar a cuáles aplica, el evento espera donde se soltó, no en su lugar viejo.
        if (!o.repeats) end()
        const ok = await moveOcc(o, at.day, at.min === null ? null : clampStart(at.min, 15))
        if (o.repeats) { if (ok || !timed) end(); else goHome(ghost.current!, el, end) }
        if (ok) land(from, o.id, o.title)
      },
      cancel: end,
    })
  }

  function resize(e: PointerEvent, o: Occ, el: HTMLElement) {
    const color = colorOf(cats, o)
    let stop = 0
    const end = () => { zone.hide(); el.classList.remove('lifted') }
    track(e, {
      start() { el.classList.add('lifted') },
      move(_, y) {
        const r = body.current!.getBoundingClientRect()
        const base = (Number(el.dataset.day) - o.day) * 1440
        stop = Math.max(o.min + SNAP, Math.min(base + 1440, base + snap(((y - r.top) / hh) * 60)))
        const t0 = Math.max(0, o.min - base)
        paint(Number(el.dataset.day), t0, stop - base - t0, `${o.emoji ? o.emoji + ' ' : ''}${o.title}`, color)
      },
      async end() {
        if (!o.repeats) end()
        await moveOcc(o, o.day, o.min, stop - o.min)
        if (o.repeats) end()
      },
      cancel: end,
    })
  }

  const draft = editing?.type === 'event' && !editing.id && !editing.data.allDay ? editing.data : null
  const dCol = draft ? dn(draft.start) - from : -1
  const lanes = all.reduce((m, b) => Math.max(m, b.lane + 1), 0)

  return (
    <div className="tg" style={{ '--n': n, '--hh': `${hh}px` } as CSSProperties}>
      <div className="tg-top" ref={top}>
        {n > 1 && <div className="tg-days" data-slide="" style={{ '--n': days.length, width: `${(days.length / n) * 100}%`, marginLeft: `${(-side / n) * 100}%` } as CSSProperties}>{days.map((d) => (
          <button key={d} type="button" className={clsx('tg-day', d === now && 'today')} aria-label={longDay(d)} onClick={() => set({ day: d, view: 'day' })}>
            <span>{fmt(d, { weekday: 'short' })}</span><b>{fmt(d, { day: 'numeric' })}</b>
          </button>))}</div>}
        <div className="tg-all" data-slide="" style={{ '--rows': lanes } as CSSProperties} onClick={(e) => {
          if (e.target !== e.currentTarget || isDragging()) return
          const r = e.currentTarget.getBoundingClientRect()
          draftEvent(from + Math.floor(((e.clientX - r.left) / r.width) * n), null, 60, new DOMRect(e.clientX, r.top, 0, r.height))
        }}>
          {all.map((b) => <AllDay key={b.occ.key} b={b} color={colorOf(cats, b.occ)} />)}
          {near.map((b) => <AllDay key={b.occ.key + b.col} b={b} color={colorOf(cats, b.occ)} />)}
          <div ref={allGhost} className="all-ghost" hidden />
        </div>
      </div>
      <div className="tg-scroll" ref={scroller}><div className="tg-body">
        <div className="tg-hours" aria-hidden="true">{Array.from({ length: 23 }, (_, i) => <span key={i} style={{ top: (i + 1) * hh }}>{time((i + 1) * 60, s.h12)}</span>)}</div>
        <div className="tg-clip"><div className={clsx('tg-cols', peek && 'peek')} data-slide="" ref={body} onPointerDown={down} onContextMenu={(e) => isDragging() && e.preventDefault()}
          onClick={(e) => {
            if (e.target !== e.currentTarget) return
            const at = zone.hit(e.clientX, e.clientY)
            if (!at || at.min === null) return
            const min = Math.min(1380, Math.floor(at.min / 30) * 30), r = body.current!.getBoundingClientRect()
            draftEvent(at.day, min, 60, new DOMRect(r.left + ((at.day - from) * r.width) / n, r.top + (min / 60) * hh, r.width / n, hh))
          }}>
          {days.map((d, i) => (d === now || dow(d) % 6 === 0) && <div key={d} className={clsx('tg-col', d === now ? 'today' : 'weekend')} style={{ '--col': i - side } as CSSProperties} />)}
          {list.map((b) => <EventBlock key={b.occ.key + b.day} b={b} col={b.day - from} hh={hh} h12={s.h12} color={colorOf(cats, b.occ)} />)}
          {draft && dCol >= 0 && dCol < n && <div className="ev draft c-sky" style={{ '--col': dCol, '--lane': 0, '--lanes': 1, top: (mins(draft.start) / 60) * hh, height: ((dn(draft.end) - dn(draft.start)) * 1440 + mins(draft.end) - mins(draft.start)) / 60 * hh - 2 } as CSSProperties}><b>Nuevo evento</b></div>}
          <div ref={ghost} className="ev ghost off"><b /><span className="ev-time" /></div>
          {now >= from - side && now < from + n + side && <NowLine col={now - from} n={n} hh={hh} />}
        </div></div>
      </div>
      </div>
      <span className="sr" aria-live="polite">{cap(fmt(from, { month: 'long', year: 'numeric' }))}, desde el {ds(from)}</span>
    </div>
  )
}
const clampStart = (m: number, len: number) => Math.max(0, Math.min(1440 - Math.min(len, 1440), m))
const span = (a: number, b: number): [number, number] => (b > a ? [a, b] : [Math.min(b, a), a + SNAP])

export function AllDay({ b, color, month }: { b: ReturnType<typeof bars>[number]; color: string; month?: boolean }) {
  const o = b.occ, s = useSettings()
  const label = `${o.emoji ? o.emoji + ' ' : ''}${o.title}`
  const timed = month && !o.allDay && o.day === o.endDay
  return (
    <div className={clsx('bar', `c-${color}`, timed && 'timed', o.done && 'done', !b.head && 'cut-l', !b.tail && 'cut-r')} data-land={o.id}
      style={{ '--col': b.col, '--span': b.span, '--lane': b.lane } as CSSProperties}
      onPointerDown={(e) => {
        if (o.type === 'special') return
        carry(e, { label, color, minutes: o.type === 'task' ? Math.max(15, o.endMin - o.min) || 60 : 60, drop: async (at, from) => { if (await moveOcc(o, at.day, month && !o.allDay ? o.min : at.min)) land(from, o.id, o.title) } })
      }}>
      {o.type === 'task' && <Check on={!!o.done} onChange={() => toggleTask(o.id, o.day)} label={`Marcar ${o.title}`} />}
      <button type="button" onClick={(e) => openOcc(o, e.currentTarget.getBoundingClientRect())}>
        {timed && <i className="dot" />}<span>{label}</span>{timed && <small>{time(o.min, s.h12)}</small>}{o.shared && o.type !== 'special' && <Icon n="heart" size={11} />}
      </button>
    </div>
  )
}
