// La libreta la pueden escribir los dos a la vez.

/** El tramo que cambió entre dos textos: desde, hasta (en el original) y lo que hay ahora ahí. */
function change(a: string[], b: string[]): [number, number, string[]] {
  let s = 0, e = 0
  while (s < a.length && s < b.length && a[s] === b[s]) s++
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  return [s, a.length - e, b.slice(s, b.length - e)]
}

/** Junta dos cambios hechos sobre el mismo texto. Si chocan, conserva ambos: aquí nunca se pierde lo escrito. */
export function merge(base: string, theirs: string, mine: string): string {
  if (mine === base || mine === theirs) return theirs
  if (theirs === base) return mine
  const o = [...base], [ts, te, t] = change(o, [...theirs]), [ms, me, m] = change(o, [...mine])
  if (te <= ms && ts !== ms) return [...o.slice(0, ts), ...t, ...o.slice(te, ms), ...m, ...o.slice(me)].join('')
  if (me <= ts && ts !== ms) return [...o.slice(0, ms), ...m, ...o.slice(me, ts), ...t, ...o.slice(te)].join('')
  const s = Math.min(ts, ms), e = Math.max(te, me)
  const a = [...o.slice(s, ts), ...t, ...o.slice(te, e)].join(''), b = [...o.slice(s, ms), ...m, ...o.slice(me, e)].join('')
  const both = a.includes(b) ? a : b.includes(a) ? b : `${a}\n${b}`
  return o.slice(0, s).join('') + both + o.slice(e).join('')
}

/** Dónde queda el cursor cuando el texto cambia por debajo de quien escribe. */
export function caret(at: number, from: string, to: string) {
  let s = 0
  while (s < from.length && s < to.length && from[s] === to[s]) s++
  return at <= s ? at : Math.max(s, at + to.length - from.length)
}
