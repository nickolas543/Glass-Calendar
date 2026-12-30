import clsx from 'clsx'
import { useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { addMonths, cap, daysName, dn, dow, ds, dt, duration, fmt, mins, weekStart } from '../lib/dates.ts'
import { LEADS, leadName } from '../lib/remind.ts'
import { flipDay, weekdays } from '../lib/repeat.ts'
import { deleteOcc, removeWithUndo, saveEvent, saveTask, set, useSettings, useStore, weekOf, type Editing } from '../store.ts'
import type { EventData, Freq, Repeat, TaskData } from '../types.ts'
import { EmojiPick, Icon, IconButton, Segmented, Sheet, Toggle, type CloseReason } from './bits.tsx'
import { useCategories, useMobile } from './hooks.ts'

const close = () => set({ editing: null })

export default function Editor() {
  const editing = useStore((s) => s.editing)
  const last = useRef(editing)
  const flush = useRef<(() => void) | null>(null)
  if (editing) last.current = editing
  const e = editing ?? last.current
  // Tocar fuera guarda lo escrito, para no perderlo. Escape y Cancelar descartan.
  const leave = (r: CloseReason) => { if (r === 'outside') flush.current?.(); close() }
  return (
    <Sheet open={!!editing} onClose={leave} title={e?.id ? 'Editar' : 'Nuevo'} anchor={e?.anchor} className="editor">
      {e && <Form key={(e.id ?? 'new') + (e.occ?.key ?? '') + (e.type === 'event' ? e.data.start : '')} e={e} flush={flush} />}
    </Sheet>
  )
}

function Form({ e, flush }: { e: Editing; flush: React.RefObject<(() => void) | null> }) {
  const [type, setType] = useState(e.type)
  const [title, setTitle] = useState(e.data.title)
  const [emoji, setEmoji] = useState(e.data.emoji)
  const [category, setCategory] = useState(e.data.category)
  const [shared, setShared] = useState(e.shared)
  const [ev, setEv] = useState<EventData>(() => (e.type === 'event' ? e.data : ({} as EventData)))
  const [task, setTask] = useState<TaskData>(() => {
    if (e.type === 'task') return e.data
    const d = dn(e.data.start), len = (dn(e.data.end) - d) * 1440 + mins(e.data.end) - mins(e.data.start)
    return { title: '', done: false, week: weekOf(d), order: Date.now(), minutes: Math.min(1440, Math.max(15, len)), date: ds(d), ...(!e.data.allDay && { start: mins(e.data.start) }) }
  })
  const me = useStore((s) => s.me)!, partner = useStore((s) => s.partner)
  const owner = useStore((s) => (e.id ? s.docs[e.type].get(e.id)?.owner : me.id))
  // Desde la primera vez se puede elegir el rango completo; desde una intermedia, solo cuándo termina.
  const begins = useStore((s) => (!e.id ? undefined : e.type === 'event' ? s.docs.event.get(e.id)?.data.start.slice(0, 10) : s.docs.task.get(e.id)?.data.date))
  const series = !!e.occ?.repeats && begins !== ds(e.occ.day)
  const cats = useCategories(), mobile = useMobile()
  const locked = owner !== me.id
  const common = { title: title.trim(), emoji, category }

  const dirty = title !== e.data.title || emoji !== e.data.emoji || category !== e.data.category || shared !== e.shared ||
    (type === 'event' ? ev !== e.data : e.type === 'event' || task !== e.data)

  async function save() {
    if (type === 'task') {
      return saveTask(e.id, e.occ, { ...task, ...common, title: common.title || 'Sin título' }, shared)
    }
    let data = { ...ev, ...common }
    if (data.end < data.start) data = { ...data, end: data.start }
    if (data.notes !== undefined && !data.notes.trim()) delete data.notes
    if (data.location !== undefined && !data.location.trim()) delete data.location
    return saveEvent(e.id, e.type === 'event' ? e.occ : undefined, data, shared)
  }
  flush.current = () => { if (dirty && (e.id || title.trim())) void save().then((ok) => ok && toast(type === 'task' ? 'Tarea guardada' : 'Evento guardado')) }

  async function submit(f: FormEvent) {
    f.preventDefault()
    if (e.id && !dirty) return close()
    if (await save()) close()
  }
  async function del() {
    if (!e.occ) removeWithUndo(e.type, e.id!, 'Tarea eliminada')
    else if (!(await deleteOcc(e.occ))) return
    close()
  }

  return (
    <form onSubmit={submit} className="form">
      {!e.id && <Segmented<'event' | 'task'> label="Tipo" value={type} onChange={setType} options={[['event', 'Evento'], ['task', 'Tarea']]} />}
      <div className="title-row">
        <EmojiPick value={emoji} onChange={setEmoji} />
        <input className="title" value={title} onChange={(x) => setTitle(x.target.value)} autoFocus={!e.id && !mobile} maxLength={300}
          placeholder={type === 'event' ? 'Nombre del evento' : '¿Qué hay que hacer?'} aria-label="Título" enterKeyHint="done" />
      </div>
      {type === 'event' ? <EventFields d={ev} set={setEv} series={series} /> : <TaskFields d={task} set={setTask} series={series} />}
      <div className="chips" role="radiogroup" aria-label="Categoría">
        {cats.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={category === c.id} className={clsx('chip', `c-${c.data.color}`)}
            onClick={() => setCategory(category === c.id ? undefined : c.id)}><i className="dot" />{c.data.name}</button>
        ))}
      </div>
      <div className="field">
        <Icon n="heart" size={18} />
        <span className="grow">Compartir{partner ? ` con ${partner.name}` : ' en “Juntos”'}{locked && <small>Lo creó {partner?.name}</small>}</span>
        <Toggle label="Compartir" on={shared} onChange={(v) => !locked && setShared(v)} />
      </div>
      <footer>
        {e.id && <IconButton n="trash" label="Eliminar" className="danger" onClick={del} />}
        <span className="grow" />
        <button type="button" className="btn" onClick={close}>Cancelar</button>
        <button type="submit" className="btn primary">{e.id ? 'Guardar' : 'Agregar'}</button>
      </footer>
    </form>
  )
}

