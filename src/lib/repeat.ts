import type { Doc, EventData, Occ, Repeat, SpecialData, TaskData } from '../types.ts'
import { dayClamped, dn, dow, ds, dt, mins, weekStart, ymd } from './dates.ts'

/** Días en que empieza un evento repetido, entre `from` y `to` (incluidos). */
export function starts(s: number, r: Repeat, from: number, to: number): number[] {
  const out: number[] = []
  if (r.until) to = Math.min(to, dn(r.until))
  const lo = Math.max(s, from)
  if (lo > to) return out
  if (r.freq === 'day') {
    for (let d = s + Math.ceil((lo - s) / r.interval) * r.interval; d <= to; d += r.interval) out.push(d)
  } else if (r.freq === 'week') {
    const days = r.days?.length ? r.days : [dow(s)]
    const base = weekStart(s, 1)
    for (let d = lo; d <= to; d++) {
      if (days.includes(dow(d)) && ((weekStart(d, 1) - base) / 7) % r.interval === 0) out.push(d)
    }
  } else {
    const step = r.freq === 'year' ? 12 * r.interval : r.interval
    const a = ymd(s), b = ymd(lo)
    const passed = (b.y - a.y) * 12 + b.m - a.m
    for (let k = Math.max(0, Math.floor(passed / step) * step); ; k += step) {
      const d = dayClamped(a.y, a.m + k, a.d)
      if (d > to) break
      if (d >= lo) out.push(d)
    }
  }
  return out
}

/** Días en que toca una tarea con fecha, entre `from` y `to`. */
export function taskDays(t: TaskData, from: number, to: number): number[] {
  if (!t.date) return []
  const s = dn(t.date)
  if (!t.repeat) return s >= from && s <= to ? [s] : []
  return starts(s, t.repeat, from, to).filter((d) => !t.skip?.includes(ds(d)))
}
export const isDone = (t: TaskData, day: number) => (t.repeat ? !!t.doneOn?.includes(ds(day)) : t.done)
export const taskKey = (id: string, t: TaskData, day: number) => (t.repeat ? `${id}|${day}` : id)

export function expand(
  events: Iterable<Doc<'event'>>, tasks: Iterable<Doc<'task'>>, specials: Iterable<Doc<'special'>>,
  from: number, to: number,
): Occ[] {
  const out: Occ[] = []
  for (const doc of events) {
    const e: EventData = doc.data
    const s = dn(e.start), span = dn(e.end) - s
    const days = e.repeat ? starts(s, e.repeat, from - span, to) : s <= to && s + span >= from ? [s] : []
    for (const d of days) {
      if (e.skip?.length && e.skip.includes(ds(d))) continue
      out.push({
        key: `${doc.id}|${d}`, id: doc.id, type: 'event', day: d, min: mins(e.start), endDay: d + span, endMin: mins(e.end),
        allDay: e.allDay, title: e.title || 'Sin título', emoji: e.emoji, category: e.category, shared: doc.shared,
        repeats: !!e.repeat, location: e.location,
      })
    }
  }
  for (const doc of tasks) {
    const t: TaskData = doc.data
    if (!t.date) continue
    const min = t.start ?? 0, end = Math.min(min + t.minutes, 1440)
    for (const d of taskDays(t, from, to)) out.push({
      key: taskKey(doc.id, t, d), id: doc.id, type: 'task', day: d, min, endDay: d, endMin: end, allDay: t.start === undefined,
      title: t.title, emoji: t.emoji, category: t.category, shared: doc.shared, repeats: !!t.repeat, done: isDone(t, d),
    })
  }
  for (const doc of specials) {
    const sp: SpecialData = doc.data
    const s = dn(sp.date)
    for (const d of sp.yearly ? starts(s, { freq: 'year', interval: 1 }, from, to) : s >= from && s <= to ? [s] : []) {
      out.push({
        key: `${doc.id}|${d}`, id: doc.id, type: 'special', day: d, min: 0, endDay: d, endMin: 0, allDay: true,
        title: sp.title, emoji: sp.emoji, shared: doc.shared, repeats: sp.yearly,
      })
    }
  }
  return out.sort((a, b) => a.day - b.day || +b.allDay - +a.allDay || a.min - b.min || b.endDay - a.endDay || (a.key < b.key ? -1 : 1))
}

/** Próxima vez que se celebra una fecha especial (hoy incluido). */
export function nextSpecial(s: SpecialData, now: number): number {
  const d = dn(s.date)
  if (!s.yearly || d >= now) return d
  return starts(d, { freq: 'year', interval: 1 }, now, now + 400)[0] ?? d
}

const isLong = (o: Occ) => o.allDay || (o.endDay - o.day) * 1440 + o.endMin - o.min >= 1440
export interface Block { occ: Occ; day: number; top: number; bottom: number; lane: number; lanes: number; head: boolean; tail: boolean }

