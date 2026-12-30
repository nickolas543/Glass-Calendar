import { toast } from 'sonner'
import { create } from 'zustand'
import * as cloud from './cloud.ts'
import { CloudError } from './cloud.ts'
import { dn, dt, ds, everyWeek, fmt, mins, today, weekStart } from './lib/dates.ts'
import * as idb from './lib/idb.ts'
import { merge as blend } from './lib/merge.ts'
import { arrive, vanish } from './lib/motion.ts'
import { begin, isDone, plain, shiftAll, shiftTask } from './lib/repeat.ts'
import type { Doc, EventData, Kind, Kinds, Occ, PadData, Page, Person, Repeat, Settings, TaskData, View } from './types.ts'

const KINDS: Kind[] = ['event', 'task', 'category', 'habit', 'habitlog', 'mood', 'special', 'note', 'pad', 'settings']
type Docs = { [K in Kind]: Map<string, Doc<K>> }
const emptyDocs = () => Object.fromEntries(KINDS.map((k) => [k, new Map()])) as unknown as Docs

/** `base`: en la libreta, la versión que esta persona tenía delante cuando empezó a escribir. */
interface Op { id: string; kind: Kind; shared: boolean; at: number; deleted?: boolean; data?: unknown; base?: { data: PadData; at: number }; visibleAt?: number }
type Scope = 'one' | 'next' | 'all'

export type Editing =
  | { type: 'event'; id?: string; occ?: Occ; data: EventData; shared: boolean; anchor?: DOMRect }
  | { type: 'task'; id?: string; occ?: Occ; data: TaskData; shared: boolean; anchor?: DOMRect }

interface State {
  /** 'offline': primera vez en este equipo y sin internet para traer los datos. */
  phase: 'loading' | 'auth' | 'offline' | 'ready'
  email: string
  me: Person | null
  partner: Person | null
  docs: Docs
  inbox: Doc<'note'>[]
  rev: number
  epoch: string
  outbox: Op[]
  online: boolean
  today: number
  page: Page
  view: View
  day: number
  hidden: string[]
  editing: Editing | null
  modal: 'settings' | 'palette' | null
  /** Apunte abierto de la libreta. */
  pad: string | null
  ask: { verb: string; what: string; resolve(s: Scope | null): void } | null
}

export const useStore = create<State>()(() => ({
  phase: 'loading', email: '', me: null, partner: null, docs: emptyDocs(), inbox: [], rev: 0, epoch: '', outbox: [], online: true,
  today: today(), page: 'cal', view: innerWidth < 760 ? 'day' : 'week', day: today(), hidden: [], editing: null, modal: null, pad: null, ask: null,
}))
const get = useStore.getState
export const set = useStore.setState

// ---------- Preferencias ----------
export const DEFAULTS: Settings = {
  mode: 'auto', theme: 'cielo', background: 'nubes', photo: 0, font: 'sistema', solid: false,
  firstDay: 1, hour: 56, h12: true, dayStart: 7, weekend: true, view: 'week',
  remindEvents: 10, remindTasks: true, remindSpecials: true, remindAt: 8,
}
let lastRaw: unknown, lastSettings = DEFAULTS
function settingsOf(s: State): Settings {
  const raw = s.me ? s.docs.settings.get(`settings_${s.me.id}`)?.data : undefined
  if (raw !== lastRaw) { lastRaw = raw; lastSettings = { ...DEFAULTS, ...raw } }
  return lastSettings
}
export const useSettings = () => useStore(settingsOf)
export const getSettings = () => settingsOf(get())
export function setSettings(patch: Partial<Settings>) {
  put('settings', `settings_${get().me!.id}`, { ...getSettings(), ...patch })
}

// ---------- Copia local ----------
let timer = 0
const persist = () => {
  timer = 0
  const { email, me, partner, docs, inbox, rev, epoch, outbox, hidden } = get()
  if (me) idb.save('state', { email, me, partner, docs, inbox, rev, epoch, outbox, hidden })
}
const later = () => { timer ||= window.setTimeout(persist, 40) }
addEventListener('pagehide', () => { if (timer) persist() })

// ---------- Cambios: primero en pantalla, después en la nube ----------
export function newId() {
  const b = crypto.getRandomValues(new Uint8Array(12))
  return Array.from(b, (x) => x.toString(36).padStart(2, '0')).join('')
}