function EventFields({ d, set: up, series }: { d: EventData; set(d: EventData): void; series: boolean }) {
  const day = dn(d.start), m = mins(d.start), end = dn(d.end), endM = mins(d.end)
  const [more, setMore] = useState(!!(d.location || d.notes))
  const near = (m: number) => (d.allDay && m > 0 && m < 1440 ? 0 : m), usual = near(useSettings().remindEvents)
  const len = (end - day) * 1440 + endM - m
  const start = (nd: number, nm: number) => up({ ...d, start: dt(nd, nm), end: dt(nd, nm + len) })
  return (
    <>
      <div className="when">
        <label>Empieza<span><input type="date" required value={ds(day)} onChange={(x) => x.target.value && start(dn(x.target.value), m)} />
          {!d.allDay && <input type="time" required value={d.start.slice(11)} onChange={(x) => x.target.value && start(day, mins('0000-00-00T' + x.target.value))} />}</span></label>
        <label>Termina<span><input type="date" required min={ds(day)} value={ds(end)} onChange={(x) => x.target.value && up({ ...d, end: dt(Math.max(day, dn(x.target.value)), endM) })} />
          {!d.allDay && <input type="time" required value={d.end.slice(11)} onChange={(x) => {
            if (!x.target.value) return
            const v = mins('0000-00-00T' + x.target.value)
            // Terminar "antes" de empezar el mismo día significa pasada la medianoche.
            up({ ...d, end: dt(end === day && v < m ? end + 1 : end, v) })
          }} />}</span></label>
      </div>
      <div className="field"><span className="grow">Todo el día</span><Toggle label="Todo el día" on={d.allDay} onChange={(allDay) => up({ ...d, allDay })} /></div>
      <RepeatField r={d.repeat} set={(repeat) => up({ ...d, repeat })} day={day} onDay={series ? undefined : (n) => start(n, m)} />
      <label className="field"><Icon n="bell" size={18} /><span className="grow">Avisar</span>
        <select value={near(d.remind ?? usual)} onChange={(x) => { const { remind: _, ...rest } = d; up(+x.target.value === usual ? rest : { ...rest, remind: +x.target.value }) }}>
          {(d.allDay ? [-1, 0, 1440] : LEADS).map((n) => <option key={n} value={n}>{leadName(n, d.allDay)}</option>)}</select></label>
      {more ? (
        <>
          <label className="field"><Icon n="pin" size={18} /><input value={d.location ?? ''} onChange={(x) => up({ ...d, location: x.target.value })} placeholder="Lugar" aria-label="Lugar" maxLength={300} /></label>
          <textarea value={d.notes ?? ''} onChange={(x) => up({ ...d, notes: x.target.value })} placeholder="Notas" aria-label="Notas" rows={3} maxLength={5000} />
        </>
      ) : <button type="button" className="link" onClick={() => setMore(true)}>Agregar lugar o notas</button>}
    </>
  )
}

