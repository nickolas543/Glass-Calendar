import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fmt, inDays } from '../lib/dates.ts'
import { caret, merge } from '../lib/merge.ts'
import { newId, put, remove, removeWithUndo, set, useStore } from '../store.ts'
import type { PadData } from '../types.ts'
import { Icon, IconButton, Segmented, Sheet } from './bits.tsx'

const localDay = (ms: number) => Math.floor((ms - new Date(ms).getTimezoneOffset() * 6e4) / 864e5)

export function PadList() {
  const pads = useStore((s) => s.docs.pad), now = useStore((s) => s.today), partner = useStore((s) => s.partner)
  const list = useMemo(() => [...pads.values()].sort((a, b) => b.data.edited - a.data.edited), [pads])
  const when = (ms: number) => { const d = localDay(ms); return now - d < 7 ? inDays(Math.min(0, d - now)) : fmt(d, { day: 'numeric', month: 'short' }) }
  return (
    <section>
      <div className="sec-head"><h2>Libreta</h2><button type="button" className="btn small" onClick={() => set({ pad: newId() })}>Nuevo apunte</button></div>
      {list.length === 0 && <div className="card empty small"><span>📒</span><p>Listas, ideas, planes… Escríbanlos aquí y los dos podrán editarlos.</p></div>}
      <div className="notes">{list.map((p) => (
        <button key={p.id} type="button" className="card note pad" onClick={() => set({ pad: p.id })}>
          <b>{p.data.title || 'Sin título'}</b>{p.data.text.trim() && <p>{p.data.text}</p>}
          <small>{p.shared ? <><Icon n="heart" size={12} />{partner ? `Con ${partner.name}` : 'Juntos'}</> : 'Solo tú'} · {when(p.data.edited)}</small>
        </button>))}</div>
      <PadSheet />
    </section>
  )
}

function PadSheet() {
  const id = useStore((s) => s.pad), last = useRef(id)
  if (id) last.current = id
  return <Sheet open={!!id} onClose={() => set({ pad: null })} title="Apunte" wide className="pad-sheet">{last.current && <PadForm key={last.current} id={last.current} />}</Sheet>
}

function PadForm({ id }: { id: string }) {
  const doc = useStore((s) => s.docs.pad.get(id)), me = useStore((s) => s.me)!, partner = useStore((s) => s.partner)
  const [d, setD] = useState({ title: doc?.data.title ?? '', text: doc?.data.text ?? '' })
  const [shared, setShared] = useState(doc?.shared ?? true)
  const area = useRef<HTMLTextAreaElement>(null), at = useRef<number | null>(null)
  // `seen` es la última versión guardada que ya está incluida en lo que se ve.
  const live = useRef({ ...d, shared, dirty: false, gone: false, timer: 0, seen: doc?.data as PadData | undefined })
  const mine = !doc || doc.owner === me.id

  const save = () => {
    const l = live.current
    clearTimeout(l.timer)
    if (!l.dirty || l.gone) return
    l.dirty = false
    if (!l.seen && !l.title.trim() && !l.text.trim()) return
    l.seen = { title: l.title, text: l.text, edited: Date.now() }
    put('pad', id, l.seen, { shared: l.shared })
  }
  const edit = (p: Partial<{ title: string; text: string; shared: boolean }>, wait = 500) => {
    const l = Object.assign(live.current, p, { dirty: true })
    setD({ title: l.title, text: l.text })
    setShared(l.shared)
    clearTimeout(l.timer)
    l.timer = window.setTimeout(save, wait)
  }

  // Llegó algo de la otra persona: se junta con lo que se está escribiendo, sin mover el cursor de lugar.
  useEffect(() => {
    const l = live.current, data = doc?.data
    if (!data) { if (l.seen && !l.dirty && !l.gone) set({ pad: null }); return }
    if (data === l.seen) return
    const text = merge(l.seen?.text ?? '', data.text, l.text), title = l.seen && l.title !== l.seen.title ? l.title : data.title
    if (area.current && document.activeElement === area.current) at.current = caret(area.current.selectionStart, l.text, text)
    Object.assign(l, { text, title, seen: data, shared: l.dirty ? l.shared : doc.shared })
    setD({ title, text })
    setShared(l.shared)
  }, [doc])
  useLayoutEffect(() => {
    if (at.current === null) return
    area.current?.setSelectionRange(at.current, at.current)
    at.current = null
  }, [d])
  useEffect(() => {
    addEventListener('pagehide', save)
    return () => {
      removeEventListener('pagehide', save)
      save()
      const l = live.current
      if (!l.gone && l.seen && !l.title.trim() && !l.text.trim()) remove('pad', id)
    }
  }, [])

  return (
    <div className="form">
      <div className="pad-top">
        {mine ? <Segmented label="Quién lo ve" value={shared ? 1 : 0} options={[[1, partner ? `Con ${partner.name}` : 'De los dos'], [0, 'Solo yo']]} onChange={(v) => edit({ shared: v === 1 }, 0)} />
          : <span className="pill"><Icon n="heart" size={13} />Lo creó {partner?.name}</span>}
        <span className="grow" />
        {doc && <IconButton n="trash" label="Eliminar" className="danger" onClick={() => { live.current.gone = true; removeWithUndo('pad', id, 'Apunte eliminado'); set({ pad: null }) }} />}
        <button type="button" className="btn primary" onClick={() => set({ pad: null })}>Listo</button>
      </div>
      <input className="title" value={d.title} autoFocus={!doc} onChange={(e) => edit({ title: e.target.value })} placeholder="Título" aria-label="Título" maxLength={300}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); area.current?.focus() } }} />
      <textarea ref={area} value={d.text} onChange={(e) => edit({ text: e.target.value })} placeholder="Escribe aquí. Se guarda solo." aria-label="Apunte" maxLength={12000} />
    </div>
  )
}