const stamps = new Map<string, number>()
/** Siempre posterior a la versión anterior: si otro equipo tiene el reloj adelantado, este cambio igual gana. */
function stamp(id: string, old = 0) {
  const at = Math.max(Date.now(), old + 1, (stamps.get(id) ?? 0) + 1)
  stamps.set(id, at)
  return at
}

function change(o: Omit<Op, 'at'>, doc: Omit<Doc, 'at'> | null) {
  const s = get()
  const map = new Map(s.docs[o.kind] as Map<string, Doc>), old = map.get(o.id)
  const op: Op = { ...o, at: stamp(o.id, old?.at) }
  if (op.kind === 'pad' && !op.deleted) op.base = s.outbox.find((x) => x.id === op.id)?.base ?? (old && { data: old.data as PadData, at: old.at })
  if (doc) map.set(op.id, { ...doc, at: op.at } as Doc)
  else { map.delete(op.id); vanish(op.id) }
  set({ docs: { ...s.docs, [op.kind]: map }, outbox: [...s.outbox.filter((o) => o.id !== op.id), op] })
  if (doc && !old) arrive(op.id)
  later()
  queueMicrotask(sync)
}

export function put<K extends Kind>(kind: K, id: string, data: Kinds[K], o: { shared?: boolean; visibleAt?: number } = {}) {
  const old = (get().docs[kind] as Map<string, Doc<K>>).get(id)
  const shared = o.shared ?? old?.shared ?? false
  const visibleAt = o.visibleAt ?? old?.visibleAt
  change({ id, kind, shared, data, visibleAt }, { id, kind, owner: old?.owner ?? get().me!.id, shared, data, visibleAt })
}
export function remove(kind: Kind, id: string) {
  const old = get().docs[kind].get(id)
  if (old) change({ id, kind, shared: old.shared, deleted: true }, null)
}
/** Borra y ofrece deshacer, en vez de preguntar antes. */
export function removeWithUndo(kind: Kind, id: string, label: string) {
  const old = get().docs[kind].get(id)
  if (!old) return
  remove(kind, id)
  toast(label, { action: { label: 'Deshacer', onClick: () => change({ id, kind, shared: old.shared, data: old.data, visibleAt: old.visibleAt }, old) } })
}

// ---------- Sincronización ----------
interface Pulled {
  space: string; rev: number; epoch: string; reset: boolean; docs: (Doc & { deleted?: boolean })[]; inbox: Doc<'note'>[]
  me: Person; partner: Person | null; missed: { id: string; why: string }[]
}

