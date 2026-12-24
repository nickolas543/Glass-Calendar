import type { Doc, Settings } from '../types.ts'
import { ds, dt, fmt, inDays, shortDay, time } from './dates.ts'
import { expand } from './repeat.ts'

/** Horas de reloj ("2026-12-24T09:00"), sin zona: si la persona viaja, el aviso sale a la hora del lugar. */
export interface Alert { at: string; /** Después de esta hora ya no sirve. */ until: string; title: string; body: string }

const DAYS = 60, MAX = 400
export const leadName = (m: number, allDay = false) => (m < 0 ? 'No avisar' : allDay ? (m < 1440 ? 'El mismo día' : '1 día antes')
  : m === 0 ? 'A la hora' : m < 60 ? `${m} minutos antes` : m < 1440 ? `${m / 60} hora${m > 60 ? 's' : ''} antes` : '1 día antes')
export const LEADS = [-1, 0, 5, 10, 30, 60, 1440]
const at = (m: number, h12: boolean) => `a la${/^0?1\b/.test(time(m, h12)) ? '' : 's'} ${time(m, h12)}`

/** Todo lo que hay que avisar en los próximos 60 días. El equipo lo guarda y avisa aunque la app esté cerrada. */
export function alerts(events: Map<string, Doc<'event'>>, tasks: Iterable<Doc<'task'>>, specials: Iterable<Doc<'special'>>, s: Settings, from: number): Alert[] {
  const out: Alert[] = [], to = from + DAYS, morning = s.remindAt * 60, loose = new Map<number, string[]>()
  const add = (day: number, min: number, until: string, title: string, body: string) => {
    const when = dt(day, min)
    if (when >= ds(from) && when < ds(to)) out.push({ at: when, until, title, body })
  }
  for (const o of expand(events.values(), s.remindTasks ? tasks : [], s.remindSpecials ? specials : [], from, to + 3)) {
    const title = o.emoji ? `${o.emoji} ${o.title}` : o.title
    if (o.type === 'special') {
      add(o.day - 3, morning, dt(o.day - 3, 1439), title, `En 3 días · ${fmt(o.day, { day: 'numeric', month: 'long' })}`)
      add(o.day, morning, dt(o.day, 1439), title, '¡Es hoy!')
    } else if (o.type === 'task') {
      if (o.done) continue
      if (o.allDay) loose.set(o.day, [...(loose.get(o.day) ?? []), o.title])
      else add(o.day, o.min, dt(o.day, o.min + 60), title, `Es hora de tu tarea · ${time(o.min, s.h12)}`)
    } else {
      const lead = events.get(o.id)!.data.remind ?? s.remindEvents, place = o.location ? ` · ${o.location}` : ''
      if (lead < 0) continue
      if (o.allDay) {
        const day = o.day - Math.floor(lead / 1440)
        add(day, morning, dt(day, 1439), title, `${inDays(o.day - day)}, todo el día${place}`)
      } else {
        const day = o.day + Math.floor((o.min - lead) / 1440)
        add(o.day, o.min - lead, dt(o.day, o.min + (lead ? 0 : 10)), title,
          lead ? `${o.day - day > 1 ? shortDay(o.day) : inDays(o.day - day)} ${at(o.min, s.h12)}${place}` : `Empieza ahora · ${time(o.min, s.h12)}${place}`)
      }
    }
  }
  for (const [day, names] of loose) {
    const n = names.length, more = n > 5 ? ` y ${n - 4} más` : ''
    add(day, morning, dt(day, 1439), `Hoy tienes ${n} tarea${n > 1 ? 's' : ''}`, (more ? names.slice(0, 4) : names).join(' · ') + more)
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, MAX)
}
