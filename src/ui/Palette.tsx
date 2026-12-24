import clsx from 'clsx'
import { useMemo, useState } from 'react'
import { dn, ds, dt, everyWeek, shortDay, time } from '../lib/dates.ts'
import { quick } from '../lib/parse.ts'
import { nextSpecial, starts, taskDays } from '../lib/repeat.ts'
import { addTask, draftNow, newId, offerWeekly, put, set, useSettings, useStore, weekOf } from '../store.ts'
import { Icon, Sheet, type IconName } from './bits.tsx'
import { colorOf } from './hooks.ts'

interface Row { key: string; icon?: IconName; emoji?: string; color?: string; text: string; hint?: string; run(): void }
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function Palette() {
  const open = useStore((s) => s.modal === 'palette')
  return <Sheet open={open} onClose={() => set({ modal: null })} title="Buscar o crear" still className="palette">{open && <Search />}</Sheet>
}

function Search() {
  const { docs, today: now } = useStore.getState(), { h12 } = useSettings()
  const [q, setQ] = useState(''), [i, setI] = useState(0)
  const go = (day: number) => set({ page: 'cal', day, view: useStore.getState().view === 'month' ? 'month' : useStore.getState().view })

  const rows = useMemo<Row[]>(() => {
    const text = q.trim()
    if (!text) return [
      { key: 'n', icon: 'plus', text: 'Nuevo evento', hint: 'N', run: draftNow },
      { key: 't', icon: 'cal', text: 'Ir a hoy', hint: 'T', run: () => go(now) },
      { key: 'h', icon: 'leaf', text: 'Hábitos', run: () => set({ page: 'habits' }) },
      { key: 'u', icon: 'heart', text: 'Nosotros', run: () => set({ page: 'us' }) },
      { key: 's', icon: 'gear', text: 'Ajustes', hint: ',', run: () => set({ modal: 'settings' }) },
    ]
    const p = quick(text, now), title = p.title || text
    const when = shortDay(p.day) + (p.min === null ? '' : `, ${time(p.min, h12)}`) + (!p.repeat ? '' : p.repeat.until ? `, hasta el ${shortDay(dn(p.repeat.until))}` : p.repeat.days?.length === 1 ? `, ${everyWeek(p.day).toLowerCase()}` : ', se repite')
    const make: Row[] = [
      { key: '+e', icon: 'plus', text: title, hint: `Evento · ${when}`, run() {
        const m = p.min ?? 540, id = newId()
        put('event', id, { title, allDay: p.min === null, start: dt(p.day, m), end: dt(p.day, m + p.dur), ...(p.repeat && { repeat: p.repeat }) })
        go(p.day)
        if (p.matched && !p.exact) offerWeekly('event', id)
      } },
      { key: '+t', icon: 'check', text: title, hint: `Tarea · ${p.matched ? when : 'esta semana'}`, run() {
        const id = addTask(title, weekOf(p.day), p.matched ? { date: ds(p.day), minutes: p.dur, ...(p.min !== null && { start: p.min }), ...(p.repeat && { repeat: p.repeat }) } : {})
        if (p.matched && !p.exact) offerWeekly('task', id)
      } },
    ]
    const n = norm(text), hits: (Row & { at: number })[] = []
    for (const e of docs.event.values()) if (norm(`${e.data.title} ${e.data.location ?? ''} ${e.data.notes ?? ''}`).includes(n)) {
      const s = dn(e.data.start), at = e.data.repeat ? starts(s, e.data.repeat, now, now + 400)[0] ?? s : s
      hits.push({ key: e.id, at, emoji: e.data.emoji, color: colorOf(docs.category, e.data), text: e.data.title || 'Sin título', hint: shortDay(at), run: () => go(at) })
    }
    for (const t of docs.task.values()) if (norm(t.data.title).includes(n)) {
      const at = t.data.repeat ? taskDays(t.data, now, now + 400)[0] ?? dn(t.data.date!) : dn(t.data.date ?? t.data.week)
      hits.push({ key: t.id, at, icon: 'check', color: colorOf(docs.category, t.data), text: t.data.title, hint: t.data.date ? shortDay(at) : 'Sin día', run: () => go(at) })
    }
    for (const s of docs.special.values()) if (norm(s.data.title).includes(n)) { const at = nextSpecial(s.data, now); hits.push({ key: s.id, at, emoji: s.data.emoji, text: s.data.title, hint: shortDay(at), run: () => set({ page: 'us' }) }) }
    for (const p of docs.pad.values()) if (norm(`${p.data.title} ${p.data.text}`).includes(n)) hits.push({ key: p.id, at: Math.floor(p.data.edited / 864e5), icon: 'book', text: p.data.title || p.data.text.slice(0, 60), hint: 'Libreta', run: () => set({ page: 'us', pad: p.id }) })
    // Primero lo próximo; después lo pasado, de lo más reciente a lo más antiguo.
    hits.sort((a, b) => +(a.at < now) - +(b.at < now) || Math.abs(a.at - now) - Math.abs(b.at - now))
    return [...(p.matched ? make : []), ...hits.slice(0, 20), ...(p.matched ? [] : make)]
  }, [q, docs, now, h12])

  const run = (r?: Row) => { if (!r) return; set({ modal: null }); r.run() }
  return (
    <>
      <div className="pal-in"><Icon n="search" />
        <input autoFocus value={q} placeholder="Busca, o escribe “cena mañana 8pm”" aria-label="Buscar o crear" role="combobox" aria-expanded="true" aria-controls="pal" aria-activedescendant={`pal-${i}`}
          onChange={(e) => { setQ(e.target.value); setI(0) }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((i + 1) % rows.length) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI((i - 1 + rows.length) % rows.length) }
            else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); run(rows[i]) }
          }} /></div>
      <div className="pal-list" id="pal" role="listbox">{rows.map((r, k) => (
        <button key={r.key} id={`pal-${k}`} type="button" role="option" tabIndex={-1} aria-selected={k === i} ref={(el) => { if (k === i) el?.scrollIntoView({ block: 'nearest' }) }}
          className={clsx(r.color && `c-${r.color}`)} onPointerMove={() => setI(k)} onClick={() => run(r)}>
          {r.emoji ? <span className="em">{r.emoji}</span> : r.icon ? <Icon n={r.icon} size={18} /> : <i className="dot" />}<span className="grow">{r.text}</span>{r.hint && <small>{r.hint}</small>}
        </button>))}</div>
    </>
  )
}
