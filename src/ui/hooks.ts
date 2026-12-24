import { useMemo, useSyncExternalStore } from 'react'
import { expand } from '../lib/repeat.ts'
import { nowMin } from '../lib/dates.ts'
import { useStore } from '../store.ts'
import type { CategoryData, Color, Doc, Occ } from '../types.ts'

export function useMedia(q: string) {
  const m = useMemo(() => matchMedia(q), [q])
  return useSyncExternalStore((f) => { m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => m.matches)
}
export const useMobile = () => useMedia('(max-width: 759px)')

const minuteSubs = (f: () => void) => { const t = setInterval(f, 5000); return () => clearInterval(t) }
export const useNow = () => useSyncExternalStore(minuteSubs, nowMin)

export function useCategories(): Doc<'category'>[] {
  const m = useStore((s) => s.docs.category)
  return useMemo(() => [...m.values()].sort((a, b) => a.data.order - b.data.order), [m])
}
export const colorOf = (cats: Map<string, Doc<'category'>>, o: { category?: string; type?: string }): Color =>
  o.type === 'special' ? 'pink' : (o.category && (cats.get(o.category)?.data as CategoryData | undefined)?.color) || 'sky'

/** Todo lo que se ve entre dos días, sin lo que la persona ocultó. */
export function useOccs(from: number, to: number): Occ[] {
  const events = useStore((s) => s.docs.event)
  const tasks = useStore((s) => s.docs.task)
  const specials = useStore((s) => s.docs.special)
  const hidden = useStore((s) => s.hidden)
  return useMemo(() => {
    const h = new Set(hidden)
    return expand(events.values(), tasks.values(), specials.values(), from, to).filter((o) =>
      !(o.type === 'task' && h.has('tasks')) && !(o.type === 'special' && h.has('special')) &&
      !(o.type !== 'special' && h.has(o.shared ? 'shared' : 'mine')) && !(o.category && h.has(o.category)))
  }, [events, tasks, specials, hidden, from, to])
}
