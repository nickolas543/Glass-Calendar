import clsx from 'clsx'
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { cap, dn, ds, duration, fmt, time } from '../lib/dates.ts'
import { carry } from '../lib/drag.ts'
import { calm, celebrate, land, makeFlip, RING_CLOSED } from '../lib/motion.ts'
import { quick } from '../lib/parse.ts'
import { isDone, taskDays, taskKey } from '../lib/repeat.ts'
import { addTask, copyWeek, moveOcc, offerWeekly, openOcc, put, singlesOf, toggleTask, useSettings, useStore, weekOf } from '../store.ts'
import type { Doc, Occ, TaskData } from '../types.ts'
import { Check, Icon } from './bits.tsx'
import { colorOf } from './hooks.ts'

/** Una tarea en un día concreto. Las que se repiten aparecen una vez por cada día que tocan. */
interface Row { key: string; id: string; day: number | null; done: boolean; shared: boolean; data: TaskData }

export default function Tasks() {
  const day = useStore((s) => s.day), now = useStore((s) => s.today)
  const tasks = useStore((s) => s.docs.task)
  const [text, setText] = useState('')
  const week = weekOf(day), mon = dn(week), current = week === weekOf(now)
  const { loose, dated, late, last, total, done } = useMemo(() => {
    const row = (t: Doc<'task'>, day: number | null): Row => ({ key: day === null ? t.id : taskKey(t.id, t.data, day), id: t.id, day, done: day === null ? t.data.done : isDone(t.data, day), shared: t.shared, data: t.data })
    const all: Row[] = [], names = new Set<string>()
    for (const t of tasks.values()) {
      if (t.data.repeat) for (const d of taskDays(t.data, mon, mon + 6)) all.push(row(t, d))
      else if (t.data.week === week) { all.push(row(t, t.data.date ? dn(t.data.date) : null)); names.add(t.data.title) }
    }
    const by = (a: Row, b: Row) => +a.done - +b.done || (a.data.start ?? -1) - (b.data.start ?? -1) || a.data.order - b.data.order
    return {
      loose: all.filter((t) => t.day === null).sort(by),
      dated: Array.from({ length: 7 }, (_, i) => mon + i).map((d) => [d, all.filter((t) => t.day === d).sort(by)] as const).filter((x) => x[1].length),
      late: [...tasks.values()].filter((t) => !t.data.repeat && !t.data.done && t.data.week < week && !names.has(t.data.title)),
      last: names.size ? 0 : singlesOf(ds(mon - 7)).length,
      total: all.length, done: all.filter((t) => t.done).length,
    }
  }, [tasks, week, mon])

  const box = useRef<HTMLDivElement>(null), ring = useRef<SVGSVGElement>(null)
  const [flip] = useState(makeFlip)
  useLayoutEffect(() => flip(box.current!, week), [tasks, week, flip])
  const was = useRef({ week, done, total }), stop = useRef<(() => void) | null>(null)
  // El mensaje espera a que el anillo se cierre: primero la causa, luego el efecto.
  const [closing, setClosing] = useState(false)
  useLayoutEffect(() => {
    const p = was.current
    was.current = { week, done, total }
    stop.current?.()
    stop.current = null
    if (calm() || p.week !== week || p.total !== total || total < 3 || done < total || p.done === total) return
    stop.current = celebrate(ring.current!)
    setClosing(true)
    const t = setTimeout(() => setClosing(false), RING_CLOSED)
    return () => { clearTimeout(t); setClosing(false) }
  }, [week, done, total])

  function add(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    const q = quick(text)
    // Con fecha escrita ("regar plantas el jueves 6pm") queda ya acomodada; sin fecha, espera en la lista.
    if (q.matched && q.title) {
      const id = addTask(q.title, weekOf(q.day), { date: ds(q.day), minutes: q.dur, ...(q.min !== null && { start: q.min }), ...(q.repeat && { repeat: q.repeat }) })
      if (!q.exact) offerWeekly('task', id)
    } else addTask(text.trim(), week)
    setText('')
  }
  const bring = () => late.forEach((t) => { const { date: _d, start: _s, ...rest } = t.data; put('task', t.id, { ...rest, week }) })

  return (
    <section className="tasks" aria-label="Tareas de la semana">
      <header>
        <div>
          <h2>{current ? 'Esta semana' : `Semana del ${fmt(mon, { day: 'numeric', month: 'short' })}`}</h2>
          <p>{total === 0 ? '¿Qué quieres lograr?' : done === total && !closing ? <span className="cheer">¡Todo listo! 🎉</span> : `${done} de ${total} listas`}</p>
        </div>
        <svg ref={ring} className="ring" viewBox="0 0 36 36" role="img" aria-label={`${done} de ${total} tareas listas`}>
          <circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" pathLength={100} strokeDasharray={`${total ? (done / total) * 100 : 0} 100`} />
        </svg>
      </header>
      <form onSubmit={add} className="add">
        <Icon n="plus" size={18} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Agregar una tarea…" aria-label="Agregar una tarea" enterKeyHint="done" maxLength={300} />
      </form>
      <div className="task-list" ref={box}>
        {late.length > 0 && current && <button type="button" className="bring" onClick={bring}>Traer {late.length === 1 ? 'la pendiente' : `las ${late.length} pendientes`} de antes</button>}
        {last > 0 && <button type="button" className="bring" onClick={() => copyWeek(week)}>Copiar {last === 1 ? 'la tarea' : `las ${last} tareas`} de la semana anterior</button>}
        {loose.length > 0 && <Group id="loose" title="Por acomodar" hint="Arrástralas a un día" list={loose} />}
        {dated.map(([d, list]) => <Group key={d} id={String(d)} title={cap(fmt(d, { weekday: 'long', day: 'numeric' }))} on={d === now} list={list} />)}
        {total === 0 && <div className="empty small"><span>🌱</span><p>Escribe lo que tienes en mente y luego acomódalo en tu semana, con calma.</p></div>}
      </div>
    </section>
  )
}

