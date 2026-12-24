import clsx from 'clsx'
import { useState } from 'react'
import { toast } from 'sonner'
import { CloudError } from '../cloud.ts'
import { time } from '../lib/dates.ts'
import { uploadPhoto } from '../photo.ts'
import { cloudMessage, newId, put, removeWithUndo, set, setSettings, useSettings, useStore } from '../store.ts'
import { Account } from './Account.tsx'
import { Reminders } from './Reminders.tsx'
import { crossfade, getMotion, setMotion, type Motion } from '../lib/motion.ts'
import { THEMES } from '../look.ts'
import type { Settings as S } from '../types.ts'
import { IconButton, Segmented, Sheet, Toggle } from './bits.tsx'
import { ColorPick } from './Habits.tsx'
import { useCategories } from './hooks.ts'

const BACKS: [S['background'], string][] = [['nubes', 'Lago'], ['amanecer', 'Amanecer'], ['pradera', 'Valle'], ['liso', 'Liso']]
const FONTS: [S['font'], string][] = [['sistema', 'Clara'], ['redonda', 'Redonda'], ['suave', 'Suave'], ['clasica', 'De libro']]

async function usePhoto(f: File) {
  try {
    const photo = await uploadPhoto(f)
    crossfade(() => setSettings({ background: 'foto', photo }))
  } catch (e) { toast.error(e instanceof CloudError ? cloudMessage(e) : 'No se pudo usar esa foto. Prueba con otra.') }
}

export default function Settings() {
  const open = useStore((x) => x.modal === 'settings')
  const [motion, change] = useState(getMotion)
  const s = useSettings()
  return (
    <Sheet open={open} onClose={() => set({ modal: null })} title="Ajustes" wide className="settings">
      <div className="set-head"><h1>Ajustes</h1><IconButton n="x" label="Cerrar" onClick={() => set({ modal: null })} /></div>
      <h2>Apariencia</h2>
      <Segmented label="Modo" value={s.mode} onChange={(mode) => crossfade(() => setSettings({ mode }))} options={[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']]} />
      <div className="themes" role="radiogroup" aria-label="Color">{(Object.keys(THEMES) as S['theme'][]).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={s.theme === t} onClick={() => crossfade(() => setSettings({ theme: t }))}><i style={{ background: `oklch(.74 ${0.12 * THEMES[t].k} ${THEMES[t].h})` }} />{THEMES[t].name}</button>))}</div>
      <div className="backs" role="radiogroup" aria-label="Fondo">
        {BACKS.map(([b, name]) => <button key={b} type="button" role="radio" aria-checked={s.background === b} onClick={() => crossfade(() => setSettings({ background: b }))}><i data-back={b} />{name}</button>)}
        <label className={clsx(s.background === 'foto' && 'on')}><i data-back="foto" style={s.photo ? { backgroundImage: 'var(--photo)' } : undefined}>{!s.photo && '+'}</i>Tu foto<input type="file" accept="image/*" className="sr" onChange={(e) => { const f = e.target.files?.[0]; if (f) void usePhoto(f); e.target.value = '' }} /></label>
      </div>
      <div className="fonts" role="radiogroup" aria-label="Letra">{FONTS.map(([f, name]) => <button key={f} type="button" role="radio" aria-checked={s.font === f} data-font={f} onClick={() => setSettings({ font: f })}><b>Aa</b>{name}</button>)}</div>
      <div className="field"><span className="grow">Reducir transparencia<small>Más fácil de leer y más ligero</small></span><Toggle label="Reducir transparencia" on={s.solid} onChange={(solid) => setSettings({ solid })} /></div>
      <div className="field"><span className="grow">Movimiento<small>Solo en este dispositivo</small></span><Segmented<Motion> label="Movimiento" value={motion} onChange={(m) => { setMotion(m); change(m) }} options={[['auto', 'Automático'], ['full', 'Completo'], ['less', 'Reducido']]} /></div>

      <h2>Calendario</h2>
      <div className="field"><span className="grow">La semana empieza el</span><Segmented label="Primer día" value={s.firstDay} onChange={(firstDay) => setSettings({ firstDay })} options={[[1, 'Lun'], [0, 'Dom'], [6, 'Sáb']]} /></div>
      <div className="field"><span className="grow">Tamaño de las horas</span><Segmented label="Tamaño" value={s.hour} onChange={(hour) => setSettings({ hour })} options={[[44, 'Junto'], [56, 'Normal'], [76, 'Amplio']]} /></div>
      <div className="field"><span className="grow">Formato de hora</span><Segmented label="Formato" value={s.h12 ? 1 : 0} onChange={(v) => setSettings({ h12: v === 1 })} options={[[1, '4 pm'], [0, '16:00']]} /></div>
      <label className="field"><span className="grow">Mi día empieza a las</span><select value={s.dayStart} onChange={(e) => setSettings({ dayStart: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{time(h * 60, s.h12)}</option>)}</select></label>
      <div className="field"><span className="grow">Mostrar fin de semana</span><Toggle label="Mostrar fin de semana" on={s.weekend} onChange={(weekend) => setSettings({ weekend })} /></div>

      <h2>Recordatorios</h2>
      <Reminders />

      <h2>Categorías</h2>
      <Categories />

      <h2>Cuenta</h2>
      <Account />
    </Sheet>
  )
}

function Categories() {
  const cats = useCategories()
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="cats">
      {cats.map((c) => (
        <div key={c.id} className={`c-${c.data.color}`}>
          <div className="field">
            <button type="button" className="swatch" aria-label={`Color de ${c.data.name}`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} />
            <input defaultValue={c.data.name} aria-label="Nombre de la categoría" maxLength={40} onBlur={(e) => { const name = e.target.value.trim(); if (!name) e.target.value = c.data.name; else if (name !== c.data.name) put('category', c.id, { ...c.data, name }) }} />
            <IconButton n="trash" size={18} label={`Eliminar ${c.data.name}`} onClick={() => removeWithUndo('category', c.id, 'Categoría eliminada')} />
          </div>
          <div className="fold" data-open={open === c.id || undefined} inert={open !== c.id}><div><ColorPick value={c.data.color} onChange={(color) => put('category', c.id, { ...c.data, color })} /></div></div>
        </div>
      ))}
      <button type="button" className="link" onClick={() => { const id = newId(); put('category', id, { name: 'Nueva', color: 'butter', order: Date.now() }, { shared: true }); setOpen(id) }}>Agregar categoría</button>
    </div>
  )
}
