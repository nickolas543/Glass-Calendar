import type { Repeat } from '../types.ts'
import { dayClamped, dow, ds, today, ymd } from './dates.ts'

export interface Quick { title: string; day: number; min: number | null; dur: number; repeat?: Repeat; matched: boolean; /** Se escribió una fecha concreta, como "14 de febrero". */ exact: boolean }

const WD = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']
const MO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const FROM = 'áéíóúüñ', TO = 'aeiouun'
// Mismo largo que el original, para poder recortar el título por posiciones.
const plain = (s: string) => s.toLowerCase().replace(/[áéíóúüñ]/g, (c) => TO[FROM.indexOf(c)])

/** Entiende frases como "Dentista mañana 4pm", "Cena el viernes de 8 a 10 pm" o "Yoga todos los lunes 7am". */
export function quick(text: string, now = today()): Quick {
  let s = plain(text)
  const raw = [...text.normalize('NFC')].join('')
  const cut: [number, number][] = []
  const take = (re: RegExp) => {
    const m = re.exec(s)
    if (!m) return null
    cut.push([m.index, m.index + m[0].length])
    s = s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index + m[0].length)
    return m
  }
  let day: number | null = null, min: number | null = null, dur = 60, repeat: Repeat | undefined
  const wd = WD.join('|')
  let m: RegExpExecArray | null

  const part = take(/\b(?:por|de|en) la (manana|tarde|noche)\b/)?.[1]
  const pm = (h: number, ap: string | undefined, bare: boolean) => {
    if (ap) return ap[0] === 'p' ? (h % 12) + 12 : h % 12
    if (part) return part === 'manana' ? h : h < 12 ? h + 12 : h
    return bare && h >= 1 && h <= 7 ? h + 12 : h // "a las 4" casi siempre es de la tarde
  }

  if ((m = take(/\b(?:todos los|cada) dias?\b/))) repeat = { freq: 'day', interval: 1 }
  else if ((m = take(new RegExp(`\\b(?:todos los|todas las|cada|los) ((?:${wd})s?(?:(?:,| y|, y) (?:${wd})s?)*)\\b`)))) {
    const days = [...new Set(m[1].match(new RegExp(wd, 'g'))!.map((x) => WD.indexOf(x)))].sort()
    repeat = { freq: 'week', interval: 1, days }
    day = now + Math.min(...days.map((d) => (d - dow(now) + 7) % 7))
  }

  // "hasta el 14 de febrero", "del 5 de enero al 3/3", "del 5 al 20 de enero"
  const date = `(\\d{1,2})(?: de (${MO.join('|')})|\\/(\\d{1,2}))`
  if (repeat && (m = take(new RegExp(`(?:\\b(?:del|desde el|desde) (\\d{1,2})(?: de (${MO.join('|')})|\\/(\\d{1,2}))? )?\\b(?:hasta el|hasta|al) ${date}\\b`)))) {
    const month = (name: string | undefined, n: string | undefined) => (name ? MO.indexOf(name) : n ? Math.min(12, Math.max(1, +n)) - 1 : null)
    const last = month(m[5], m[6])!
    let first = now
    if (m[1]) first = future(month(m[2], m[3]) ?? last, +m[1], now)
    const days = repeat.days
    while (days && !days.includes(dow(first))) first++
    day = first
    repeat.until = ds(future(last, +m[4], first))
  }

  const ap = '\\s*(am|pm|a\\.m\\.|p\\.m\\.)'
  const hm = '(\\d{1,2})(?:[:.](\\d{2}))?'
  if ((m = take(new RegExp(`\\b(?:de|desde las) ${hm}(?:${ap})? (?:a|hasta) (?:las )?${hm}(?:${ap})?(?![\\d/])`)))) {
    const b = pm(+m[4], m[6], true) * 60 + +(m[5] ?? 0)
    let a = (m[3] ? pm(+m[1], m[3], true) : m[6] ? pm(+m[1], m[6], true) : pm(+m[1], undefined, true)) * 60 + +(m[2] ?? 0)
    if (a >= b && !m[3]) a -= 720 // "de 11 a 1 pm"
    if (+m[1] < 24 && +m[4] < 24) { min = Math.max(0, a); dur = b > min ? b - min : b + 1440 - min }
  } else if ((m = take(new RegExp(`\\b(?:a las? )?${hm}${ap}(?![a-z])`)))) {
    if (+m[1] <= 12) min = pm(+m[1], m[3], false) * 60 + +(m[2] ?? 0)
  } else if ((m = take(new RegExp(`\\ba las? ${hm}(?!\\d)`)))) {
    if (+m[1] < 24) min = pm(+m[1], undefined, true) * 60 + +(m[2] ?? 0)
  } else if ((m = take(/\b([01]?\d|2[0-3]):([0-5]\d)\b/))) min = pm(+m[1], undefined, false) * 60 + +m[2]

  if ((m = take(/\b(?:por |durante )?(\d+|una|media) ?(horas?|h|minutos?|min)\b/))) {
    const k = m[1] === 'una' ? 1 : m[1] === 'media' ? 0.5 : +m[1]
    dur = Math.min(1440, Math.max(5, m[2][0] === 'h' ? k * 60 : k))
  }

  let exact = false
  if (take(/\bpasado manana\b/)) day = now + 2
  else if (take(/\bmanana\b/)) day = now + 1
  else if (take(/\bhoy\b/)) day = now
  else if ((m = take(new RegExp(`\\b(?:el )?(\\d{1,2}) de (${MO.join('|')})\\b`)))) { day = future(MO.indexOf(m[2]), +m[1], now); exact = true }
  else if ((m = take(/\b(?:el )?(\d{1,2})\/(\d{1,2})\b/)) && +m[2] <= 12) { day = future(+m[2] - 1, +m[1], now); exact = true }
  else if (day === null && (m = take(new RegExp(`\\b(?:el |este |proximo |el proximo )?(${wd})\\b`)))) {
    day = now + ((WD.indexOf(m[1]) - dow(now) + 6) % 7) + 1
  }

  let title = ''
  for (let i = 0; i < raw.length; i++) if (!cut.some(([a, b]) => i >= a && i < b)) title += raw[i]
  title = title.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,-]+$/g, '')
  return { title: title.charAt(0).toUpperCase() + title.slice(1), day: day ?? now, min, dur, repeat, matched: cut.length > 0, exact }
}

function future(m: number, d: number, now: number) {
  const y = ymd(now).y
  const t = dayClamped(y, m, Math.max(1, d))
  return t >= now ? t : dayClamped(y + 1, m, Math.max(1, d))
}
