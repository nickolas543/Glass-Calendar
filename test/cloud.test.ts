import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { openCloud } from '../scripts/nube-local.mjs'

let c: Awaited<ReturnType<typeof openCloud>>
before(async () => { c = await openCloud() })
after(() => c.db.close())

const EV = { title: 'Cita', allDay: false, start: '2026-12-24T10:00', end: '2026-12-24T11:00' }
const pad = (text: string) => ({ title: 'Súper', text, edited: 1 })
let clock = 1000
const op = (id: string, kind: string, shared: boolean, data: unknown, more = {}) => ({ id, kind, shared, data, at: ++clock, ...more })
const send = (who: string, ops: unknown[], since = 0, known: string | null = null) => c.rpc(who, 'sync', { ops, since, known })
const why = async (who: string, o: unknown) => (await send(who, [o])).missed[0]?.why
const sees = async (who: string) => (await send(who, [])).docs.filter((d: any) => d.kind !== 'category').map((d: any) => d.id).sort()
const person = async (name: string, code?: string) => { const id = await c.addUser(randomUUID()); await c.rpc(id, 'open_space', { name, ...(code && { code }) }); return id }
async function couple() {
  const a = await person('Ana'), b = await person('Leo', await c.rpc(a, 'create_invite'))
  return [a, b]
}

test('sin sesión no se llega a nada', async () => {
  for (const f of ['my_space', 'create_invite', 'get_background', 'delete_my_account']) await assert.rejects(c.rpc(null, f), /permission denied/)
  await assert.rejects(c.rpc(null, 'sync', { ops: [], since: 0, known: null }), /permission denied/)
  await assert.rejects(send(await c.addUser(randomUUID()), []), /no_space/)
})

test('las tablas y las funciones internas están cerradas también con sesión', async () => {
  const [a] = await couple()
  const tables = (await c.db.query<any>(`select relname as t, relrowsecurity as r from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'`)).rows
  assert.equal(tables.length, 5)
  for (const { t, r } of tables) { assert.ok(r, t); await assert.rejects(c.as(a, () => c.db.query(`select * from ${t}`)), /permission denied/, t) }
  await assert.rejects(c.rpc(a, 'apply_op', { s: randomUUID(), op: {} }), /permission denied/)
  await assert.rejects(c.rpc(a, 'announce', { s: randomUUID() }), /permission denied/)
})

test('otra pareja no ve ni toca nada, aunque use los mismos identificadores', async () => {
  const [a] = await couple(), [x] = await couple()
  await send(a, [op('e1', 'event', true, EV)])
  assert.deepEqual(await sees(x), [])
  await send(x, [op('e1', 'event', true, { ...EV, title: 'Otra' })])
  assert.equal((await send(a, [])).docs.find((d: any) => d.id === 'e1').data.title, 'Cita')
  const topic = (await send(a, [])).space
  const hears = (who: string) => c.as(who, async () => {
    await c.db.query(`select set_config('realtime.topic', $1, false)`, ['space:' + topic])
    return (await c.db.query('select 1 from realtime.messages')).rows.length
  })
  await c.db.query(`insert into realtime.messages values ('broadcast')`)
  assert.deepEqual([await hears(a), await hears(x)], [1, 0])
})

test('privacidad dentro de la pareja', async () => {
  const [a, b] = await couple()
  await send(a, [op('p', 'event', false, EV), op('s', 'event', true, EV), op('m', 'mood', true, { date: '2026-12-24', value: 3 })])
  assert.deepEqual(await sees(b), ['s'], 'el ánimo nunca se comparte')
  assert.equal(await why(b, op('p', 'event', true, EV)), 'not_yours')
  assert.equal(await why(b, op('s', 'event', false, EV)), 'owner_only')
  assert.equal(await why(b, op('s', 'event', true, { ...EV, title: 'Cena' })), undefined, 'lo compartido lo editan los dos')
  const now = await send(b, [])
  await send(a, [op('s', 'event', false, EV)])
  const next = await send(b, [], now.rev, now.epoch)
  assert.deepEqual(next.docs.map((d: any) => [d.id, d.deleted, d.data]), [['s', true, undefined]], 'dejó de compartirse')
})