const UNIT: Record<Freq, [string, string]> = { day: ['día', 'días'], week: ['semana', 'semanas'], month: ['mes', 'meses'], year: ['año', 'años'] }
/** Un toque la deja cada semana y ahí mismo se tocan los días, como en una alarma. Lo demás aparece solo si hace falta. */
function RepeatField({ r, set: to, day, onDay }: { r?: Repeat; set(r: Repeat | undefined): void; day: number; /** Falta al editar una repetición suelta: ahí el inicio de la serie no se toca. */ onDay?(day: number): void }) {
  const { firstDay } = useSettings()
  const [custom, setCustom] = useState(!!r && r.interval > 1)
  const first = weekStart(day, firstDay), days = r ? weekdays(r, day) : []
  return (
    <>
      <div className="field"><Icon n="repeat" size={18} /><span className="grow">{!r ? 'Repetir' : r.freq === 'week' && r.interval === 1 ? daysName(days) : 'Se repite'}</span>
        <Toggle label="Repetir" on={!!r} onChange={(on) => { setCustom(false); to(on ? { freq: 'week', interval: 1 } : undefined) }} /></div>
      {r && (
        <div className="custom">
          <label className="field"><span className="grow">Cada cuánto</span>
            <select value={custom ? 'custom' : r.freq} onChange={(x) => {
              const v = x.target.value
              setCustom(v === 'custom')
              to(v === 'custom' ? r : { freq: v as Freq, interval: 1, until: r.until })
            }}>
              <option value="week">Cada semana</option><option value="day">Cada día</option>
              <option value="month">Cada mes, el {fmt(day, { day: 'numeric' })}</option><option value="year">Cada año</option><option value="custom">A mi manera…</option>
            </select></label>
          {custom && <span>Cada <input type="number" min={1} max={99} value={r.interval} aria-label="Cada cuántos" onChange={(x) => to({ ...r, interval: Math.max(1, Math.min(99, Math.round(+x.target.value) || 1)) })} />
            <select value={r.freq} aria-label="Unidad" onChange={(x) => to({ ...r, freq: x.target.value as Freq, days: undefined })}>
              {(Object.keys(UNIT) as Freq[]).map((f) => <option key={f} value={f}>{UNIT[f][r.interval === 1 ? 0 : 1]}</option>)}</select></span>}
          {r.freq === 'week' && <div className="wd" role="group" aria-label="Días en que se repite">{Array.from({ length: 7 }, (_, i) => first + i).map((n) => {
            const k = dow(n)
            return <button key={k} type="button" aria-pressed={days.includes(k)} aria-label={cap(fmt(n, { weekday: 'long' }))} onClick={() => to(flipDay(r, day, k))}>{fmt(n, { weekday: 'narrow' })}</button>
          })}</div>}
          <Segmented label="Hasta cuándo" value={r.until ? 1 : 0} options={[[0, 'Para siempre'], [1, onDay ? 'De un día a otro' : 'Hasta una fecha']]} onChange={(v) => to({ ...r, until: v ? ds(addMonths(day, 3)) : undefined })} />
          {r.until && <div className="when">
            {onDay && <label>Desde<input type="date" required value={ds(day)} onChange={(x) => x.target.value && onDay(dn(x.target.value))} /></label>}
            <label>Hasta<input type="date" required min={ds(day)} value={r.until} onChange={(x) => x.target.value && to({ ...r, until: x.target.value })} /></label>
          </div>}
        </div>
      )}
    </>
  )
}

