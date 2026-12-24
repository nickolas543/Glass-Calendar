// La misma base de datos de la nube, pero en memoria: corre las migraciones reales en un Postgres (PGlite)
// con lo mínimo de Supabase alrededor. La usan las pruebas y la demostración.
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const dir = path.resolve(import.meta.dirname, '../supabase/migrations')

export async function openCloud() {
  const db = new PGlite()
  await db.exec(`
    create schema auth; create schema realtime;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table realtime.messages (extension text); alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
      $$ select pg_notify('realtime', jsonb_build_object('payload', payload, 'event', event, 'topic', topic, 'private', private)::text) $$;
    create role anon; create role authenticated;
    grant usage on schema public, auth, realtime to anon, authenticated; grant select on realtime.messages to authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `)
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(path.join(dir, f), 'utf8'))

  let queue = Promise.resolve()
  /** Ejecuta con los permisos de una persona con sesión, o de nadie (null). */
  function as(user, fn) {
    const turn = queue.then(async () => {
      await db.exec(`select set_config('request.jwt.claim.sub', '${user ?? ''}', false); set role ${user ? 'authenticated' : 'anon'};`)
      try { return await fn() } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`) }
    })
    queue = turn.catch(() => {})
    return turn
  }
  const addUser = async (id) => { await db.query('insert into auth.users values ($1)', [id]); return id }
  /** Lo mismo que supabase.rpc(): llama a una función con argumentos por nombre. */
  const rpc = (user, fn, args = {}) => as(user, async () => {
    if (!/^\w+$/.test(fn) || !Object.keys(args).every((k) => /^\w+$/.test(k))) throw new Error('nombre inválido')
    const vals = Object.values(args).map((v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v))
    return (await db.query(`select ${fn}(${Object.keys(args).map((k, i) => `${k} => $${i + 1}`)}) as r`, vals)).rows[0].r
  })
  return { db, as, rpc, addUser }
}
