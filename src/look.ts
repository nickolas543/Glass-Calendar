import { useEffect, useLayoutEffect } from 'react'
import { paint } from './backdrop.ts'
import { loadPhoto } from './photo.ts'
import { useSettings } from './store.ts'
import type { Settings } from './types.ts'

export const THEMES: Record<Settings['theme'], { name: string; h: number; k: number }> = {
  cielo: { name: 'Cielo', h: 238, k: 1 }, lavanda: { name: 'Lavanda', h: 298, k: 1 }, rosa: { name: 'Rosa', h: 355, k: 1 },
  durazno: { name: 'Durazno', h: 45, k: 1 }, salvia: { name: 'Salvia', h: 155, k: 0.75 }, grafito: { name: 'Grafito', h: 250, k: 0.12 },
}
const FONT = {
  sistema: () => Promise.resolve(), redonda: () => import('@fontsource-variable/nunito'),
  suave: () => import('@fontsource-variable/quicksand'), clasica: () => import('@fontsource-variable/lora'),
}

/** Aplica el tema elegido a toda la página. */
export function useLook() {
  const s = useSettings()
  useLayoutEffect(() => {
    const r = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      r.dataset.mode = s.mode === 'auto' ? (dark.matches ? 'dark' : 'light') : s.mode
      document.querySelector('meta[name=theme-color]')!.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg-hex').trim() || '#e6f1fa')
      window.Glass?.bars(r.dataset.mode === 'dark')
      void paint()
    }
    r.style.setProperty('--h', String(THEMES[s.theme].h))
    r.style.setProperty('--k', String(THEMES[s.theme].k))
    r.dataset.back = s.background
    r.dataset.font = s.font
    r.toggleAttribute('data-solid', s.solid)
    void FONT[s.font]()
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [s])
  useEffect(() => {
    let on = true
    if (s.photo) void loadPhoto(s.photo).then((image) => { if (on && image) { document.documentElement.style.setProperty('--photo', `url(${image})`); void paint() } })
    return () => { on = false }
  }, [s.photo])
}
