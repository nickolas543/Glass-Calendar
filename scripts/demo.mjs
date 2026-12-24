// Abre la app en modo demostración, con datos inventados y una nube de mentira en memoria. No toca la cuenta real.
// Uso: npm run demo   →  http://localhost:4871 (y http://127.0.0.1:4871 hace de segundo equipo)
import { execSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { openCloud } from './nube-local.mjs'

const root = path.resolve(import.meta.dirname, '..'), dist = path.join(root, 'data/demo-web'), PORT = 4871
execSync(`npx vite build --mode demo --outDir "${dist}" --emptyOutDir --logLevel warn`, { cwd: root, stdio: 'inherit' })
const seed = JSON.parse(fs.readFileSync(path.join(root, 'scripts/demo-users.json')))
const { db, rpc, addUser } = await openCloud()

// ---------- Cuentas ----------
const CODE = '123456' // la demostración no envía correos
const users = new Map(), tokens = new Map(), refresh = new Map()
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
async function create(name, email, password, confirmed = true) {
  const u = { id: await addUser(randomUUID()), email, password, name, confirmed }
  users.set(email, u)
  return u
}
const pub = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: { name: u.name }, app_metadata: {}, identities: [{ id: u.id }] })
function open(u) {
  const exp = Math.floor(Date.now() / 1000) + 3600, access = `${b64({ alg: 'none' })}.${b64({ sub: u.id, exp, role: 'authenticated', jti: randomUUID() })}.demo`, r = randomUUID()
  tokens.set(access, u); refresh.set(r, u)
  return { access_token: access, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: r, user: pub(u) }
}
const fail = (error_code, status = 400) => { throw Object.assign(new Error(error_code), { status, body: { code: status, error_code, msg: error_code } }) }
const alive = async (u) => (await db.query('select 1 from auth.users where id = $1', [u.id])).rows.length > 0
async function auth(p, q, b, me, method) {
  const u = users.get(b.email)
  if (p === 'token' && q.get('grant_type') === 'refresh_token') return open(refresh.get(b.refresh_token) ?? fail('refresh_token_not_found'))
  if (p === 'token') {
    if (!u || u.password !== b.password || !(await alive(u))) fail('invalid_credentials')
    if (!u.confirmed) fail('email_not_confirmed')
    return open(u)
  }
  if (p === 'signup') return u ? { ...pub(u), identities: [] } : pub(await create(b.data?.name, b.email, b.password, false))
  if (p === 'verify') { if (!u || b.token !== CODE) fail('otp_expired', 403); u.confirmed = true; return open(u) }
  if (p === 'user') {
    if (!me || !(await alive(me))) fail('user_not_found', 403)
    if (method === 'PUT') { if (b.password === me.password) fail('same_password', 422); if (b.password) me.password = b.password }
    return pub(me)
  }
  return {} // resend, recover, logout
}

// ---------- Servidor ----------
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json' }
const csp = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp.replace('connect-src', `connect-src http://localhost:${PORT} ws://localhost:${PORT}`)
let down = false // POST /demo/red {"down":true} simula que se cae internet
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(status === 204 ? undefined : JSON.stringify(body ?? null)) }
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization'); res.setHeader('access-control-allow-methods', '*')
  if (req.method === 'OPTIONS') return send(204)
  try {
    let raw = ''
    for await (const c of req) raw += c
    const b = raw ? JSON.parse(raw) : {}, me = tokens.get(req.headers.authorization?.slice(7))
    if (url.pathname === '/demo/red') { down = b.down; for (const s of sockets) if (down) s.destroy(); return send(200, { down }) }
    if (/^\/(auth|rest)\/v1\//.test(url.pathname)) {
      if (down) return req.socket.destroy()
      const p = url.pathname.split('/').slice(3)
      if (url.pathname.startsWith('/auth')) return send(200, await auth(p[0], url.searchParams, b, me, req.method))
      try { return send(200, await rpc(me?.id ?? null, p[1], b)) } catch (e) { return send(e.code === '42501' ? 401 : 400, { code: e.code, message: e.message }) }
    }
    const file = path.join(dist, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname))
    if (!file.startsWith(dist) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream', 'content-security-policy': csp, 'cache-control': file.includes('assets') ? 'max-age=31536000, immutable' : 'no-cache' })
    fs.createReadStream(file).pipe(res)
  } catch (e) { send(e.status ?? 500, e.body ?? { msg: String(e) }) }
})