function TaskFields({ d, set: up, series }: { d: TaskData; set(d: TaskData): void; series: boolean }) {
  const { firstDay } = useSettings()
  const mon = dn(d.week), from = firstDay === 1 ? mon : weekStart(mon + (firstDay === 0 ? -1 : 0), firstDay)
  const at = (n: number | null) => {
    const { date: _d, start: _s, repeat: _r, ...rest } = d
    up(n === null ? rest : { ...d, date: ds(n), week: weekOf(n) })
  }
  // Si se repite cada semana, tocar un día lo suma o lo quita. Si no, la tarea se cambia a ese día.
  const r = d.repeat?.freq === 'week' ? d.repeat : undefined, day = d.date ? dn(d.date) : 0
  const lit = (n: number) => (r ? weekdays(r, day).includes(dow(n)) && (series || (n >= day && (!r.until || ds(n) <= r.until))) : d.date === ds(n))
  const pick = (n: number) => {
    if (!r) return at(n)
    const repeat = lit(n) || !weekdays(r, day).includes(dow(n)) ? flipDay(r, day, dow(n)) : r
    // Encender un día anterior al inicio adelanta el inicio, con los mismos días de antes.
    up(!lit(n) && !series && n < day ? { ...d, date: ds(n), week: weekOf(n), repeat: { ...repeat, days: weekdays(repeat, day) } } : { ...d, repeat })
  }
  const options = [15, 30, 45, 60, 90, 120, 180, 240]
  return (
    <>
      <div className="daypick" role={r ? 'group' : 'radiogroup'} aria-label={r ? 'Días' : 'Día'}>
        <button type="button" role={r ? 'checkbox' : 'radio'} aria-checked={!d.date} onClick={() => at(null)}><small>Sin</small>día</button>
        {Array.from({ length: 7 }, (_, i) => from + i).map((n) => (
          <button key={n} type="button" role={r ? 'checkbox' : 'radio'} aria-checked={lit(n)} aria-label={cap(fmt(n, { weekday: 'long', day: 'numeric' }))} onClick={() => pick(n)}>
            <small>{fmt(n, { weekday: 'narrow' })}</small>{fmt(n, { day: 'numeric' })}</button>
        ))}
      </div>
      <label className="field"><span className="grow">Otra fecha</span><input type="date" value={d.date ?? ''} onChange={(x) => at(x.target.value ? dn(x.target.value) : null)} /></label>
      {d.date && <label className="field"><span className="grow">Hora</span><input type="time" value={d.start === undefined ? '' : dt(0, d.start).slice(11)} onChange={(x) => {
        const { start: _, ...rest } = d
        up(x.target.value ? { ...d, start: mins('0000-00-00T' + x.target.value) } : rest)
      }} /></label>}
      {d.date && <RepeatField r={d.repeat} set={(repeat) => up({ ...d, repeat })} day={dn(d.date)} onDay={series ? undefined : at} />}
      <label className="field"><span className="grow">Tiempo estimado</span>
        <select value={d.minutes} onChange={(x) => up({ ...d, minutes: +x.target.value })}>
          {[...new Set([...options, d.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{duration(m)}</option>)}</select></label>
    </>
  )
}

/** "Solo este / este y los siguientes / todos" */
export function AskScope() {
  const ask = useStore((s) => s.ask)
  const last = useRef(ask)
  if (ask) last.current = ask
  const a = ask ?? last.current
  return (
    <Sheet open={!!ask} onClose={() => a?.resolve(null)} title={`${a?.verb} ${a?.what} que se repite`} className="ask">
      <h2>{a?.verb} {a?.what} que se repite</h2>
      <button type="button" className="btn" onClick={() => a!.resolve('one')}>{a?.what === 'tarea' ? 'Solo esta' : 'Solo este'}</button>
      <button type="button" className="btn" onClick={() => a!.resolve('next')}>{a?.what === 'tarea' ? 'Esta y las siguientes' : 'Este y los siguientes'}</button>
      <button type="button" className="btn" onClick={() => a!.resolve('all')}>{a?.what === 'tarea' ? 'Todas' : 'Todos'}</button>
      <button type="button" className="btn plain" onClick={() => a!.resolve(null)}>Cancelar</button>
    </Sheet>
  )
}
