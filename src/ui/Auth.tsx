import { useState, type FormEvent } from 'react'
import { requestReset, resendCode, resetPassword, cloudReady, signIn, signUp, verifyEmail } from '../cloud.ts'
import { boot, enter, keepInvite, useStore } from '../store.ts'

const ERRORS: Record<string, string> = {
  invalid_credentials: 'El correo o la contraseña no coinciden.',
  user_already_exists: 'Ese correo ya tiene cuenta. Entra con tu contraseña.',
  email_exists: 'Ese correo ya tiene cuenta. Entra con tu contraseña.',
  weak_password: 'Esa contraseña es muy fácil de adivinar. Prueba con otra más larga.',
  same_password: 'Esa ya es tu contraseña actual. Elige una distinta.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y prueba otra vez.',
  over_email_send_rate_limit: 'Ya se enviaron varios códigos. Espera unos minutos antes de pedir otro.',
  otp_expired: 'El código no es correcto o ya venció. Revisa el último correo o pide otro.',
  email_address_invalid: 'Ese correo no es válido. Revisa que esté bien escrito.',
  email_address_not_authorized: 'La app todavía no puede enviar correos.',
}
export const authError = (e: unknown) => ERRORS[(e as Error).message] ?? (navigator.onLine ? 'No se pudo completar. Inténtalo otra vez.' : 'Sin conexión. Conéctate a internet e inténtalo otra vez.')

/** Igual que minimum_password_length en supabase/config.toml. */
const MIN = 8
/** El código se puede escribir con guion, espacios o mayúsculas. */
const plain = (code: string) => code.replace(/[^a-z0-9]/gi, '').toLowerCase()
type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset'