function merge(p: Pulled, sent: Op[]) {
  const s = get(), byId = new Map(p.docs.map((d) => [d.id, d]))
  // Lo que se cambió mientras se enviaba sigue pendiente, ahora sobre la versión recién guardada.
  let outbox = s.outbox.filter((o) => !sent.includes(o)).map((o) => {
    const was = o.kind === 'pad' && sent.find((x) => x.id === o.id && !x.deleted)
    return was ? { ...o, base: { data: was.data as PadData, at: was.at } } : o
  })
  const lost: Op[] = [], blended: Doc<'pad'>[] = []
  let failed = false
  for (const { id, why } of p.missed) {
    const op = sent.find((o) => o.id === id)
    if (!op) continue
    const now = byId.get(id), mine = outbox.find((o) => o.id === id) ?? op
    if (why === 'stale' && op.kind === 'pad' && now && !now.deleted && !mine.deleted) {
      // La otra persona escribió en el mismo apunte: se juntan los dos textos y se vuelve a enviar.
      const theirs = now.data as PadData, base = op.base?.data, m = mine.data as PadData
      const data = { title: m.title === base?.title ? theirs.title : m.title, text: blend(base?.text ?? '', theirs.text, m.text), edited: m.edited }
      const next: Op = { ...mine, data, base: { data: theirs, at: now.at }, at: stamp(id, now.at) }
      outbox = [...outbox.filter((o) => o.id !== id), next]
      blended.push({ ...(now as Doc<'pad'>), shared: mine.shared, data, at: next.at })
    } else {
      failed ||= why !== 'stale'
      if (!now) lost.push(op)
    }
  }

  const docs = p.reset ? emptyDocs() : { ...s.docs }
  const pending = new Set(outbox.map((o) => o.id))
  const touched = new Set<Kind>(), news: string[] = []
  const own = (k: Kind) => {
    if (!p.reset && !touched.has(k)) (docs as any)[k] = new Map(docs[k] as Map<string, Doc>)
    touched.add(k)
    return docs[k] as Map<string, Doc>
  }
  if (p.reset) for (const id of pending) for (const k of KINDS) {
    const d = s.docs[k].get(id)
    if (d) own(k).set(id, d as Doc)
  }
  for (const d of p.docs) {
    if (pending.has(d.id) || !docs[d.kind]) continue
    const seen = s.docs[d.kind].get(d.id)
    if (d.deleted) { if (seen) vanish(d.id); own(d.kind).delete(d.id) }
    // Si es lo mismo que ya se ve, se deja igual para no volver a dibujarlo.
    else if (p.reset || seen?.at !== d.at || seen.shared !== d.shared) {
      own(d.kind).set(d.id, d)
      // Llegó de la otra persona, o de otro equipo: que se note qué cambió.
      if (!p.reset && !sent.some((o) => o.id === d.id)) news.push(d.id)
    }
  }
  for (const o of lost) if (!pending.has(o.id)) own(o.kind).delete(o.id)
  for (const d of blended) own('pad').set(d.id, d as Doc)
  const same = <T>(a: T, b: T) => (JSON.stringify(a) === JSON.stringify(b) ? a : b)
  set({ docs, outbox, inbox: same(s.inbox, p.inbox), me: same(s.me, p.me), partner: same(s.partner, p.partner), rev: p.rev, epoch: p.epoch, online: true })
  news.slice(0, 12).forEach((id) => arrive(id, true))
  later()
  if (failed) toast.error('Un cambio no se pudo guardar.')
  void cloud.listen(p.space, { news: hear, open: () => void sync() }).catch(() => {})
}

let heard: cloud.News | null = null
function hear(n: cloud.News) {
  heard = n
  if (!running) void sync(true)
}
const fresh = () => { const n = heard, s = get(); heard = null; return !!n && (n.rev > s.rev || n.epoch !== s.epoch) }

// Un carácter roto haría que la nube rechace el envío entero.
const clean = (_: string, v: unknown) => (typeof v === 'string' ? v.toWellFormed().replaceAll('\0', '') : v)
const wire = (ops: Op[]) => JSON.parse(JSON.stringify(ops.map(({ base, ...o }) => ({ ...o, was: base?.at })), clean))

let running: Promise<void> | null = null, again = false, retry = 0, wait = 1000, batch = 400
/** `told`: viene de un aviso, así que solo hace falta si de verdad hay algo nuevo. */
export function sync(told = false): Promise<void> {
  if (running) { again = true; return running }
  if (!get().me || (told && !fresh())) return Promise.resolve()
  return running = rounds().finally(() => { running = null })
}
async function rounds() {
  clearTimeout(retry)
  try {
    do {
      again = false
      const who = await cloud.session()
      if (!who) { await cloud.hush(); set({ phase: 'auth' }); return }
      // En este navegador entró otra cuenta: nunca se mezclan los datos de dos personas.
      if (who.id !== get().me!.id) { set({ phase: 'loading', me: null }); await idb.clear(); location.reload(); return }
      const sent = get().outbox.slice(0, batch), { rev, epoch } = get()
      try {
        merge(await cloud.rpc<Pulled>('sync', { ops: wire(sent), since: rev, known: epoch || null }), sent)
        batch = 400
      } catch (e) {
        // Si la nube no entiende un envío, se busca cuál es el cambio malo en vez de detener todo.
        if (!(e instanceof CloudError) || ![400, 413, 422].includes(e.status) || e.code === 'P0001' || !sent.length) throw e
        if (sent.length > 1) batch = Math.ceil(sent.length / 2)
        else { batch = 400; set({ outbox: get().outbox.filter((o) => o !== sent[0]), rev: 0 }); toast.error('Un cambio no se pudo guardar.') }
        again = true
      }
      if (get().outbox.length || fresh()) again = true
    } while (again)
    wait = 1000
  } catch (e) {
    if (e instanceof CloudError && e.status && navigator.onLine && await cloud.accountGone().catch(() => false)) { await forget(); return }
    set({ online: false })
    retry = window.setTimeout(() => void sync(), wait)
    wait = Math.min(wait * 2, 60_000)
  }
}

