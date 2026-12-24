import clsx from 'clsx'
import { useMemo } from 'react'
import { inDays, longDay, time } from '../lib/dates.ts'
import type { Occ } from '../types.ts'
import { draftNow, openOcc, toggleTask, useSettings, useStore } from '../store.ts'
import { Check, Icon } from './bits.tsx'
import { colorOf, useOccs } from './hooks.ts'

export default function Agenda() {
  const day = useStore((s) => s.day), now = useStore((s) => s.today), cats = useStore((s) => s.docs.category)
  const { h12 } = useSettings()
  const occs = useOccs(day, day + 59)
  const groups = useMemo(() => {
    const m = new Map<number, Occ[]>()
    for (const o of occs) for (let d = Math.max(o.day, day); d <= Math.min(o.endDay, day + 59); d++) m.set(d, [...(m.get(d) ?? []), o])
    return [...m].sort((a, b) => a[0] - b[0])
  }, [occs, day])
  if (!groups.length) return (
    <div className="empty"><span>🌤️</span><h2>Dos meses despejados</h2><p>No hay nada anotado desde este día.</p><button className="btn primary" onClick={draftNow}>Agregar algo</button></div>
  )
  return (
    <div className="agenda" data-slide="">
      {groups.map(([d, list]) => (
        <section key={d}>
          <h3 className={clsx(d === now && 'today')}>{longDay(d)}{Math.abs(d - now) < 15 && <small>{inDays(d - now)}</small>}</h3>
          {list.map((o) => (
            <div key={o.key} className={clsx('row', `c-${colorOf(cats, o)}`, o.done && 'done')}>
              <span className="row-time">{o.allDay ? 'Todo el día' : o.day === d ? time(o.min, h12) : 'Continúa'}</span>
              {o.type === 'task' ? <Check on={!!o.done} onChange={() => toggleTask(o.id, o.day)} label={`Marcar ${o.title}`} /> : <i className="dot" />}
              <button type="button" onClick={(e) => openOcc(o, e.currentTarget.getBoundingClientRect())}>
                {o.emoji && <span className="em">{o.emoji}</span>}<b>{o.title}</b>{o.location && <small>{o.location}</small>}{o.shared && <Icon n="heart" size={13} />}
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
