import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { toast } from 'sonner'
import { dn, ds, fmt, inDays, localMidnight, longDay, ymd } from '../lib/dates.ts'
import { burstAt, byKeys, enter } from '../lib/motion.ts'
import { nextSpecial } from '../lib/repeat.ts'
import { newId, put, removeWithUndo, useStore } from '../store.ts'
import type { Doc, NoteData, SpecialData } from '../types.ts'
import { EmojiPick, IconButton, Sheet, Toggle } from './bits.tsx'
import { PadList } from './Pad.tsx'
import { Invite } from './Account.tsx'

export default function Us() {
  const now = useStore((s) => s.today), me = useStore((s) => s.me)!, partner = useStore((s) => s.partner)
  const specials = useStore((s) => s.docs.special), notes = useStore((s) => s.docs.note), inbox = useStore((s) => s.inbox)
  const [edit, setEdit] = useState<Doc<'special'> | 'new' | null>(null)
  const [write, setWrite] = useState<Doc<'note'> | 'new' | null>(null)
  const list = useMemo(() => [...specials.values()].map((s) => ({ s, at: nextSpecial(s.data, now) })).sort((a, b) => (a.at < now ? 1 : 0) - (b.at < now ? 1 : 0) || a.at - b.at), [specials, now])
  const mine = useMemo(() => [...notes.values()].filter((n) => n.owner === me.id).sort((a, b) => (a.data.date < b.data.date ? 1 : -1)), [notes, me.id])
  const name = partner?.name ?? 'tu persona'
  const page = useRef<HTMLDivElement>(null)
  // Una notita que todavía no se había leído se abre como una carta.
  const [unread] = useState(() => { const read = JSON.parse(localStorage.getItem('leidas') ?? '[]') as string[]; return inbox.map((n) => n.id).filter((id) => !read.includes(id)) })
  useLayoutEffect(() => {
    if (!byKeys()) enter(page.current!.querySelectorAll('.card:not(.unfold)'))
    localStorage.setItem('leidas', JSON.stringify(inbox.map((n) => n.id)))
    const party = page.current!.querySelector('.special.is-today')
    if (party && localStorage.getItem('fiesta') !== ds(now)) { localStorage.setItem('fiesta', ds(now)); burstAt(party, { hearts: true, n: 18, far: 2.4, delay: 350 }) }
  }, [])

  return (
    <div className="page" ref={page}>
      <header className="page-head"><div><h1>Nosotros</h1><p>{partner ? `${me.name} y ${partner.name}` : 'Un espacio para los dos'}</p></div></header>
      {!partner && <section className="card"><h2>Invita a tu persona</h2><Invite /></section>}

      <section>
        <div className="sec-head"><h2>Fechas especiales</h2><button type="button" className="btn small" onClick={() => setEdit('new')}>Agregar</button></div>
        {list.length === 0 && <div className="card empty small"><span>💫</span><p>Aniversarios, viajes, cumpleaños… Aquí verán cuánto falta.</p></div>}
        <div className="specials">{list.map(({ s, at }) => {
          const years = s.data.yearly ? ymd(at).y - ymd(dn(s.data.date)).y : 0
          return (
            <button key={s.id} type="button" className={clsx('card special', at === now && 'is-today')} onClick={() => setEdit(s)}>
              <span className="em">{s.data.emoji}</span>
              <strong>{at === now ? '¡Hoy!' : Math.abs(at - now)}{at !== now && <small>{at > now ? (at - now === 1 ? 'día' : 'días') : at - now === -1 ? 'día desde' : 'días desde'}</small>}</strong>
              <b>{s.data.title}</b><small>{fmt(at, { day: 'numeric', month: 'long', year: 'numeric' })}{years > 0 && ` · ${years} ${years === 1 ? 'año' : 'años'}`}</small>
            </button>
          )
        })}</div>
      </section>

      <PadList />

      <section>
        <div className="sec-head"><h2>Notitas</h2><button type="button" className="btn small" onClick={() => setWrite('new')}>Escribir</button></div>
        {inbox.length === 0 && mine.length === 0 && <div className="card empty small"><span>💌</span><p>Escríbele algo a {name} y elige qué día lo podrá leer.</p></div>}
        <div className="notes">
          {inbox.map((n) => <article key={n.id} className={clsx('card note', unread.includes(n.id) && 'unfold')}><span className="em">{n.data.emoji}</span><p>{n.data.text}</p><small>De {name} · {longDay(dn(n.data.date))}</small></article>)}
          {mine.map((n) => <button key={n.id} type="button" className="card note mine" onClick={() => setWrite(n)}><span className="em">{n.data.emoji}</span><p>{n.data.text}</p>
            <small>{dn(n.data.date) > now ? `La verá: ${inDays(dn(n.data.date) - now).toLowerCase()}` : `Para ${name} · ${longDay(dn(n.data.date))}`}</small></button>)}
        </div>
      </section>

      <Sheet open={!!edit} onClose={() => setEdit(null)} title="Fecha especial" className="editor">{edit && <SpecialForm s={edit === 'new' ? undefined : edit} close={() => setEdit(null)} />}</Sheet>
      <Sheet open={!!write} onClose={() => setWrite(null)} title="Notita" className="editor">{write && <NoteForm n={write === 'new' ? undefined : write} name={name} close={() => setWrite(null)} />}</Sheet>
    </div>
  )
}