export default function Auth() {
  const offline = useStore((s) => s.phase === 'offline')
  const [mode, setMode] = useState<Mode>('login'), [invite, setInvite] = useState<string | null>(null)
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [code, setCode] = useState('')
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [info, setInfo] = useState(''), [tries, setTries] = useState(0)

  if (!cloudReady) return <Notice title="Falta conectar la nube" text="La app todavía no tiene los datos de su proyecto de Supabase (.env.local)." />
  if (offline) return <Notice title="Sin conexión" text="La primera vez en cada equipo se necesita internet para traer tu calendario." retry />

  const mail = email.trim().toLowerCase(), asksCode = mode === 'verify' || mode === 'reset', fresh = mode === 'signup' || mode === 'reset'
  const sent = `Te enviamos un código de 6 números a ${mail}. Si no lo ves, revisa Spam.`
  function go(next: Mode, message = '') {
    setMode(next); setError(''); setInfo(message); setCode('')
    if (next === 'reset') setPassword('')
  }
  async function attempt(fn: () => Promise<void>) {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(authError(e)) }
    setBusy(false)
  }
  const actions: Record<Mode, (name: string) => Promise<void>> = {
    async login() {
      try { await signIn(mail, password) } catch (e) {
        if ((e as Error).message !== 'email_not_confirmed') throw e
        go('verify', `Falta confirmar tu correo. ${sent}`)
        return resendCode(mail)
      }
      // Un código que quedó de un registro a medias no debe unir esta otra cuenta.
      keepInvite('')
      await enter()
    },
    async signup(name) { keepInvite(plain(invite ?? '')); if ((await signUp(name, mail, password)) === 'confirm') go('verify', sent); else await enter() },
    async verify() { await verifyEmail(mail, code); await enter() },
    async forgot() {
      await requestReset(mail)
      // No confirma si el correo tiene cuenta: eso le diría a cualquiera quién usa la app.
      go('reset', `Si ${mail} tiene cuenta, le enviamos un código de 6 números. Si no lo ves, revisa Spam.`)
    },
    async reset() { await resetPassword(mail, code, password); await enter() },
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('name') ?? '').trim()
    // Lo que falta, dicho con palabras: el botón nunca queda gris sin explicar por qué.
    const problem = mode === 'signup' && !name ? 'Escribe tu nombre.'
      : mode === 'signup' && invite && plain(invite).length !== 10 ? 'El código de invitación tiene 10 letras y números. Revisa que esté completo.'
      : asksCode && code.length !== 6 ? 'El código tiene 6 números. Revisa tu correo.'
      : !asksCode && !/.@.+\../.test(mail) ? 'Escribe tu correo completo, por ejemplo nombre@gmail.com.'
      : mode === 'login' && !password ? 'Escribe tu contraseña.'
      : fresh && password.length < MIN ? `La contraseña necesita al menos ${MIN} caracteres.` : ''
    setTries(tries + 1)
    if (problem) return setError(problem)
    void attempt(() => actions[mode](name))
  }
  const [title, text, action] = {
    login: ['Qué bueno verte', 'Entra para ver tu semana.', 'Entrar'],
    signup: invite !== null ? ['Te estaban esperando 💙', 'Crea tu cuenta para entrar al calendario de los dos.', 'Crear mi cuenta'] : ['Hola 👋', 'Crea tu cuenta para empezar. Después podrás invitar a tu persona.', 'Crear mi cuenta'],
    verify: ['Confirma tu correo', info, 'Confirmar'],
    forgot: ['Recupera tu acceso', 'Escribe tu correo y te enviaremos un código para crear una contraseña nueva.', 'Enviar código'],
    reset: ['Nueva contraseña', info, 'Guardar y entrar'],
  }[mode]

  return (
    <main className="auth">
      <form className="card" onSubmit={submit} noValidate>
        <div className="auth-step" key={mode}>
        <Logo /><h1>{title}</h1><p role={asksCode ? 'status' : undefined}>{text}</p>
        {mode === 'signup' && <label>Nombre<input name="name" maxLength={40} autoComplete="given-name" autoCapitalize="words" /></label>}
        {asksCode ? <label>Código de 6 números<input className="otp" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus /></label>
          : <label>Correo<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>}
        {(fresh || mode === 'login') && <label>{mode === 'reset' ? 'Contraseña nueva' : 'Contraseña'}
          <span className="pass"><input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={72} autoComplete={fresh ? 'new-password' : 'current-password'} />
            <button type="button" aria-pressed={show} aria-label="Mostrar contraseña" onClick={() => setShow(!show)}>{show ? 'Ocultar' : 'Ver'}</button></span>
          {fresh && <small>Al menos {MIN} caracteres</small>}</label>}
        {mode === 'signup' && (invite === null ? <button type="button" className="link" onClick={() => setInvite('')}>Me invitaron: tengo un código</button>
          : <label>Código de invitación<input className="code" value={invite} onChange={(e) => setInvite(e.target.value)} autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="abcde-fghij" maxLength={20} /></label>)}
        {error && <p key={tries} className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Un momento…' : action}</button>
        {asksCode && <button type="button" className="link" disabled={busy} onClick={() => void attempt(async () => { await (mode === 'reset' ? requestReset(mail) : resendCode(mail)); setInfo('Listo, te enviamos otro código. Usa el más reciente.') })}>Enviar otro código</button>}
        {mode === 'login' && <button type="button" className="link" onClick={() => go('forgot')}>Olvidé mi contraseña</button>}
        <button type="button" className="link" disabled={busy} onClick={() => go(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Crear una cuenta' : mode === 'signup' ? 'Ya tengo cuenta' : 'Volver'}</button>
        </div>
      </form>
    </main>
  )
}

const Logo = () => <img src="/icon.svg" alt="" width={64} height={64} />
const Notice = ({ title, text, retry }: { title: string; text: string; retry?: boolean }) => (
  <main className="auth"><div className="card"><Logo /><h1>{title}</h1><p>{text}</p>{retry && <button type="button" className="btn primary" onClick={() => void boot()}>Intentar otra vez</button>}</div></main>
)
