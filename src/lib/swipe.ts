import { useEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { isDragging } from './drag.ts'
import { calm, curve } from './motion.ts'

/**
 * Cambiar de página con el dedo. Las piezas marcadas con `data-slide` siguen el dedo; al soltar, terminan solas.
 * `peek` avisa cuándo hacen falta las páginas vecinas: solo existen mientras se desliza.
 */
export function useSwipe(ref: RefObject<HTMLElement | null>, on: boolean, step: (k: number) => void, peek: (on: boolean) => void) {
  const fn = useRef({ step, peek })
  fn.current = { step, peek }
  useEffect(() => {
    const box = ref.current
    if (!box || !on) return
    let mode: 'off' | 'wait' | 'pan' = 'off', x0 = 0, y0 = 0, base = 0, x = 0, wide = 1
    let trail: [number, number][] = [], running: Animation[] = []
    const parts = () => [...box.querySelectorAll<HTMLElement>('[data-slide]')]
    const place = (px: number) => parts().forEach((p) => { p.style.translate = px ? `${px}px 0` : '' })

    function settle(from: number) {
      place(0)
      const mine = running = calm() || !from ? [] : parts().map((p) => p.animate([{ translate: `${from}px 0` }, { translate: '0 0' }], { duration: 180 + 140 * Math.min(1, Math.abs(from) / wide), easing: curve('--ease-out') }))
      Promise.all(mine.map((a) => a.finished)).then(() => { if (running === mine && mode !== 'pan') { running = []; fn.current.peek(false) } }, () => {})
    }
    function start(e: TouchEvent) {
      if (e.touches.length > 1) { const was = mode; mode = 'off'; if (was !== 'off') settle(x); return }
      if (isDragging()) return
      base = 0
      // Se puede atrapar a medio camino: sigue desde donde está.
      if (running.length) {
        base = parseFloat(getComputedStyle(parts()[0]).translate) || 0
        running.forEach((a) => a.cancel())
        running = []
        place(base)
      }
      mode = 'wait'; x = base; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY
    }
    function move(e: TouchEvent) {
      if (mode === 'off') return
      const { clientX: cx, clientY: cy } = e.touches[0]
      if (mode === 'wait') {
        const dx = Math.abs(cx - x0), dy = Math.abs(cy - y0)
        if (isDragging() || (Math.hypot(dx, dy) > 8 && dx < dy * 1.2)) { mode = 'off'; settle(base); return }
        if (dx < 10) return
        mode = 'pan'; x0 = cx; trail = []
        wide = parts().at(-1)!.getBoundingClientRect().width
        fn.current.peek(true)
      }
      e.preventDefault()
      x = base + cx - x0
      trail.push([e.timeStamp, cx])
      if (trail.length > 6) trail.shift()
      if (!calm()) place(x)
    }
    function end(e: TouchEvent) {
      const was = mode
      mode = 'off'
      if (was === 'off') return
      if (was === 'wait') return settle(base)
      const [t, from] = trail[0], v = e.type === 'touchcancel' ? 0 : (trail.at(-1)![1] - from) / Math.max(1, e.timeStamp - t)
      const far = Math.abs(x) > wide * 0.35 && v * x >= 0, quick = Math.abs(x) > 24 && Math.abs(v) > 0.2 && v * x > 0
      const k = e.type !== 'touchcancel' && (far || quick) ? -Math.sign(x) : 0
      if (k) flushSync(() => fn.current.step(k))
      settle(x + k * wide)
    }
    box.addEventListener('touchstart', start, { passive: true })
    box.addEventListener('touchmove', move, { passive: false })
    box.addEventListener('touchend', end)
    box.addEventListener('touchcancel', end)
    return () => {
      box.removeEventListener('touchstart', start); box.removeEventListener('touchmove', move)
      box.removeEventListener('touchend', end); box.removeEventListener('touchcancel', end)
      place(0)
    }
  }, [ref, on])
}