function Group({ id, title, hint, on, list }: { id: string; title: string; hint?: string; on?: boolean; list: Row[] }) {
  return <div className="group"><h3 data-flip={`g${id}`} className={clsx(on && 'today')}>{title}{hint && <small className="only-wide">{hint}</small>}</h3><ul>{list.map((t) => <Item key={t.key} t={t} group={id} />)}</ul></div>
}

function Item({ t, group }: { t: Row; group: string }) {
  const cats = useStore((s) => s.docs.category), { h12 } = useSettings()
  const { data } = t, color = colorOf(cats, data)
  const occ = { type: 'task', id: t.id, key: t.key, day: t.day ?? -1, repeats: !!data.repeat } as Occ
  return (
    <li className={clsx('task', `c-${color}`, t.done && 'done')} data-flip={`${group}:${t.key}`} onPointerDown={(e) => carry(e, {
      label: `${data.emoji ? data.emoji + ' ' : ''}${data.title}`, color, minutes: data.minutes, mouseOnly: true,
      drop: async (at, from) => { if (await moveOcc(occ, at.day, at.min)) land(from, t.id, data.title) },
    })}>
      <Check on={t.done} onChange={() => toggleTask(t.id, t.day ?? undefined)} label={`Marcar ${data.title}`} />
      <button type="button" onClick={(e) => openOcc(occ, e.currentTarget.getBoundingClientRect())}>
        <span>{data.emoji && `${data.emoji} `}{data.title}</span>
        <small>{data.start !== undefined ? time(data.start, h12) : duration(data.minutes)}{data.repeat && <Icon n="repeat" size={11} />}{t.shared && <Icon n="heart" size={11} />}</small>
      </button>
    </li>
  )
}
