import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
/** Sin los datos del proyecto (.env.local) no hay dónde guardar ni a dónde entrar. */
export const cloudReady = Boolean(url && key)

/** `message` es el código de Supabase o el motivo que devuelve la base. */
export class CloudError extends Error {
  status: number; code: string
  constructor(message: string, status = 0, code = '') { super(message); this.name = 'CloudError'; this.status = status; this.code = code }
}

// Se descarga aparte: la app abre con lo guardado en el equipo, sin esperar esto.
let client: Promise<SupabaseClient> | undefined
const sb = () => client ??= import('@supabase/supabase-js').then((m) =>
  // Las cuentas se confirman con un código, no con un enlace: no hay nada que leer de la dirección.
  m.createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }),
).catch(() => { client = undefined; throw new CloudError('offline') })

type AuthFail = { code?: string; message: string; status?: number; name?: string } | null
function check(e: AuthFail) {
  // La sesión vence cada hora. Sin internet no se puede renovar, pero no está cerrada.
  if (e) throw e.name === 'AuthRetryableFetchError' ? new CloudError('offline') : new CloudError(e.code || e.message, e.status)
}

export interface Session { id: string; email: string; name: string }
/** null: no hay sesión. Error 'offline': hay una guardada, pero sin red no se puede renovar. */
export async function session(): Promise<Session | null> {
  const { data, error } = await (await sb()).auth.getSession()
  const u = data.session?.user
  if (u) return { id: u.id, email: u.email ?? '', name: String(u.user_metadata.name ?? '') }
  if (error?.name === 'AuthRetryableFetchError') check(error)
  return null
}

/** Llama a una función de la base. */
export async function rpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await (await sb()).rpc(name, args)
  if (error) throw status ? new CloudError(error.message, status, error.code) : new CloudError('offline')
  return data as T
}

export const signIn = async (email: string, password: string) => check((await (await sb()).auth.signInWithPassword({ email, password })).error)
/** 'confirm': falta escribir el código enviado al correo. */
export async function signUp(name: string, email: string, password: string): Promise<'ok' | 'confirm'> {
  const { data, error } = await (await sb()).auth.signUp({ email, password, options: { data: { name } } })
  check(error)
  if (data.session) return 'ok'
  // Con confirmación activa, Supabase no avisa que el correo ya existe: devuelve un usuario sin identidades.
  if (data.user?.identities?.length === 0) throw new CloudError('user_already_exists')
  return 'confirm'
}
export const verifyEmail = async (email: string, token: string) => check((await (await sb()).auth.verifyOtp({ email, token, type: 'email' })).error)
export const resendCode = async (email: string) => check((await (await sb()).auth.resend({ type: 'signup', email })).error)
export const requestReset = async (email: string) => check((await (await sb()).auth.resetPasswordForEmail(email)).error)
export async function resetPassword(email: string, token: string, password: string) {
  const { auth } = await sb()
  // Si la contraseña se rechazó, el código ya se gastó pero la sesión sigue abierta: se puede reintentar.
  if ((await auth.getSession()).data.session?.user.email !== email) check((await auth.verifyOtp({ email, token, type: 'recovery' })).error)
  check((await auth.updateUser({ password })).error)
  await auth.signOut({ scope: 'others' })
}
/** Solo este equipo: los demás siguen con su sesión. */
export const signOut = async () => check((await (await sb()).auth.signOut({ scope: 'local' })).error)
/** true solo si el servidor confirma que la cuenta ya no existe (se eliminó desde otro equipo). */
export const accountGone = async () => (await (await sb()).auth.getUser()).error?.code === 'user_not_found'

// ---------- Avisos en vivo ----------
export interface News { rev: number; epoch: string }
let channel: RealtimeChannel | undefined, listening = ''
export async function listen(space: string, on: { news(n: News): void; open(): void }) {
  if (listening === space) return
  listening = space
  const c = await sb()
  if (channel) await c.removeChannel(channel)
  if (listening !== space) return
  await c.realtime.setAuth()
  channel = c.channel(`space:${space}`, { config: { private: true } })
    .on('broadcast', { event: 'change' }, (m) => on.news(m.payload as News))
  channel.subscribe((s) => { if (s === 'SUBSCRIBED') on.open() })
}
export async function hush() {
  listening = ''
  const old = channel
  channel = undefined
  if (old) await (await sb()).removeChannel(old)
}