// ---------- Entrar y salir ----------
const INVITE_ERRORS: Record<string, string> = {
  invite_invalid: 'Esa invitación no es válida o ya venció. Pide una nueva.', invite_own: 'Ese código es el tuyo. Envíaselo a tu persona.',
  already_paired: 'Tu calendario ya es de dos.', space_full: 'Ya están los dos en el calendario.',
}
export const cloudMessage = (e: unknown) => INVITE_ERRORS[(e as Error).message] ?? ((e as Error).message === 'offline' || !navigator.onLine ? 'Conéctate a internet e inténtalo otra vez.' : 'No se pudo completar. Inténtalo otra vez.')

const blank = () => ({ partner: null, docs: emptyDocs(), inbox: [], rev: 0, epoch: '', outbox: [], hidden: [] })

/** Con la sesión ya iniciada: abre el calendario de esa cuenta. */
export async function enter() {
  const who = await cloud.session()
  if (!who) { set({ phase: 'auth' }); return }
  await cloud.rpc('open_space', { name: who.name })
  // Si en este equipo quedaron datos de esta misma cuenta, siguen; los de otra se descartan.
  const saved = await idb.load<Partial<State>>('state'), mine = saved?.me?.id === who.id
  if (!mine) await idb.clear()
  set({ ...blank(), ...(mine && { ...saved, docs: { ...emptyDocs(), ...saved!.docs } }), email: who.email, me: { id: who.id, name: who.name } })
  await sync()
  // Sin haber bajado todo una vez, un calendario vacío parecería que se perdieron los datos.
  if (!get().epoch) throw new CloudError('offline')
  start()
}
function start() {
  const v = getSettings().view
  set({ phase: 'ready', view: innerWidth < 760 ? (v === 'week' ? 'day' : v) : v === 'three' ? 'week' : v })
}

export async function boot() {
  const saved = await idb.load<Partial<State>>('state')
  if (typeof saved?.me?.id === 'string' && saved.epoch) {
    set({ ...saved, docs: { ...emptyDocs(), ...saved.docs } })
    start()
    void sync()
    return
  }
  if (!cloud.cloudReady) { set({ phase: 'auth' }); return }
  try { await enter() } catch { set({ phase: 'offline' }) }
}

/** Deja el equipo como recién instalado, para que la próxima persona no vea nada de esta cuenta. */
async function forget() {
  await cloud.hush().catch(() => {})
  await cloud.signOut().catch(() => {})
  clearTimeout(timer)
  timer = 0
  set({ phase: 'loading', me: null })
  await idb.clear()
  location.reload()
}

export async function logout() {
  if (get().outbox.length) await sync()
  if (get().outbox.length) { toast.error('Hay cambios sin guardar en tu cuenta. Conéctate antes de salir.'); return }
  try { await cloud.signOut() } catch (e) { toast.error(cloudMessage(e)); return }
  await forget()
}
/** Usar el código que envió la otra persona, desde Nosotros o Ajustes. */
export async function join(code: string) {
  if (get().outbox.length) await sync()
  await cloud.rpc('open_space', { name: get().me!.name, code })
  await sync()
}
export async function unlink() {
  if (get().outbox.length) await sync()
  await cloud.rpc('leave_space')
  await sync()
}
/** Comprueba la contraseña y borra la cuenta para siempre. */
export async function deleteAccount(password: string) {
  await cloud.signIn(get().email, password)
  await cloud.rpc('delete_my_account')
  await forget()
}

let ticks = 0
setInterval(() => {
  const t = today(), next = t !== get().today
  if (next) set({ today: t, ...(get().day === get().today ? { day: t } : {}) })
  // Por si se perdió un aviso, se pregunta una vez por minuto mientras la app está a la vista.
  if (next || (++ticks % 3 === 0 && !document.hidden)) sync()
}, 20_000)
addEventListener('online', () => sync())
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() })

// ---------- Acciones del calendario ----------
const askScope = (verb: string, what: string) => new Promise<Scope | null>((resolve) => {
  set({ ask: { verb, what, resolve: (s) => { set({ ask: null }); resolve(s) } } })
})

