// Los días son números enteros (días desde 1970) y las horas, minutos del día.
// Sumar y comparar enteros es mucho más barato que crear objetos Date, y no hay líos de zona horaria.

const DAY = 864e5
export const dn = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY
export const ds = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
export const mins = (s: string) => +s.slice(11, 13) * 60 + +s.slice(14, 16)
const two = (n: number) => String(n).padStart(2, '0')
export const clock = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}`
/** Une día y minutos; los minutos pueden pasarse de medianoche. */
export const dt = (day: number, min: number) => `${ds(day + Math.floor(min / 1440))}T${clock(((min % 1440) + 1440) % 1440)}`

export const today = () => {
  const d = new Date()
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}
export const nowMin = () => {
  const d = new Date()
  return d.getHours() * 60 + d.getMinutes()
}
/** 0 = domingo … 6 = sábado */
export const dow = (n: number) => (((n + 4) % 7) + 7) % 7
export const weekStart = (n: number, first: number) => n - ((dow(n) - first + 7) % 7)
export const ymd = (n: number) => {
  const d = new Date(n * DAY)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() }
}
export const day = (y: number, m: number, d: number) => Date.UTC(y, m, d) / DAY
export const monthLen = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
/** Igual que `day`, pero el 31 de un mes de 30 cae en el 30. */
export const dayClamped = (y: number, m: number, d: number) => {
  const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12
  return day(yy, mm, Math.min(d, monthLen(yy, mm)))
}
export const addMonths = (n: number, k: number) => {
  const { y, m, d } = ymd(n)
  return dayClamped(y, m + k, d)
}
/** Medianoche local de ese día, en milisegundos reales. */
export const localMidnight = (n: number) => {
  const { y, m, d } = ymd(n)
  return new Date(y, m, d).getTime()
}

const cache = new Map<string, Intl.DateTimeFormat>()
export function fmt(n: number, o: Intl.DateTimeFormatOptions) {
  const k = JSON.stringify(o)
  let f = cache.get(k)
  if (!f) cache.set(k, (f = new Intl.DateTimeFormat('es', { ...o, timeZone: 'UTC' })))
  return f.format(n * DAY).replace(/\./g, '')
}
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const longDay = (n: number) => cap(fmt(n, { weekday: 'long', day: 'numeric', month: 'long' }))
/** "Todos los martes", "Todos los sábados" */
export const everyWeek = (n: number) => { const d = fmt(n, { weekday: 'long' }); return `Todos los ${d}${d.endsWith('s') ? '' : 's'}` }
/** "De lunes a sábado", "Lunes, miércoles y viernes", "Lun, mar, jue y sáb" */
export function daysName(days: number[]) {
  if (days.length === 7) return 'Todos los días'
  // Se recorren de lunes a domingo; el 4 de enero de 1970 fue domingo (día 3).
  const list = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)), name = (d: number, weekday: 'long' | 'short' = 'long') => fmt(3 + d, { weekday })
  if (list.length === 1) return everyWeek(3 + list[0])
  const row = list.every((d, i) => !i || (d || 7) === list[i - 1] + 1)
  if (row && list.length > 2) return `De ${name(list[0])} a ${name(list.at(-1)!)}`
  const names = list.map((d) => name(d, list.length > 3 ? 'short' : 'long'))
  return cap(`${names.slice(0, -1).join(', ')} y ${names.at(-1)}`)
}
export const shortDay = (n: number) => fmt(n, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')

export function time(m: number, h12: boolean) {
  m = ((m % 1440) + 1440) % 1440
  if (!h12) return clock(m)
  const h = Math.floor(m / 60), r = m % 60
  return `${h % 12 || 12}${r ? ':' + two(r) : ''} ${h < 12 ? 'am' : 'pm'}`
}
/** "4 – 5:30 pm": sin repetir am/pm cuando es el mismo. */
export function range(a: number, b: number, h12: boolean) {
  const x = time(a, h12), y = time(b, h12)
  return `${h12 && x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x} – ${y}`
}
export function duration(m: number) {
  const h = Math.floor(m / 60), r = m % 60
  return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`
}
export function inDays(k: number) {
  if (k === 0) return 'Hoy'
  if (k === 1) return 'Mañana'
  if (k === -1) return 'Ayer'
  return k > 0 ? `En ${k} días` : `Hace ${-k} días`
}
