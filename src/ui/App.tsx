import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { toast, Toaster } from 'sonner'
import clsx from 'clsx'
import { inDays } from '../lib/dates.ts'
import { burst, byKeys, enter, hushed, setMotion } from '../lib/motion.ts'
import { nextSpecial } from '../lib/repeat.ts'
import { useLook } from '../look.ts'
import { offer } from '../notify.ts'
import { draftNow, draftTask, set, useStore } from '../store.ts'
import type { Page } from '../types.ts'
import { Icon, IconButton, type IconName } from './bits.tsx'
import Calendar, { MiniMonth, setView, step } from './Calendar.tsx'
import Editor, { AskScope } from './Editor.tsx'
import { useCategories, useMedia, useMobile } from './hooks.ts'
import Tasks from './Tasks.tsx'

/** Pantalla que se descarga aparte. Si ya llegó, se pinta en el mismo cuadro, sin el hueco vacío que deja `lazy`. */
function split(load: () => Promise<{ default: ComponentType }>) {
  let done: ComponentType | undefined
  const fetch = () => load().then((m) => { done = m.default; return m })
  const Later = lazy(fetch)
  const View = () => { const [Now] = useState(() => done ?? Later); return <Now /> }
  return Object.assign(View, { fetch })
}
const Habits = split(() => import('./Habits.tsx')), Us = split(() => import('./Us.tsx')), Settings = split(() => import('./Settings.tsx')), Palette = split(() => import('./Palette.tsx'))
const Auth = lazy(() => import('./Auth.tsx'))

const PAGES: [Page, IconName, string][] = [['cal', 'cal', 'Calendario'], ['tasks', 'list', 'Tareas'], ['habits', 'leaf', 'Hábitos'], ['us', 'heart', 'Nosotros']]

export default function App() {
  const phase = useStore((s) => s.phase)
  useLook()
  return (
    <>
      <div className="backdrop" aria-hidden="true" />
      {phase === 'ready' ? <Shell /> : phase !== 'loading' ? <Suspense><Auth /></Suspense> : null}
      <Toaster position={innerWidth < 760 ? 'top-center' : 'bottom-center'} toastOptions={{ className: 'toast' }} />
    </>
  )
}

function Shell() {
  const page = useStore((s) => s.page), modal = useStore((s) => s.modal)
  const mobile = useMobile(), roomy = useMedia('(min-width: 1240px)')
  const [side, setSide] = useState<boolean | null>(null)
  const [opened, setOpened] = useState<string[]>([])
  if (modal && !opened.includes(modal)) setOpened([...opened, modal])
  const showSide = side ?? roomy
  // Al cerrar, el calendario toma el espacio de una vez y el panel se va por donde entró.
  const [leaving, setLeaving] = useState(false)
  useEffect(() => { if (!leaving) return; const t = setTimeout(() => setLeaving(false), 200); return () => clearTimeout(t) }, [leaving])
  useKeys()
  const shell = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => enter(shell.current!.querySelectorAll(':scope > :is(aside, main, nav)'), { rise: 16, step: 50 }), [])
  // Ya son dos: el momento más esperado de la app.
  const partner = useStore((s) => s.partner), alone = useRef(!partner)
  useEffect(() => {
    if (alone.current && partner) burst(innerWidth / 2, innerHeight / 2, { hearts: true, n: 22, far: 4 })
    alone.current = !partner
  }, [partner])
  // Se ofrece una vez, cuando ya se ve el calendario, y nunca encima de otra pregunta.
  useEffect(() => {
    const t = hushed() && !localStorage.getItem('asked') ? 0 : setTimeout(() => void offer((description, onClick) => toast('¿Activamos los recordatorios?', { description, duration: 20_000, action: { label: 'Activar', onClick } })), 4000)
    return () => clearTimeout(t)
  }, [])
  // Mucha gente apaga las animaciones de Windows sin saber que también apaga estas. Se pregunta una sola vez.
  useEffect(() => {
    if (!hushed() || localStorage.getItem('asked')) return
    localStorage.setItem('asked', '1')
    toast('Tu equipo tiene las animaciones apagadas', { description: 'Glass Calendar se ve más viva con ellas.', duration: 20_000, action: { label: 'Activarlas aquí', onClick: () => setMotion('full') } })
  }, [])
  useEffect(() => { const t = setTimeout(() => { document.documentElement.dataset.live = '' }, 600); return () => clearTimeout(t) }, [])
  // Lo que se abre después ya está descargado cuando haga falta.
  useEffect(() => { const t = setTimeout(() => [Habits, Us, Settings, Palette].forEach((p) => void p.fetch()), 1500); return () => clearTimeout(t) }, [])

  const view = page === 'habits' ? <Suspense><Habits /></Suspense> : page === 'us' ? <Suspense><Us /></Suspense> : null
  return (
    <div ref={shell} className="shell" data-side={!mobile && showSide && page !== 'habits' && page !== 'us' ? '' : undefined}>
      {mobile ? (
        <>
          {page === 'tasks' ? <main className="page"><Tasks /></main> : view ? <main className="scroll">{view}</main> : <Calendar side={false} onSide={() => {}} />}
          <nav className="tabbar" aria-label="Secciones">
            {PAGES.slice(0, 2).map((p) => <Tab key={p[0]} p={p} on={page === p[0]} />)}
            <button type="button" className="fab" aria-label="Agregar" onClick={() => (page === 'tasks' ? draftTask() : draftNow())}><Icon n="plus" size={24} /></button>
            {PAGES.slice(2).map((p) => <Tab key={p[0]} p={p} on={page === p[0]} />)}
          </nav>
        </>
      ) : (
        <>
          <Sidebar page={page === 'tasks' ? 'cal' : page} />
          {view ? <main className="scroll">{view}</main> : <Calendar side={showSide} onSide={() => { setLeaving(showSide && !byKeys()); setSide(!showSide) }} />}
          {!view && (showSide || leaving) && <aside className={clsx('right', !showSide && 'leaving')} inert={!showSide}><Tasks /></aside>}
        </>
      )}
      <Editor /><AskScope />
      <Suspense>{opened.includes('settings') && <Settings />}{opened.includes('palette') && <Palette />}</Suspense>
    </div>
  )
}
const Tab = ({ p: [id, icon, name], on }: { p: (typeof PAGES)[number]; on: boolean }) => (
  <button type="button" aria-current={on ? 'page' : undefined} onClick={() => set(id === 'cal' && on ? { day: useStore.getState().today } : { page: id })}><Icon n={icon} size={23} /><small>{name}</small></button>
)