/** Cambiar cómo se repite ya dice a cuáles afecta: la fecha límite, a toda la serie; otra frecuencia, de aquí en adelante. */
const scopeOf = (old: Repeat, now: Repeat, day: number): Scope | null => {
  const rule = (r: Repeat) => `${r.freq} ${r.interval} ${plain(r, day).days ?? ''}`
  return rule(old) !== rule(now) ? 'next' : old.until !== now.until ? 'all' : null
}

/** Quitar la repetición la termina ahí: lo anterior queda como estaba y lo que se está viendo pasa a ser uno solo. */
function stopSeries<K extends 'event' | 'task'>(kind: K, old: Doc<K>, day: number, first: number, data: Kinds[K], shared: boolean) {
  if (day > first) put(kind, old.id, { ...old.data, repeat: { ...old.data.repeat!, until: ds(day - 1) } }, { shared: old.shared })
  put(kind, day > first ? newId() : old.id, { ...data, skip: undefined }, { shared })
}

/** Guarda un evento. Si se repite, pregunta a cuáles aplicar el cambio. Devuelve false si se canceló. */
export async function saveEvent(id: string | undefined, occ: Occ | undefined, data: EventData, shared: boolean, drag = false) {
  const old = id ? get().docs.event.get(id) : undefined
  if (!old?.data.repeat || !occ) {
    const day = dn(data.start), [d, repeat] = data.repeat ? begin(day, data.repeat) : [day]
    put('event', id ?? newId(), { ...data, start: dt(d, mins(data.start)), end: dt(dn(data.end) + d - day, mins(data.end)), repeat, skip: old?.data.skip }, { shared })
    return true
  }
  const first = dn(old.data.start)
  if (!data.repeat) { stopSeries('event', old, occ.day, first, data, shared); return true }
  let scope = scopeOf(old.data.repeat, data.repeat, occ.day) ?? await askScope('Cambiar', 'evento')
  if (!scope) return false
  if (scope === 'next' && occ.day <= first) scope = 'all'
  if (scope === 'all') put('event', old.id, shiftAll(old.data, occ.day, data, drag), { shared })
  else if (scope === 'one') {
    const { repeat: _r, skip: _s, ...single } = data
    put('event', old.id, { ...old.data, skip: [...(old.data.skip ?? []), ds(occ.day)] })
    put('event', newId(), single, { shared })
  } else {
    put('event', old.id, { ...old.data, repeat: { ...old.data.repeat, until: ds(occ.day - 1) } })
    const rest = { ...old.data, start: dt(occ.day, 0), skip: old.data.skip?.filter((d) => dn(d) > occ.day) }
    put('event', newId(), shiftAll(rest, occ.day, data, drag), { shared })
  }
  return true
}

/** Deja una tarea coherente: con repetición, lo hecho se anota por día; sin ella, es un sí o no. */
function tidy(t: TaskData): TaskData {
  const { repeat, skip, doneOn, ...rest } = t
  if (!repeat || !t.date) return { ...rest, done: t.done || (!!t.date && !!doneOn?.includes(t.date)) }
  return { ...rest, done: false, repeat, ...(skip?.length && { skip }), doneOn: [...new Set([...(doneOn ?? []), ...(t.done ? [t.date] : [])])] }
}

/** Guarda una tarea. Igual que con los eventos: si se repite, pregunta a cuáles aplicar el cambio. */
export async function saveTask(id: string | undefined, occ: Occ | undefined, data: TaskData, shared: boolean, drag = false) {
  const old = id ? get().docs.task.get(id) : undefined
  if (!old?.data.repeat || !occ) {
    const [d, repeat] = data.repeat && data.date ? begin(dn(data.date), data.repeat) : []
    put('task', id ?? newId(), { ...tidy(data), ...(d !== undefined && { date: ds(d), week: weekOf(d), repeat }) }, { shared })
    return true
  }
  const first = dn(old.data.date!), single = tidy({ ...data, repeat: undefined, done: isDone(old.data, occ.day) })
  if (!data.repeat || !data.date) { stopSeries('task', old, occ.day, first, single, shared); return true }
  let scope = scopeOf(old.data.repeat, data.repeat, occ.day) ?? await askScope('Cambiar', 'tarea')
  if (!scope) return false
  if (scope === 'next' && occ.day <= first) scope = 'all'
  if (scope === 'all') put('task', old.id, tidy(shiftTask(old.data, occ.day, data, drag)), { shared })
  else if (scope === 'one') {
    put('task', old.id, { ...old.data, skip: [...(old.data.skip ?? []), ds(occ.day)] })
    put('task', newId(), single, { shared })
  } else {
    const later = (d: string) => dn(d) >= occ.day
    put('task', old.id, { ...old.data, repeat: { ...old.data.repeat, until: ds(occ.day - 1) } })
    put('task', newId(), tidy(shiftTask({ ...old.data, date: ds(occ.day), skip: old.data.skip?.filter(later), doneOn: old.data.doneOn?.filter(later) }, occ.day, data, drag)), { shared })
  }
  return true
}

