// Prueba real contra la nube: dos personas se invitan, comparten, guardan cosas privadas y reciben avisos en vivo.
// Al terminar elimina las cuentas que creó.
// Correr antes de `npm run correo:activar`: necesita que la confirmación de correo esté apagada.
//   npm run nube:prueba -- tucorreo@gmail.com     (usa alias +prueba; no llega ningún correo)
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [name, domain] = (process.argv[2] ?? '').split('@')
if (!domain) {
  console.error('Uso: npm run nube:prueba -- tucorreo@gmail.com')
  process.exit(1)
}
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]))
const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } })
const run = randomBytes(4).toString('hex')

let failed = 0
const check = (what, ok) => { if (!ok) failed++; console.log(`${ok ? 'OK   ' : 'FALLA'} ${what}`) }
const must = ({ data, error }) => { if (error) throw new Error(`${error.code ?? ''} ${error.message}`); return data }
const within = (ms, promise) => Promise.race([promise, new Promise((r) => setTimeout(r, ms, null))])

const made = []
async function account(tag, code) {
  const sb = client(), email = `${name}+prueba-${tag}-${run}@${domain}`, password = randomBytes(18).toString('base64url')
  const { session } = must(await sb.auth.signUp({ email, password, options: { data: { name: tag } } }))
  if (!session) throw new Error(`La confirmación de correo está encendida. Borra ${email} en Authentication → Users y prueba antes de encenderla.`)
  const acc = { sb, email, password, alive: true, rpc: async (fn, args) => must(await sb.rpc(fn, args)) }
  made.push(acc)
  await acc.rpc('open_space', { name: tag, code: code ?? null })
  acc.sync = (ops = [], since = 0, known = null) => acc.rpc('sync', { ops, since, known })
  acc.sees = async () => (await acc.sync()).docs.filter((d) => d.kind === 'event').map((d) => d.id).sort().join()
  return acc
}
let clock = Date.now()
const event = (id, shared, title = 'Cita') => ({ id, kind: 'event', shared, at: ++clock, data: { title, allDay: false, start: '2026-12-24T10:00', end: '2026-12-24T11:00' } })
async function listen(acc, space) {
  await acc.sb.realtime.setAuth()
  let heard
  const news = new Promise((r) => { heard = r })
  // La primera conexión de un proyecto recién despertado puede fallar y reintentarse sola, igual que en la app.
  const seen = [], start = Date.now()
  const ok = await within(15_000, new Promise((r) => acc.sb.channel(`space:${space}`, { config: { private: true } }).on('broadcast', { event: 'change' }, heard).subscribe((s, e) => {
    seen.push(`${s}${e ? ` (${e.message})` : ''} a los ${Date.now() - start} ms`)
    if (s === 'SUBSCRIBED') r(true)
    else if (/unauthorized/i.test(e?.message ?? '')) r(false)
  })))
  console.log(`      ${seen.join(', ') || 'sin respuesta'}`)
  return { ok: !!ok, denied: ok === false, news }
}

try {
  const a = await account('ana'), x = await account('otra')
  await a.sync([event('privado', false), event('juntos', true)])
  const b = await account('leo', await a.rpc('create_invite'))
  check('quien fue invitado ve lo compartido y no lo privado', await b.sees() === 'juntos')
  check('una cuenta ajena no ve nada', await x.sees() === '')
  for (const t of ['spaces', 'members', 'invites', 'docs', 'backgrounds']) check(`la tabla ${t} está cerrada`, !!(await a.sb.from(t).select('*')).error)
  check('sin sesión no se llega a nada', !!(await client().rpc('sync', { ops: [], since: 0, known: null })).error)

  const { space } = await a.sync(), live = await listen(b, space), spy = await listen(x, space)
  check('la pareja escucha los avisos en vivo', live.ok)
  check('una cuenta ajena no puede escucharlos', spy.denied)
  const t = Date.now()
  await a.sync([event('juntos', true, 'Cena')])
  check('el aviso llega', !!(await within(10_000, live.news)))
  console.log(`      en ${Date.now() - t} ms`)

  const old = { ...event('juntos', true, 'viejo'), at: 1 }
  check('un cambio viejo no pisa el nuevo', (await b.sync([old])).missed[0]?.why === 'stale')
  const phone = client()
  must(await phone.auth.signInWithPassword({ email: a.email, password: a.password }))
  check('en otro equipo aparece todo', must(await phone.rpc('sync', { ops: [], since: 0, known: null })).docs.filter((d) => d.kind === 'event').length === 2)

  await a.rpc('delete_my_account'); a.alive = false
  check('una cuenta eliminada ya no puede entrar', !!(await client().auth.signInWithPassword({ email: a.email, password: a.password })).error)
  check('lo compartido se queda con la otra persona', await b.sees() === 'juntos')
} finally {
  for (const p of made) { if (p.alive) check(`limpieza de ${p.email}`, !(await p.sb.rpc('delete_my_account')).error); await p.sb.removeAllChannels() }
}
console.log(failed ? `\n${failed} comprobaciones fallaron` : '\nTodo correcto')
process.exit(failed ? 1 : 0)
