import clsx from 'clsx'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { cap, dow, ds, fmt, weekStart } from '../lib/dates.ts'
import { bounce, burstAt, byKeys, enter, slide } from '../lib/motion.ts'
import { newId, put, remove, removeWithUndo, useSettings, useStore } from '../store.ts'
import { COLOR_NAMES, COLORS, type Color, type Doc, type HabitData } from '../types.ts'
import { EmojiPick, Icon, IconButton, Sheet } from './bits.tsx'

const FACES = ['😞', '😕', '😐', '🙂', '😄'], MOODS = ['Muy mal', 'Mal', 'Normal', 'Bien', 'Muy bien']
const IDEAS: [string, string, Color][] = [['💧', 'Tomar agua', 'sky'], ['🏃‍♀️', 'Moverme', 'coral'], ['📖', 'Leer', 'lilac'], ['😴', 'Dormir temprano', 'blue'], ['🧘‍♀️', 'Un rato para mí', 'sage']]
const add = (emoji: string, name: string, color: Color) => put('habit', newId(), { emoji, name, color, days: [0, 1, 2, 3, 4, 5, 6], order: Date.now() })

export default function Habits() {
  const now = useStore((s) => s.today), me = useStore((s) => s.me)!, { firstDay } = useSettings()
  const habits = useStore((s) => s.docs.habit), logs = useStore((s) => s.docs.habitlog), moods = useStore((s) => s.docs.mood)
  const [back, setBack] = useState(0)
  const [edit, setEdit] = useState<Doc<'habit'> | 'new' | null>(null)
  const page = useRef<HTMLDivElement>(null), table = useRef<HTMLElement>(null), was = useRef(back)
  useLayoutEffect(() => { if (!byKeys()) enter(page.current!.querySelectorAll('.card')) }, [])
  useLayoutEffect(() => {
    if (was.current !== back && !byKeys()) slide(table.current!, Math.sign(back - was.current))
    was.current = back
  }, [back])
  const from = weekStart(now, firstDay) + back * 7
  const days = Array.from({ length: 7 }, (_, i) => from + i)
  const list = useMemo(() => [...habits.values()].sort((a, b) => a.data.order - b.data.order), [habits])
  const key = (h: string, d: number) => `hl_${h}_${ds(d)}`
  const has = (h: string, d: number) => logs.has(key(h, d))
  const toggle = (h: string, d: number, dot: Element) => {
    if (has(h, d)) return remove('habitlog', key(h, d))
    put('habitlog', key(h, d), { habit: h, date: ds(d) })
    // Con este se completan todos los de hoy.
    if (d === now && list.every((x) => x.id === h || has(x.id, d) || !x.data.days.includes(dow(d)))) burstAt(dot, { delay: 180 })
  }
  const moodId = (d: number) => `mood_${me.id}_${ds(d)}`
  const moodOf = (d: number) => moods.get(moodId(d))?.data

  const streak = (h: Doc<'habit'>) => {
    let k = 0
    for (let d = has(h.id, now) ? now : now - 1; d > now - 1000; d--) {
      if (!h.data.days.includes(dow(d))) { if (has(h.id, d)) k++; continue }
      if (!has(h.id, d)) break
      k++
    }
    return k
  }
  const goal = list.reduce((n, h) => n + days.filter((d) => h.data.days.includes(dow(d))).length, 0)
  const did = list.reduce((n, h) => n + days.filter((d) => h.data.days.includes(dow(d)) && has(h.id, d)).length, 0)
  const felt = days.map((d) => moodOf(d)?.value).filter((v) => v !== undefined)
  const today = moodOf(now)

  return (
    <div className="page" ref={page}>
      <header className="page-head">
        <div><h1>Hábitos</h1><p>Solo tú puedes ver esta página.</p></div>
        <div className="nav">
          <IconButton n="left" label="Semana anterior" onClick={() => setBack(back - 1)} />
          <span>{back === 0 ? 'Esta semana' : `${fmt(from, { day: 'numeric', month: 'short' })} – ${fmt(from + 6, { day: 'numeric', month: 'short' })}`}</span>
          <IconButton n="right" label="Semana siguiente" disabled={back === 0} onClick={() => setBack(back + 1)} />
        </div>
      </header>

      <section className="card mood">
        <h2>¿Cómo te sientes hoy?</h2>
        <div className="faces" role="radiogroup" aria-label="Ánimo de hoy">{FACES.map((f, i) => (
          <button key={f} type="button" role="radio" aria-checked={today?.value === i + 1} aria-label={MOODS[i]}
            onClick={(e) => { bounce(e.currentTarget.firstElementChild); today?.value === i + 1 ? remove('mood', moodId(now)) : put('mood', moodId(now), { ...today, date: ds(now), value: i + 1 }) }}><span>{f}</span></button>))}</div>
        <div className="fold" data-open={today ? '' : undefined} inert={!today}><div><input key={today?.date} defaultValue={today?.note ?? ''} placeholder="¿Quieres escribir por qué?" aria-label="Nota de hoy" maxLength={500}
          onBlur={(e) => { const note = e.target.value.trim(); if (today && note !== (today.note ?? '')) put('mood', moodId(now), { date: today.date, value: today.value, ...(note && { note }) }) }} /></div></div>
      </section>

      <section className="card habits" ref={table}>
        <div className="hrow hhead"><span /><div className="hdays" data-slide="">{days.map((d) => <span key={d} className={clsx(d === now && 'today')}><small>{fmt(d, { weekday: 'narrow' })}</small>{fmt(d, { day: 'numeric' })}</span>)}</div></div>
        {list.map((h) => {
          const n = streak(h)
          return (
            <div key={h.id} className={clsx('hrow', `c-${h.data.color}`)}>
              <button type="button" className="hname" onClick={() => setEdit(h)}><span className="em">{h.data.emoji}</span><span><b>{h.data.name}</b>{n > 1 && <small key={n} className="streak">🔥 {n} días</small>}</span></button>
              <div className="hdays" data-slide="">{days.map((d) => <button key={d} type="button" role="checkbox" aria-checked={has(h.id, d)} disabled={d > now} aria-label={`${h.data.name}, ${fmt(d, { weekday: 'long', day: 'numeric' })}`}
                className={clsx('hdot', !h.data.days.includes(dow(d)) && 'free')} onClick={(e) => toggle(h.id, d, e.currentTarget)}><i><Icon n="check" size={16} /></i></button>)}</div>
            </div>
          )
        })}
        {list.length === 0 && <div className="ideas"><p>Empieza con algo pequeño:</p>{IDEAS.map(([e, n, c]) => <button key={n} type="button" className={`chip c-${c}`} onClick={() => add(e, n, c)}>{e} {n}</button>)}</div>}
        <button type="button" className="link" onClick={() => setEdit('new')}>Agregar un hábito</button>
      </section>

      <section className="card recap">
        <h2>Resumen de la semana</h2>
        <div className="recap-row">
          <div><strong><span key={did} className="tick">{did}</span><small> de {goal}</small></strong><span>hábitos cumplidos</span></div>
          <div className="moodbars" role="img" aria-label={felt.length ? `Ánimo promedio: ${MOODS[Math.round(felt.reduce((a, b) => a + b, 0) / felt.length) - 1]}` : 'Sin ánimo anotado'}>
            {days.map((d) => { const m = moodOf(d); return <span key={d} title={m?.note}><i key={m?.value} style={{ height: m ? `${m.value * 20}%` : 0 }} />{m ? <em key={m.value} className="tick">{FACES[m.value - 1]}</em> : <small>{fmt(d, { weekday: 'narrow' })}</small>}</span> })}
          </div>
        </div>
      </section>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title="Hábito" className="editor">
        {edit && <HabitForm key={edit === 'new' ? 'new' : edit.id} h={edit === 'new' ? undefined : edit} close={() => setEdit(null)} />}
      </Sheet>
    </div>
  )
}