function Sidebar({ page }: { page: Page }) {
  const cats = useCategories(), hidden = useStore((s) => s.hidden), me = useStore((s) => s.me)!, partner = useStore((s) => s.partner)
  const specials = useStore((s) => s.docs.special), now = useStore((s) => s.today)
  const next = useMemo(() => [...specials.values()].map((s) => ({ s, at: nextSpecial(s.data, now) })).filter((x) => x.at >= now).sort((a, b) => a.at - b.at)[0], [specials, now])
  const filter = (id: string, name: string, color: string) => {
    const on = !hidden.includes(id)
    return <button key={id} type="button" role="checkbox" aria-checked={on} className={`filter c-${color}`} onClick={() => set({ hidden: on ? [...hidden, id] : hidden.filter((x) => x !== id) })}><i><Icon n="check" size={12} /></i>{name}</button>
  }
  return (
    <aside className="left">
      <div className="left-top"><button type="button" className="btn primary new" onClick={draftNow}><Icon n="plus" size={18} />Nuevo</button><IconButton n="search" label="Buscar o crear (Ctrl K)" onClick={() => set({ modal: 'palette' })} /></div>
      <div className="left-mid">
      <nav aria-label="Secciones">{PAGES.filter((p) => p[0] !== 'tasks').map(([id, icon, name]) => <button key={id} type="button" className="navlink" aria-current={page === id ? 'page' : undefined} onClick={() => set({ page: id })}><Icon n={icon} size={19} />{name}</button>)}</nav>
      <MiniMonth />
      {next && <button type="button" className="countdown" onClick={() => set({ page: 'us' })}><span className="em">{next.s.data.emoji}</span><span><b>{next.s.data.title}</b><small>{inDays(next.at - now)}</small></span></button>}
      <h3>Calendarios</h3>
      {filter('mine', me.name, 'sky')}{filter('shared', partner ? `Juntos con ${partner.name}` : 'Juntos', 'pink')}{filter('tasks', 'Tareas', 'graphite')}
      <h3>Categorías</h3>
      {cats.map((c) => filter(c.id, c.data.name, c.data.color))}
      </div>
      <button type="button" className="navlink" onClick={() => set({ modal: 'settings' })}><Icon n="gear" size={19} />Ajustes</button>
    </aside>
  )
}

function useKeys() {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); set({ modal: 'palette' }); return }
      const s = useStore.getState(), t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || s.modal || s.editing || s.ask || t.closest('input, textarea, select, [role=dialog], [role=radiogroup]')) return
      const run = ({
        t: () => set({ day: s.today, page: 'cal' }), n: draftNow, c: draftNow, d: () => setView('day'), s: () => setView('week'), w: () => setView('week'),
        m: () => setView('month'), a: () => setView('agenda'), '/': () => set({ modal: 'palette' }), ',': () => set({ modal: 'settings' }),
        ArrowLeft: () => step(-1), ArrowRight: () => step(1),
      } as Record<string, () => void>)[e.key]
      if (run) { e.preventDefault(); run() }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])
}
