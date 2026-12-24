// Recordatorios. Aquí se decide qué avisar; quien avisa es el equipo, aunque la app esté cerrada:
// en Android, Reminders.kt; en Windows, src-tauri/src/avisos.rs.
import { create } from 'zustand'
import { alerts } from './lib/remind.ts'
import { getSettings, useStore } from './store.ts'

const phone = window.Glass
const pc = phone ? undefined : (window as { __TAURI_INTERNALS__?: { invoke<T>(cmd: string, args?: object): Promise<T> } }).__TAURI_INTERNALS__
export const place = phone ? 'phone' : pc ? 'pc' : 'web'

/** `ask`: el celular todavía no dio permiso. `off`: lo negó y se cambia en los ajustes de Android. `stay`: la PC avisa con la ventana cerrada. */
export const useNotify = create<{ allowed: 'on' | 'ask' | 'off'; stay: boolean }>()(() => ({ allowed: 'on', stay: false }))
const look = () => { if (phone) useNotify.setState({ allowed: phone.notifyState() }) }
window.glassNotify = look
look()
const ready = pc ? pc.invoke<boolean>('stays').then((stay) => useNotify.setState({ stay })).catch(() => {}) : Promise.resolve()

/** Pide el permiso, o abre los ajustes de Android si ya se había negado. */
export const allow = () => phone?.askNotify()
export async function setStay(on: boolean) {
  await pc!.invoke('set_stays', { on })
  useNotify.setState({ stay: on })
}
export const tryIt = () => (phone ? phone.tryNotify() : pc!.invoke('try_alert'))

let last = '', timer = 0
function send(list: object[]) {
  clearTimeout(timer)
  const plan = JSON.stringify(list)
  if (plan === last) return
  last = plan
  if (phone) phone.remind(plan)
  else void pc!.invoke('remind', { plan: list }).catch(() => { last = '' })
}
function review() {
  const { docs, today, phase } = useStore.getState()
  if (phase === 'ready') send(alerts(docs.event, docs.task.values(), docs.special.values(), getSettings(), today))
}
if (place !== 'web') useStore.subscribe((s, was) => {
  // Al salir de la cuenta no debe llegar ningún aviso suyo.
  if ((was.me && !s.me) || (s.phase === 'auth' && was.phase !== 'auth')) return send([])
  if (s.phase !== was.phase || s.today !== was.today || s.docs.event !== was.docs.event || s.docs.task !== was.docs.task || s.docs.special !== was.docs.special || s.docs.settings !== was.docs.settings) {
    clearTimeout(timer)
    timer = window.setTimeout(review, 700)
  }
})

/** Una sola vez por equipo se ofrece activarlos; después quedan en Ajustes. */
export async function offer(show: (text: string, action: () => void) => void) {
  await ready
  const { allowed, stay } = useNotify.getState()
  if (localStorage.getItem('avisos') || place === 'web' || (phone ? allowed !== 'ask' : stay)) return
  localStorage.setItem('avisos', '1')
  if (phone) show('Te aviso de tus eventos, tareas y fechas especiales, aunque la app esté cerrada.', allow)
  else show('Puedo avisarte de tus eventos y tareas aunque cierres la ventana.', () => void setStay(true))
}
