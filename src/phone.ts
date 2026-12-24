// Lo que solo existe en la app de Android. El otro lado está en MainActivity.kt.
import { set, useStore } from './store.ts'

declare global {
  interface Window {
    Glass?: { bars(dark: boolean): void; insets(): string; share(text: string): void; remind(plan: string): void; notifyState(): 'on' | 'ask' | 'off'; askNotify(): void; tryNotify(): void }
    glassInsets?(px: string): void
    glassBack?(): boolean
    glassNotify?(): void
  }
}

/** Espacio que ocupan la hora de arriba y los botones de abajo. */
window.glassInsets = (px) => {
  const [top, bottom] = px.split(','), css = document.documentElement.style
  css.setProperty('--sat', `${top}px`)
  css.setProperty('--sab', `${bottom}px`)
}
if (window.Glass) window.glassInsets(window.Glass.insets())

/** Botón Atrás: cierra lo que esté abierto, luego vuelve al calendario. Devuelve false si ya no queda nada que cerrar. */
window.glassBack = () => {
  if (document.querySelector('[role=dialog]:not([data-ending-style])')) {
    ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    delete document.documentElement.dataset.keys
    return true
  }
  const s = useStore.getState()
  if (s.phase !== 'ready' || s.page === 'cal') return false
  set({ page: 'cal' })
  return true
}