test('una notita futura no se menciona hasta su día', async () => {
  const [a, b] = await couple(), n = { text: 'hola', emoji: '💌', date: '2026-12-24' }
  assert.equal(await why(a, op('n0', 'note', false, n)), 'bad', 'necesita fecha')
  await send(a, [op('n1', 'note', false, n, { visibleAt: Date.now() - 1000 }), op('n2', 'note', false, n, { visibleAt: Date.now() + 1e6 })])
  const r = await send(b, [])
  assert.deepEqual(r.inbox.map((d: any) => d.id), ['n1'])
  assert.ok(!JSON.stringify(r).includes('n2'))
})

test('cada evento guarda cuándo avisa', async () => {
  const a = await person('Ana')
  for (const [i, remind] of [-1, 0, 10, 1440].entries()) assert.equal(await why(a, op('r' + i, 'event', false, { ...EV, remind })), undefined)
  for (const [i, remind] of [-2, 1.5, 1e6, '10', null].entries()) assert.equal(await why(a, op('m' + i, 'event', false, { ...EV, remind })), 'bad')
})

test('no se aceptan datos con mala forma, y uno malo no detiene al resto', async () => {
  const [a] = await couple(), t = { title: 'Gym', done: false, week: '2026-12-21', order: 1.5, minutes: 60, date: '2026-12-22', repeat: { freq: 'week', interval: 1 }, doneOn: ['2026-12-22'] }
  const bad: [string, unknown][] = [
    ['event', { ...EV, end: '2026-12-24T09:00' }], ['event', { ...EV, otro: 1 }], ['event', { ...EV, start: '2026-13-01T10:00' }], ['event', { ...EV, end: '2026-12-24T24:00' }],
    ['event', { ...EV, title: null }], ['event', 'x'], ['event', undefined], ['event', { ...EV, repeat: { freq: 'siglo', interval: 1 } }], ['event', { ...EV, repeat: { freq: 'day', interval: 0 } }],
    ['task', { ...t, date: undefined }], ['task', { ...t, doneOn: ['ayer'] }], ['task', { ...t, title: ' ' }], ['task', { ...t, minutes: 2 }], ['mood', { date: '2026-12-24', value: 9 }], ['nada', {}],
    ['habit', { name: 'Leer', emoji: '', color: 'sky', days: [7], order: 1 }], ['settings', []], ['pad', pad('x'.repeat(61000))],
  ]
  const r = await send(a, [...bad.map(([k, d], i) => op('bad' + i, k, false, d)), { id: 'sin fecha' }, op('ok', 'task', false, t), op('ok2', 'settings', false, { mode: 'dark' })])
  assert.equal(r.missed.length, bad.length + 1)
  assert.deepEqual(await sees(a), ['ok', 'ok2'])
})

test('gana el cambio más nuevo, y quien llegó tarde recibe el correcto', async () => {
  const [a, b] = await couple()
  await send(a, [{ ...op('e', 'event', true, EV), at: 5000 }])
  const known = await send(b, [])
  const r = await send(b, [{ ...op('e', 'event', true, { ...EV, title: 'Viejo' }), at: 4000 }], known.rev, known.epoch)
  assert.deepEqual([r.missed[0].why, r.docs[0].data.title], ['stale', 'Cita'])
  assert.equal(await why(b, { ...op('e', 'event', true, undefined), deleted: true, at: 4500 }), 'stale', 'tampoco lo borra')
})

test('la libreta pide juntar cuando la otra persona escribió en medio', async () => {
  const [a, b] = await couple()
  await send(a, [{ ...op('l', 'pad', true, pad('pan')), at: 10 }])
  await send(b, [{ ...op('l', 'pad', true, pad('pan y té')), at: 20, was: 10 }])
  const late = { ...op('l', 'pad', true, pad('pan y café')), at: 30, was: 10 }, r = await send(a, [late])
  assert.deepEqual([r.missed[0].why, r.docs.find((d: any) => d.id === 'l').data.text], ['stale', 'pan y té'])
  assert.equal(await why(a, { ...late, was: 20 }), undefined)
  assert.equal(await why(a, { ...late, was: 20 }), undefined, 'repetir el mismo envío no molesta')
})