/** Reparte los eventos con hora en columnas para que no se tapen. */
export function blocks(occs: Occ[], from: number, n: number): Block[] {
  const days: Block[][] = Array.from({ length: n }, () => [])
  for (const o of occs) {
    if (isLong(o)) continue
    for (let d = Math.max(o.day, from); d <= Math.min(o.endDay, from + n - 1); d++) {
      const top = d === o.day ? o.min : 0
      const bottom = d === o.endDay ? o.endMin : 1440
      if (bottom <= top && d !== o.day) continue
      days[d - from].push({
        occ: o, day: d, top, bottom: Math.max(bottom, top + 20), lane: 0, lanes: 1, head: d === o.day, tail: d === o.endDay,
      })
    }
  }
  for (const list of days) {
    list.sort((a, b) => a.top - b.top || b.bottom - a.bottom)
    let group: Block[] = [], ends: number[] = [], groupEnd = -1
    const close = () => { for (const b of group) b.lanes = ends.length }
    for (const b of list) {
      if (b.top >= groupEnd) { close(); group = []; ends = []; groupEnd = -1 }
      let lane = ends.findIndex((e) => e <= b.top)
      if (lane < 0) lane = ends.length
      ends[lane] = b.bottom
      b.lane = lane
      group.push(b)
      groupEnd = Math.max(groupEnd, b.bottom)
    }
    close()
  }
  return days.flat()
}

export interface Bar { occ: Occ; col: number; span: number; lane: number; head: boolean; tail: boolean }

/** Coloca barras horizontales (todo el día o vista de mes) en filas. */
export function bars(occs: Occ[], from: number, n: number, onlyLong: boolean): Bar[] {
  const out: Bar[] = [], ends: number[] = []
  const list = occs
    .filter((o) => o.day < from + n && lastDay(o) >= from && (!onlyLong || isLong(o)))
    .sort((a, b) => a.day - b.day || lastDay(b) - lastDay(a) || +b.allDay - +a.allDay || a.min - b.min)
  for (const o of list) {
    const a = Math.max(o.day, from), b = Math.min(lastDay(o), from + n - 1)
    let lane = ends.findIndex((e) => e < a)
    if (lane < 0) lane = ends.length
    ends[lane] = b
    out.push({ occ: o, col: a - from, span: b - a + 1, lane, head: a === o.day, tail: b === lastDay(o) })
  }
  return out
}
const lastDay = (o: Occ) => (!o.allDay && o.endMin === 0 && o.endDay > o.day ? o.endDay - 1 : o.endDay)

/** Días de la semana en que toca, contando el del inicio si no se eligió otro. */
export const weekdays = (r: Repeat, day: number) => (r.days?.length ? r.days : [dow(day)])
/** Si solo toca el día del inicio no hace falta anotarlo: así, al cambiar la fecha, el día la sigue. */
export function plain(r: Repeat, day: number): Repeat {
  const { days, ...rest } = r
  return days?.length === 1 && days[0] === dow(day) ? rest : r
}
/** Pone o quita un día de la semana. Siempre queda al menos uno. */
export function flipDay(r: Repeat, day: number, k: number): Repeat {
  const has = weekdays(r, day), next = has.includes(k) ? has.filter((x) => x !== k) : [...has, k].sort()
  return next.length ? plain({ ...r, days: next }, day) : r
}
/** La serie empieza en el primer día elegido, y nunca termina antes de empezar. */
export function begin(day: number, r: Repeat): [number, Repeat] {
  if (r.freq === 'week' && r.days?.length) while (!r.days.includes(dow(day))) day++
  return [day, r.until && r.until < ds(day) ? { ...r, until: ds(day) } : r]
}

interface Series { skip?: string[]; doneOn?: string[]; repeat?: Repeat }
/**
 * Lleva la repetición del día `from` al día `to`. Si toca un solo día por semana, se corre la serie entera.
 * Si toca varios, solo cambia ese día; y al elegir desde cuándo empieza (`first` sin arrastrar), los días no cambian.
 */
function slide(orig: Series, first: number, from: number, to: number, next: Repeat | undefined, drag: boolean) {
  const k = to - from, was = orig.repeat, same = next?.freq === 'week' && next.days?.join() === was?.days?.join()
  let day = first + k, repeat = next, move = (d: number) => d + k
  const several = next?.freq === 'week' && (next.days?.length ?? 0) > 1
  if (several && from === first && !drag) move = (d) => d
  else if (several && same && k % 7) {
    const a = dow(from), b = dow(to)
    repeat = { ...next, days: [...new Set(next.days!.map((d) => (d === a ? b : d)))].sort() }
    day = dow(first) === a ? first + Math.min(k, 0) : first
    move = (d) => (dow(d) === a ? d + k : d)
  } else if (same && next.days && k % 7) repeat = { ...next, days: next.days.map((d) => (((d + k) % 7) + 7) % 7) }
  if (repeat) [day, repeat] = begin(day, repeat)
  const dates = (l?: string[]) => l && [...new Set(l.map((d) => ds(move(dn(d)))))]
  return { day, repeat, skip: dates(orig.skip), doneOn: dates(orig.doneOn) }
}

/** Lo mismo que `shiftAll`, para una tarea. */
export function shiftTask(orig: TaskData, occDay: number, next: TaskData, drag = false): TaskData {
  const { day, ...rest } = slide(orig, dn(orig.date!), occDay, dn(next.date!), next.repeat, drag)
  return { ...next, ...rest, date: ds(day), week: ds(weekStart(day, 1)) }
}

/** Mueve todo el evento, repeticiones incluidas, y le pone el horario de `next`. */
export function shiftAll(orig: EventData, occDay: number, next: EventData, drag = false): EventData {
  const { day, repeat, skip } = slide(orig, dn(orig.start), occDay, dn(next.start), next.repeat, drag)
  return { ...next, start: dt(day, mins(next.start)), end: dt(day + dn(next.end) - dn(next.start), mins(next.end)), skip, repeat }
}
