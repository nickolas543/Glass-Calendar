import type { PointerEvent as RPointer } from 'react'
import { goHome } from './motion.ts'

export interface Spot { day: number; min: number | null }
/** La vista del calendario que está en pantalla y sabe recibir cosas arrastradas. */
export interface Zone {
  hit(x: number, y: number): Spot | null
  show(at: Spot, minutes: number, label: string, color: string): void
  hide(): void
  edge(y: number): void
}
export const drop: { zone: Zone | null } = { zone: null }

let active = false
export const isDragging = () => active
// Durante un arrastre con el dedo, la página no debe desplazarse. Se registra una vez, antes de cualquier toque.
addEventListener('touchmove', (e) => { if (active) e.preventDefault() }, { passive: false })

interface Handlers { start(x: number, y: number): void; move(x: number, y: number): void; end(x: number, y: number): void; cancel(): void }

/** Con mouse empieza al mover unos píxeles; con el dedo, al mantener presionado, para no estorbar al desplazamiento. */
export function track(e: RPointer, h: Handlers, mouseOnly = false) {
  const touch = e.pointerType !== 'mouse'
  if (e.button !== 0 || !e.isPrimary || active || (touch && mouseOnly)) return
  const { clientX: x0, clientY: y0, pointerId: id } = e
  let x = x0, y = y0, on = false, frame = 0
  const begin = () => {
    on = active = true
    document.documentElement.classList.add('is-dragging')
    if (touch) navigator.vibrate?.(8)
    h.start(x0, y0)
    h.move(x, y)
    const loop = () => { drop.zone?.edge(y); h.move(x, y); frame = requestAnimationFrame(loop) }
    frame = requestAnimationFrame(loop)
  }
  const timer = touch ? setTimeout(begin, 260) : 0
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    x = ev.clientX; y = ev.clientY
    if (on) return
    const far = Math.hypot(x - x0, y - y0)
    if (touch ? far > 8 : far > 4) touch ? stop() : begin()
  }
  const stop = () => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    active = false
    document.documentElement.classList.remove('is-dragging')
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', up)
    removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', key, true)
  }
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return
    const was = on
    stop()
    if (!was) return
    // El clic que sigue a soltar no debe abrir nada.
    const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }
    addEventListener('click', eat, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', eat, { capture: true }), 0)
    h.end(ev.clientX, ev.clientY)
  }
  const cancel = (ev?: Event) => {
    if (ev instanceof PointerEvent && ev.pointerId !== id) return
    const was = on
    stop()
    if (was) h.cancel()
  }
  const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && on) { ev.stopPropagation(); cancel() } }
  addEventListener('pointermove', move)
  addEventListener('pointerup', up)
  addEventListener('pointercancel', cancel)
  addEventListener('keydown', key, true)
}

/** Arrastra una ficha que sigue al dedo hasta soltarla en el calendario. */
export function carry(e: RPointer, o: { label: string; color: string; minutes: number; drop(at: Spot, from: DOMRect): void; mouseOnly?: boolean }) {
  const source = e.currentTarget as HTMLElement
  let chip: HTMLElement | undefined
  let at: Spot | null = null
  const home = () => {
    drop.zone?.hide()
    if (chip) goHome(chip, source, () => { chip!.remove(); source.classList.remove('lifted') })
  }
  track(e, {
    start() {
      chip = document.createElement('div')
      chip.className = `fly c-${o.color}`
      chip.append(Object.assign(document.createElement('b'), { textContent: o.label }))
      document.body.append(chip)
      source.classList.add('lifted')
    },
    move(x, y) {
      chip!.style.transform = `translate(${x + 10}px, ${y + 10}px)`
      const next = drop.zone?.hit(x, y) ?? null
      if (next?.day === at?.day && next?.min === at?.min) return
      at = next
      if (at) drop.zone!.show(at, o.minutes, o.label, o.color)
      else drop.zone?.hide()
    },
    end() {
      if (!at) return home()
      const from = chip!.getBoundingClientRect()
      drop.zone?.hide()
      chip!.remove()
      source.classList.remove('lifted')
      o.drop(at, from)
    },
    cancel: home,
  }, o.mouseOnly)
}