/** Borra un evento o una tarea. Devuelve false si se canceló. */
export async function deleteOcc(occ: Occ) {
  if (occ.type === 'special') return false
  const kind = occ.type, old = get().docs[kind].get(occ.id) as Doc<'event' | 'task'> | undefined
  if (!old) return true
  const label = kind === 'task' ? 'Tarea eliminada' : 'Evento eliminado'
  let scope: Scope | null = 'all'
  if (old.data.repeat) scope = await askScope('Eliminar', kind === 'task' ? 'tarea' : 'evento')
  if (!scope) return false
  if (scope === 'next' && occ.day <= dn('start' in old.data && kind === 'event' ? (old.data as EventData).start : (old.data as TaskData).date!)) scope = 'all'
  if (scope === 'all') { removeWithUndo(kind, occ.id, label); return true }
  put(kind, occ.id, scope === 'one'
    ? { ...old.data, skip: [...(old.data.skip ?? []), ds(occ.day)] }
    : { ...old.data, repeat: { ...old.data.repeat!, until: ds(occ.day - 1) } })
  toast(label, { action: { label: 'Deshacer', onClick: () => put(kind, occ.id, old.data) } })
  return true
}

/** Mueve o estira algo del calendario. `min` null significa todo el día. Devuelve false si se canceló. */
export async function moveOcc(occ: Occ, day: number, min: number | null, length?: number): Promise<boolean> {
  if (occ.type === 'task') {
    const t = get().docs.task.get(occ.id)!, { start, ...rest } = t.data, minutes = length ?? t.data.minutes
    if (t.data.date && day === occ.day && (min ?? undefined) === start && minutes === t.data.minutes) return true
    const ok = await saveTask(occ.id, occ, { ...rest, date: ds(day), week: weekOf(day), ...(min !== null && { start: min }), minutes }, t.shared, true)
    // Recién se le puso día: buen momento para ofrecer que se quede cada semana.
    if (ok && !t.data.date) offerWeekly('task', occ.id)
    return ok
  }
  if (occ.type !== 'event') return false
  const { data, shared } = get().docs.event.get(occ.id)!
  const next: EventData = { ...data }
  if (min === null) {
    next.allDay = true
    next.start = dt(day, data.allDay ? 0 : mins(data.start))
    next.end = dt(day + (data.allDay ? occ.endDay - occ.day : 0), data.allDay ? 0 : mins(data.end))
    if (next.end < next.start) next.end = next.start
  } else {
    const old = data.allDay ? 60 : (occ.endDay - occ.day) * 1440 + occ.endMin - occ.min
    next.allDay = false
    next.start = dt(day, min)
    next.end = dt(day, min + (length ?? old))
  }
  if (next.start === dt(occ.day, mins(data.start)) && next.end === dt(occ.endDay, mins(data.end)) && next.allDay === data.allDay) return true
  return saveEvent(occ.id, occ, next, shared, true)
}

/** Las tareas se agrupan por el lunes de su semana, sin importar qué día elija cada quien para empezarla. */
export const weekOf = (day: number) => ds(weekStart(day, 1))

export function openOcc(o: Occ, anchor?: DOMRect) {
  if (o.type === 'special') return set({ page: 'us' })
  const { docs } = get()
  if (o.type === 'task') {
    const t = docs.task.get(o.id)
    if (t) set({ editing: { type: 'task', id: t.id, occ: o, data: t.data.repeat ? { ...t.data, date: ds(o.day), week: weekOf(o.day), repeat: plain(t.data.repeat, o.day) } : t.data, shared: t.shared, anchor } })
    return
  }
  const e = docs.event.get(o.id)
  if (e) set({ editing: { type: 'event', id: e.id, occ: o, shared: e.shared, anchor,
    data: { ...e.data, start: dt(o.day, mins(e.data.start)), end: dt(o.endDay, mins(e.data.end)), ...(e.data.repeat && { repeat: plain(e.data.repeat, o.day) }) } } })
}