test('invitación: un solo uso, solo dos personas, y quien llega trae lo suyo', async () => {
  const a = await person('Ana'), b = await person('Leo'), x = await person('Otra')
  await send(b, [op('mio', 'event', false, EV), op('nuestro', 'event', true, EV), op('cat_casa', 'category', true, { name: 'Depa', color: 'pink', order: 1 })])
  await assert.rejects(c.rpc(b, 'open_space', { name: 'Leo', code: 'nada' }), /invite_invalid/)
  const code: string = await c.rpc(a, 'create_invite')
  assert.match(code, /^[a-km-np-z2-9]{10}$/)
  await assert.rejects(c.rpc(a, 'open_space', { name: 'Ana', code }), /invite_own/)
  await c.rpc(b, 'open_space', { name: 'Leo', code: `${code.slice(0, 5).toUpperCase()} - ${code.slice(5)}` })
  assert.deepEqual([await sees(a), await sees(b)], [['nuestro'], ['mio', 'nuestro']])
  const r = await send(a, [])
  assert.equal(r.partner.name, 'Leo')
  assert.equal(r.docs.find((d: any) => d.id === 'cat_casa').data.name, 'Casa')
  await assert.rejects(c.rpc(x, 'open_space', { name: 'Otra', code }), /invite_invalid/)
  await assert.rejects(c.rpc(a, 'create_invite'), /space_full/)
  await assert.rejects(c.rpc(b, 'open_space', { name: 'Leo', code: await c.rpc(x, 'create_invite') }), /already_paired/)
  await c.db.exec(`update invites set expires_at = now()`)
  await assert.rejects(person('Tarde', (await c.db.query<any>('select code from invites')).rows[0].code), /invite_invalid/)
})

test('separarse: cada quien conserva lo suyo y una copia de lo compartido', async () => {
  const [a, b] = await couple()
  await send(a, [op('a1', 'event', false, EV), op('j1', 'event', true, EV)])
  await send(b, [op('b1', 'event', false, EV), op('j2', 'event', true, EV)])
  const before = await send(b, [])
  await c.rpc(a, 'leave_space')
  assert.deepEqual([await sees(a), await sees(b)], [['a1', 'j1', 'j2'], ['b1', 'j1', 'j2']])
  const r = await send(b, [], before.rev, before.epoch)
  assert.deepEqual([r.reset, r.partner], [true, null])
  await send(a, [op('j1', 'event', true, { ...EV, title: 'Cambiado' })])
  assert.equal((await send(b, [])).docs.find((d: any) => d.id === 'j1').data.title, 'Cita', 'ya no se afectan')
  await assert.rejects(c.rpc(a, 'leave_space'), /not_paired/)
})

test('eliminar la cuenta borra lo privado y no le quita nada a la otra persona', async () => {
  const [a, b] = await couple()
  await send(a, [op('a1', 'event', false, EV), op('j1', 'event', true, EV)])
  await c.rpc(a, 'set_background', { image: 'data:image/webp;base64,AAAA' })
  await assert.rejects(c.rpc(a, 'set_background', { image: 'https://x.test/a.png' }), /bad_image/)
  assert.equal(await c.rpc(b, 'get_background'), null)
  await c.rpc(a, 'delete_my_account')
  assert.deepEqual(await sees(b), ['j1'])
  assert.equal((await c.db.query(`select 1 from docs where owner = $1`, [a])).rows.length + (await c.db.query('select 1 from backgrounds')).rows.length, 0)
  await c.rpc(b, 'delete_my_account')
  assert.equal((await c.db.query(`select 1 from spaces s where not exists (select 1 from members m where m.space_id = s.id)`)).rows.length, 0)
})