export function ColorPick({ value, onChange }: { value: Color; onChange(c: Color): void }) {
  return <div className="colors" role="radiogroup" aria-label="Color">{COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]} className={`c-${c}`} onClick={() => onChange(c)} />)}</div>
}

function HabitForm({ h, close }: { h?: Doc<'habit'>; close(): void }) {
  const [d, up] = useState<HabitData>(h?.data ?? { name: '', emoji: '🌱', color: 'sage', days: [0, 1, 2, 3, 4, 5, 6], order: Date.now() })
  const now = useStore((s) => s.today), { firstDay } = useSettings()
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (d.name.trim()) { put('habit', h?.id ?? newId(), { ...d, name: d.name.trim() }); close() } }}>
      <div className="title-row"><EmojiPick value={d.emoji} optional={false} onChange={(emoji) => up({ ...d, emoji: emoji ?? d.emoji })} />
        <input className="title" required value={d.name} onChange={(e) => up({ ...d, name: e.target.value })} placeholder="Nombre del hábito" aria-label="Nombre" maxLength={100} /></div>
      <ColorPick value={d.color} onChange={(color) => up({ ...d, color })} />
      <div className="custom"><span>¿Qué días?</span><div className="wd">{Array.from({ length: 7 }, (_, i) => weekStart(now, firstDay) + i).map((n) => { const k = dow(n), on = d.days.includes(k)
        return <button key={k} type="button" aria-pressed={on} aria-label={cap(fmt(n, { weekday: 'long' }))} onClick={() => { const days = on ? d.days.filter((x) => x !== k) : [...d.days, k].sort(); if (days.length) up({ ...d, days }) }}>{fmt(n, { weekday: 'narrow' })}</button> })}</div></div>
      <footer>{h && <IconButton n="trash" label="Eliminar" className="danger" onClick={() => { removeWithUndo('habit', h.id, 'Hábito eliminado'); close() }} />}<span className="grow" />
        <button type="button" className="btn" onClick={close}>Cancelar</button><button type="submit" className="btn primary">Guardar</button></footer>
    </form>
  )
}