export function draftEvent(day: number, min: number | null, length = 60, anchor?: DOMRect, more: Partial<EventData> = {}) {
  const s = min ?? 540
  set({ editing: { type: 'event', shared: false, anchor, data: {
    title: '', allDay: min === null, start: dt(day, s), end: min === null ? dt(day, s + 60) : dt(day, s + length), ...more } } })
}
/** Para el botón "+": la próxima hora en punto si el día elegido es hoy; si no, a las 9. */
export function draftNow() {
  const { day, today: t } = get()
  draftEvent(day, day === t ? Math.min(23, new Date().getHours() + 1) * 60 : 540)
}

export function draftTask() {
  set({ editing: { type: 'task', shared: false, data: { title: '', done: false, week: weekOf(get().day), order: Date.now(), minutes: 60 } } })
}

export function addTask(title: string, week: string, more: Partial<TaskData> = {}) {
  const id = newId()
  put('task', id, { title, done: false, week, order: Date.now(), minutes: 60, ...more })
  return id
}
export function toggleTask(id: string, day?: number) {
  const t = get().docs.task.get(id)
  if (!t) return
  if (!t.data.repeat || day === undefined) return put('task', id, { ...t.data, done: !t.data.done })
  const d = ds(day), on = t.data.doneOn ?? []
  // Basta con recordar el último año: así una tarea diaria no crece sin fin.
  put('task', id, { ...t.data, doneOn: on.includes(d) ? on.filter((x) => x !== d) : [...on, d].sort().slice(-400) })
}

/** "Gym" quedó el martes: ofrece dejarlo todos los martes, sin tener que escribirlo de nuevo. */
export function offerWeekly(kind: 'event' | 'task', id: string) {
  const doc = () => get().docs[kind].get(id) as Doc<'event' | 'task'> | undefined
  const data = doc()?.data, date = data && (kind === 'event' ? (data as EventData).start : (data as TaskData).date)
  if (!data || !date || data.repeat) return
  const day = dn(date), every = everyWeek(day), name = data.title.length > 26 ? data.title.slice(0, 25) + '…' : data.title
  const repeat: Repeat = { freq: 'week', interval: 1 }
  toast(`“${name}” quedó el ${fmt(day, { weekday: 'long', day: 'numeric' }).replace(',', '')}`, { duration: 8000, action: { label: every, onClick() {
    const now = doc()
    if (!now) return
    if (kind === 'task') put('task', id, tidy({ ...(now.data as TaskData), repeat }))
    else put('event', id, { ...(now.data as EventData), repeat })
    const occ = { type: kind, id, day, endDay: day + (kind === 'event' ? dn((now.data as EventData).end) - day : 0) } as Occ
    toast(`Listo: ${every.toLowerCase()}`, { duration: 6000, action: { label: 'Poner fecha límite', onClick: () => openOcc(occ) } })
  } } })
}

/** Tareas sueltas de la semana anterior, para empezar una semana parecida sin escribirla de nuevo. */
export const singlesOf = (week: string) => [...get().docs.task.values()].filter((t) => t.data.week === week && !t.data.repeat)
export function copyWeek(week: string) {
  const ids = singlesOf(ds(dn(week) - 7)).map((t, i) => {
    const id = newId()
    put('task', id, { ...t.data, week, done: false, order: Date.now() + i, ...(t.data.date && { date: ds(dn(t.data.date) + 7) }) }, { shared: t.shared })
    return id
  })
  toast(ids.length === 1 ? 'Se copió 1 tarea' : `Se copiaron ${ids.length} tareas`, { action: { label: 'Deshacer', onClick: () => ids.forEach((id) => remove('task', id)) } })
}

export const VIEW_DAYS: Record<View, number> = { day: 1, three: 3, week: 7, month: 0, agenda: 0 }
/** Primer día y cantidad de días que muestra la vista de horas. */
export function rangeOf(view: View, day: number, s: Settings): [number, number] {
  if (view === 'day') return [day, 1]
  if (view === 'three') return [day, 3]
  if (!s.weekend) return [weekStart(day, 1), 5]
  return [weekStart(day, s.firstDay), 7]
}
