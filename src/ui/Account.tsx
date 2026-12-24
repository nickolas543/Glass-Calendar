import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { rpc } from '../cloud.ts'
import { cloudMessage, deleteAccount, join, logout, unlink, useStore } from '../store.ts'
import { authError } from './Auth.tsx'

/** Con qué cuenta se entró, con quién se comparte, y cómo salir. */
export function Account() {
  const me = useStore((s) => s.me), partner = useStore((s) => s.partner), email = useStore((s) => s.email)
  const pending = useStore((s) => s.outbox.length > 0), online = useStore((s) => s.online)
  const [ask, setAsk] = useState<'unlink' | 'delete' | null>(null)
  return (
    <>
      <div className="field"><span className="grow">{me?.name}<small>{email}</small></span><button type="button" className="btn small" onClick={() => void logout()}>Cerrar sesión</button></div>
      <p className="hint" role="status">{!online ? 'Sin conexión. Lo que anotes se guardará en tu cuenta cuando vuelva.' : pending ? 'Guardando…' : 'Todo está guardado en tu cuenta.'}</p>
      {partner
        ? <div className="field"><span className="grow">Con {partner.name}<small>Los dos ven y editan lo que está en “Juntos”</small></span>{ask !== 'unlink' && <button type="button" className="btn small" onClick={() => setAsk('unlink')}>Separar</button>}</div>
        : <><h2>Compartir el calendario</h2><Pair /></>}
      {ask === 'unlink' && partner && <Confirm text={`Tú y ${partner.name} dejarán de compartir el calendario. Cada quien conserva lo suyo y una copia de lo que tenían en “Juntos”.`} action="Separar" run={unlink} close={() => setAsk(null)} />}
      {ask === 'delete'
        ? <Confirm password text={`Se borrará tu cuenta con todo lo privado, en todos tus equipos. No se puede deshacer.${partner ? ` Lo que comparten se queda con ${partner.name}.` : ''}`} action="Eliminar para siempre" run={deleteAccount} close={() => setAsk(null)} />
        : <p><button type="button" className="link quiet" onClick={() => setAsk('delete')}>Eliminar mi cuenta</button></p>}
    </>
  )
}

function Confirm({ text, action, password, run, close }: { text: string; action: string; password?: boolean; run(password: string): Promise<void>; close(): void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError('')
    try { await run(String(f.get('password') ?? '')); close() } catch (x) { setError(password ? authError(x) : cloudMessage(x)); setBusy(false) }
  }
  return (
    <form className="custom" onSubmit={submit}>
      <p>{text}</p>
      {password && <label>Escribe tu contraseña para confirmar<input name="password" type="password" required autoFocus autoComplete="current-password" /></label>}
      {error && <p className="error" role="alert">{error}</p>}
      <footer><button type="button" className="btn small" onClick={close}>Cancelar</button><button className="btn small danger" disabled={busy}>{busy ? 'Un momento…' : action}</button></footer>
    </form>
  )
}

/** Dos caminos para compartir: enviar un código, o usar el que envió la otra persona. */
export const Pair = () => <><Invite /><Join /></>

function Invite() {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false)
  const nice = `${code.slice(0, 5)}-${code.slice(5)}`
  async function make() {
    setBusy(true)
    try { setCode(await rpc<string>('create_invite')) } catch (e) { toast.error(cloudMessage(e)) }
    setBusy(false)
  }
  async function send() {
    const text = `Te invito a nuestro calendario 💙\nInstala Glass Calendar y crea tu cuenta. Después entra a “Nosotros” y escribe este código:\n${nice}`
    if (window.Glass) return window.Glass.share(text)
    try { await navigator.clipboard.writeText(text); toast('Mensaje copiado. Pégalo donde quieras.') } catch { toast('Selecciona el código y cópialo') }
  }
  if (!code) return <div className="invite"><p>Crea un código y envíaselo a tu persona. Vence en 7 días.</p><button type="button" className="btn primary" disabled={busy} onClick={make}>Crear código</button></div>
  return <div className="invite"><p>Envíaselo a tu persona. Lo escribe en “Nosotros” o en “Ajustes”, con su cuenta ya creada.</p><b className="code big tick">{nice}</b><button type="button" className="btn primary" onClick={send}>{window.Glass ? 'Enviar' : 'Copiar mensaje'}</button></div>
}

function Join() {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [tries, setTries] = useState(0)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Se puede escribir con guion, espacios o mayúsculas.
    const plain = code.replace(/[^a-z0-9]/gi, '').toLowerCase()
    setTries(tries + 1)
    if (plain.length !== 10) return setError(plain ? 'El código tiene 10 letras y números. Revisa que esté completo.' : 'Escribe el código que te enviaron.')
    setBusy(true); setError('')
    try { await join(plain); toast('Ya comparten el calendario 💙') } catch (x) { setError(cloudMessage(x)); setBusy(false) }
  }
  return (
    <form className="invite join" onSubmit={submit} noValidate>
      <p><b>¿Te enviaron un código?</b>Escríbelo aquí. Conservas todo lo tuyo, y lo que tengas en “Juntos” lo verán los dos.</p>
      <input className="code" value={code} onChange={(e) => { setCode(e.target.value); setError('') }} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="abcde-fghij" aria-label="Código que te enviaron" maxLength={20} />
      <button className="btn" disabled={busy}>{busy ? 'Un momento…' : 'Unirme'}</button>
      {error && <p key={tries} className="error" role="alert">{error}</p>}
    </form>
  )
}