function SpecialForm({ s, close }: { s?: Doc<'special'>; close(): void }) {
  const now = useStore((x) => x.today)
  const [d, up] = useState<SpecialData>(s?.data ?? { title: '', emoji: '💙', date: ds(now), yearly: true })
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (d.title.trim()) { put('special', s?.id ?? newId(), { ...d, title: d.title.trim() }, { shared: true }); close() } }}>
      <div className="title-row"><EmojiPick value={d.emoji} optional={false} onChange={(x) => up({ ...d, emoji: x ?? d.emoji })} /><input className="title" required value={d.title} onChange={(e) => up({ ...d, title: e.target.value })} placeholder="Nuestro aniversario" aria-label="Nombre" maxLength={150} /></div>
      <label className="field"><span className="grow">Fecha</span><input type="date" required value={d.date} onChange={(e) => e.target.value && up({ ...d, date: e.target.value })} /></label>
      <div className="field"><span className="grow">Se celebra cada año</span><Toggle label="Cada año" on={d.yearly} onChange={(yearly) => up({ ...d, yearly })} /></div>
      <footer>{s && <IconButton n="trash" label="Eliminar" className="danger" onClick={() => { removeWithUndo('special', s.id, 'Fecha eliminada'); close() }} />}<span className="grow" /><button type="button" className="btn" onClick={close}>Cancelar</button><button type="submit" className="btn primary">Guardar</button></footer>
    </form>
  )
}

function NoteForm({ n, name, close }: { n?: Doc<'note'>; name: string; close(): void }) {
  const now = useStore((x) => x.today)
  const [d, up] = useState<NoteData>(n?.data ?? { text: '', emoji: '💌', date: ds(now + 1) })
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault()
      if (!d.text.trim()) return
      put('note', n?.id ?? newId(), { ...d, text: d.text.trim() }, { visibleAt: localMidnight(dn(d.date)) })
      toast(dn(d.date) > now ? 'Notita guardada. Es secreta hasta ese día.' : 'Notita enviada')
      close()
    }}>
      <div className="title-row"><EmojiPick value={d.emoji} optional={false} onChange={(x) => up({ ...d, emoji: x ?? d.emoji })} /><h2>Para {name}</h2></div>
      <textarea required rows={5} value={d.text} onChange={(e) => up({ ...d, text: e.target.value })} placeholder="Escribe algo lindo…" aria-label="Mensaje" maxLength={900} />
      <label className="field"><span className="grow">Podrá leerla el</span><input type="date" required min={ds(now)} value={d.date} onChange={(e) => e.target.value && up({ ...d, date: e.target.value })} /></label>
      <footer>{n && <IconButton n="trash" label="Eliminar" className="danger" onClick={() => { removeWithUndo('note', n.id, 'Notita eliminada'); close() }} />}<span className="grow" /><button type="button" className="btn" onClick={close}>Cancelar</button><button type="submit" className="btn primary">Guardar</button></footer>
    </form>
  )
}
