import { toast } from 'sonner'
import { time } from '../lib/dates.ts'
import { LEADS, leadName } from '../lib/remind.ts'
import { allow, place, setStay, tryIt, useNotify } from '../notify.ts'
import { setSettings, useSettings } from '../store.ts'
import { Toggle } from './bits.tsx'

/** Qué se avisa va con la cuenta; el permiso y la ventana cerrada son de cada equipo. */
export function Reminders() {
  const s = useSettings(), { allowed, stay } = useNotify()
  const failed = () => toast.error('No se pudo cambiar. Inténtalo otra vez.')
  return (
    <>
      {allowed !== 'on' && <div className="field"><span className="grow">Los avisos están apagados<small>Este celular necesita tu permiso para mostrarlos</small></span><button type="button" className="btn small primary" onClick={allow}>Permitir</button></div>}
      <label className="field"><span className="grow">Eventos<small>Puedes cambiarlo en cada evento</small></span>
        <select value={s.remindEvents} onChange={(e) => setSettings({ remindEvents: +e.target.value })}>{LEADS.map((m) => <option key={m} value={m}>{leadName(m)}</option>)}</select></label>
      <div className="field"><span className="grow">Tareas<small>A su hora. Las que no tienen hora, juntas por la mañana</small></span><Toggle label="Avisar de las tareas" on={s.remindTasks} onChange={(remindTasks) => setSettings({ remindTasks })} /></div>
      <div className="field"><span className="grow">Fechas especiales<small>3 días antes y el mismo día</small></span><Toggle label="Avisar de las fechas especiales" on={s.remindSpecials} onChange={(remindSpecials) => setSettings({ remindSpecials })} /></div>
      <label className="field"><span className="grow">Avisos de la mañana</span>
        <select value={s.remindAt} onChange={(e) => setSettings({ remindAt: +e.target.value })}>{[5, 6, 7, 8, 9, 10, 11, 12].map((h) => <option key={h} value={h}>{time(h * 60, s.h12)}</option>)}</select></label>
      {place === 'pc' && <div className="field"><span className="grow">Avisar con la ventana cerrada<small>Se queda junto al reloj y se abre con Windows</small></span><Toggle label="Avisar con la ventana cerrada" on={stay} onChange={(on) => void setStay(on).catch(failed)} /></div>}
      {place === 'web' ? <p className="hint">Los avisos llegan en la app instalada.</p>
        : allowed === 'on' && <p><button type="button" className="link" onClick={() => void tryIt()}>Enviar un aviso de prueba</button></p>}
    </>
  )
}