// ---------- Avisos en vivo: lo mínimo del protocolo de Supabase Realtime ----------
const sockets = new Set()
const frame = (text) => { const d = Buffer.from(text), h = d.length < 126 ? Buffer.from([129, d.length]) : Buffer.from([129, 126, d.length >> 8, d.length & 255]); return Buffer.concat([h, d]) }
server.on('upgrade', (req, s) => {
  if (down) return s.destroy()
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`)
  s.topics = new Map(); sockets.add(s)
  // El formato cambia con la versión: objeto (1.0.0) o lista (2.0.0).
  s.list = new URL(req.url, 'http://x').searchParams.get('vsn') === '2.0.0'
  s.say = (topic, event, payload, ref = null, join_ref = null) => s.write(frame(JSON.stringify(s.list ? [join_ref, ref, topic, event, payload] : { topic, event, payload, ref, join_ref })))
  let buf = Buffer.alloc(0)
  s.on('data', async (d) => {
    buf = Buffer.concat([buf, d])
    while (buf.length >= 6) {
      let n = buf[1] & 127, at = 2
      if (n === 126) { if (buf.length < 8) return; n = buf.readUInt16BE(2); at = 4 }
      if (buf.length < at + 4 + n) return
      const op = buf[0] & 15, mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i % 4])
      buf = buf.subarray(at + 4 + n)
      if (op === 8) return s.end()
      if (op !== 1) continue
      const m = JSON.parse(body), x = s.list ? { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4] } : m
      if (x.event === 'phx_join') {
        const me = tokens.get(x.payload.access_token), space = me && await rpc(me.id, 'my_space')
        if (x.topic !== `realtime:space:${space}`) { s.say(x.topic, 'phx_reply', { status: 'error', response: { reason: 'Unauthorized' } }, x.ref, x.join_ref); continue }
        s.topics.set(x.topic, x.join_ref)
      }
      if (x.event === 'phx_leave') s.topics.delete(x.topic)
      if (['phx_join', 'phx_leave', 'heartbeat'].includes(x.event)) s.say(x.topic, 'phx_reply', { status: 'ok', response: { postgres_changes: [] } }, x.ref, x.join_ref)
    }
  })
  for (const e of ['close', 'error']) s.on(e, () => sockets.delete(s))
})
await db.listen('realtime', (t) => {
  const m = JSON.parse(t), topic = `realtime:${m.topic}`
  for (const s of sockets) if (s.topics.has(topic)) s.say(topic, 'broadcast', { type: 'broadcast', event: m.event, payload: m.payload })
})

// ---------- Datos inventados ----------
const a = await create(seed[0].name, seed[0].email, seed[0].password), b = await create(seed[1].name, seed[1].email, seed[1].password)
await rpc(a.id, 'open_space', { name: a.name })
await rpc(b.id, 'open_space', { name: b.name, code: await rpc(a.id, 'create_invite') })
const D = 864e5, n = new Date(), now = Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / D
const ds = (d) => new Date(d * D).toISOString().slice(0, 10)
const mon = now - ((((now + 3) % 7) + 7) % 7), week = ds(mon)
let id = 0
const doc = (kind, data, shared = false, extra = {}) => ({ id: `demo${id++}`, kind, data, shared, at: 1, ...extra })
const ev = (d, a, b, title, emoji, category, shared, more = {}) => doc('event', { title, emoji, category: category && 'cat_' + category, allDay: false, start: `${ds(mon + d)}T${a}`, end: `${ds(mon + d)}T${b}`, ...more }, shared)
const task = (title, emoji, category, done, more = {}) => doc('task', { title, emoji, category: 'cat_' + category, done, week, order: id, minutes: 60, ...more })
const ops = [
  ev(0, '08:00', '10:00', 'Clase de biología', '🧪', 'estudio', false, { repeat: { freq: 'week', interval: 1, days: [1, 3] }, location: 'Aula 204' }),
  ev(1, '09:00', '11:30', 'Trabajo en grupo', '📚', 'estudio', false), ev(1, '18:00', '19:00', 'Yoga', '🧘‍♀️', 'salud', false, { repeat: { freq: 'week', interval: 1, days: [2, 4] } }),
  ev(2, '13:00', '14:00', 'Almuerzo con mamá', '🍽️', 'personal'), ev(2, '16:00', '17:30', 'Turno en la tienda', '💼', 'trabajo'), ev(2, '16:30', '17:00', 'Llamar al dentista', '🦷', 'salud'),
  ev(4, '19:30', '22:00', 'Cena juntos', '💙', 'citas', true, { location: 'El italiano de siempre' }), ev(5, '10:00', '12:00', 'Mercado y café', '☕', 'casa', true),
  ev(5, '20:00', '22:30', 'Noche de películas', '🎬', 'citas', true), ev(3, '11:00', '12:30', 'Entrega del proyecto', '💻', 'estudio'),
  doc('event', { title: 'Visita de mi hermana', emoji: '🌷', category: 'cat_personal', allDay: true, start: `${ds(mon + 4)}T09:00`, end: `${ds(mon + 6)}T10:00` }),
  task('Repasar apuntes', '📝', 'estudio', true, { date: ds(mon), start: 960, minutes: 90 }), task('Lavar la ropa', '🧺', 'casa', false, { date: ds(mon + 5) }),
  task('Preparar la exposición', '✨', 'estudio', false, { date: ds(mon + 3), start: 900, minutes: 120 }), task('Comprar regalo de Vale', '🎁', 'personal', false), task('Regar las plantas', '🌱', 'casa', false, { minutes: 15 }), task('Pagar el internet', '💸', 'casa', true, { minutes: 15 }),
  ...['Pasar por la farmacia', 'Limpiar el escritorio', 'Llamar a la abuela'].map((t, i) => task(t, ['💊', '🧹', '📞'][i], ['salud', 'casa', 'personal'][i], true, { week: ds(mon - 7), date: ds(mon - 7 + i * 2) })),
  doc('pad', { title: 'Ideas para el viaje', text: 'Playa por la mañana\nCena en el muelle\nLlevar bloqueador', edited: Date.now() - 2 * D }, true), doc('pad', { title: 'Regalos', text: 'Ideas para el cumpleaños de Leo', edited: Date.now() - D }),
  doc('special', { title: 'Nuestro aniversario', emoji: '💙', date: ds(now + 24 - 731), yearly: true }, true), doc('special', { title: 'Viaje a la playa', emoji: '🏖️', date: ds(now + 52), yearly: false }, true),
  ...[['h1', 'Tomar agua', '💧', 'sky'], ['h2', 'Moverme', '🏃‍♀️', 'coral'], ['h3', 'Leer', '📖', 'lilac']].map(([i, name, emoji, color], order) => ({ id: i, kind: 'habit', data: { name, emoji, color, order, days: [0, 1, 2, 3, 4, 5, 6] } })),
  ...[0, 1, 2, 3, 4, 5].flatMap((k) => ['h1', 'h2', 'h3'].filter((_, j) => (k * 2 + j) % 3 !== 1).map((h) => ({ id: `hl_${h}_${ds(now - k)}`, kind: 'habitlog', data: { habit: h, date: ds(now - k) } }))),
  ...[4, 3, 5].map((value, k) => ({ id: `mood_${a.id}_${ds(now - k - 1)}`, kind: 'mood', data: { date: ds(now - k - 1), value } })),
]
await rpc(a.id, 'sync', { ops: ops.map((o) => ({ at: 1, ...o })), since: 0, known: null })
await rpc(b.id, 'sync', { ops: [
  doc('note', { text: 'Que tengas una semana linda. Estoy orgulloso de ti, incluso en los días difíciles.', emoji: '💌', date: ds(now) }, false, { visibleAt: Date.now() - 1000 }),
  doc('note', { text: 'Esto no se debe ver todavía.', emoji: '🤫', date: ds(now + 3) }, false, { visibleAt: Date.now() + 3 * D }),
], since: 0, known: null })
server.listen(PORT, () => console.log(`Demostración lista en http://localhost:${PORT} (usuarios en scripts/demo-users.json)`))
