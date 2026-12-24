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
        : <><h2>Tu persona</h2><Invite /><Join /></>}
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

export function Invite() {
  const [code, setCode] = useState(''), [busy, setBusy] = useState(false)
  const nice = `${code.slice(0, 5)}-${code.slice(5)}`
  async function make() {
    setBusy(true)
    try { setCode(await rpc<string>('create_invite')) } catch (e) { toast.error(cloudMessage(e)) }
    setBusy(false)
  }
  async function send() {
    const text = `Te invito a nuestro calendario 💙\nInstala Glass Calendar, toca “Crear una cuenta” y escribe este código:\n${nice}`
    if (window.Glass) return window.Glass.share(text)
    try { await navigator.clipboard.writeText(text); toast('Mensaje copiado. Pégalo donde quieras.') } catch { toast('Selecciona el código y cópialo') }
  }
  if (!code) return <div className="invite"><p>Crea un código y envíaselo. Lo escribe al crear su cuenta y ya comparten el calendario. Vence en 7 días.</p><button type="button" className="btn primary" disabled={busy} onClick={make}>Crear código</button></div>
  return <div className="invite"><b className="code big tick">{nice}</b><button type="button" className="btn primary" onClick={send}>{window.Glass ? 'Enviar' : 'Copiar mensaje'}</button></div>
}

function Join() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('code')).replace(/[^a-z0-9]/gi, '')
    if (!code) return
    setBusy(true)
    try { await join(code); toast('Ya comparten el calendario 💙') } catch (x) { toast.error(cloudMessage(x)); setBusy(false) }
  }
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Tengo un código</button>
  return <form className="invite" onSubmit={submit}><p>Traes contigo todo lo tuyo. Lo que tengas en “Juntos” lo verán los dos.</p><input name="code" required autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="abcde-fghij" aria-label="Código de invitación" maxLength={20} /><button className="btn primary" disabled={busy}>Unirme</button></form>
}
