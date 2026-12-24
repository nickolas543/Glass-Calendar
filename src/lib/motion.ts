// Movimiento con lo que ya trae el navegador (WAAPI), sin librerías. Las curvas viven en styles.css.
import { flushSync } from 'react-dom'
import { painted } from '../backdrop.ts'

const root = document.documentElement
const still = matchMedia('(prefers-reduced-motion: reduce)')
const memo: Record<string, string> = {}
export const curve = (name: '--ease-out' | '--ease-in-out' | '--spring') => (memo[name] ??= getComputedStyle(root).getPropertyValue(name).trim() || 'ease-out')

/** Se guarda en cada dispositivo. "auto" hace caso a lo que diga el sistema. */
export type Motion = 'auto' | 'full' | 'less'
export const getMotion = () => (localStorage.getItem('motion') as Motion | null) ?? 'auto'
const apply = () => { const m = getMotion(); root.toggleAttribute('data-calm', m === 'less' || (m === 'auto' && still.matches)) }
/** El sistema tiene las animaciones apagadas y la persona aún no eligió nada en la app. */
export const hushed = () => getMotion() === 'auto' && still.matches
export function setMotion(m: Motion) { localStorage.setItem('motion', m); apply() }
still.addEventListener('change', apply)
apply()

/** La persona pidió menos movimiento: se cambia desplazamiento por opacidad. */
export const calm = () => 'calm' in root.dataset
/** Lo que se hace con el teclado responde al instante, sin animación. */
export const byKeys = () => 'keys' in root.dataset
addEventListener('keydown', (e) => { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) root.dataset.keys = '' }, true)
addEventListener('pointerdown', () => { delete root.dataset.keys }, true)

/**
 * Cómo está el elemento ahora. Toda animación debe decir de dónde sale y a dónde llega: si un extremo queda vacío ({}),
 * el navegador no la pasa a la tarjeta gráfica, redibuja el contenido en cada cuadro y se traba.
 */
function rest(el: Element) {
  const { opacity, transform } = getComputedStyle(el)
  return { opacity, transform }
}

/**
 * Anima con estilos fijos mientras dura. El punto de origen y el orden van aquí y no en los cuadros:
 * dentro de los cuadros, el navegador deja de usar la tarjeta gráfica y redibuja el contenido cada vez.
 */
function play(el: HTMLElement, fixed: Partial<Pick<CSSStyleDeclaration, 'transformOrigin' | 'zIndex'>>, frames: Keyframe[], options: KeyframeAnimationOptions) {
  el.getAnimations().forEach((a) => a.id === 'play' && a.cancel())
  Object.assign(el.style, fixed)
  const a = el.animate(frames, { ...options, id: 'play' })
  a.onfinish = a.oncancel = () => { for (const k in fixed) el.style[k as 'zIndex'] = '' }
}

// Dónde se tocó por última vez: de ahí se abre lo que se acerca.
let touch = { x: 0, y: 0 }
addEventListener('pointerdown', (e) => { touch = { x: e.clientX, y: e.clientY } }, true)

/** De mes a día se acerca hacia donde se tocó; de día a mes se aleja. */
export function zoom(box: HTMLElement, closer: boolean) {
  const el = box.firstElementChild as HTMLElement, r = box.getBoundingClientRect()
  const inside = touch.x > r.left && touch.x < r.right && touch.y > r.top && touch.y < r.bottom
  const transformOrigin = inside ? `${touch.x - r.left}px ${touch.y - r.top}px` : '50% 30%'
  play(el, { transformOrigin }, [{ opacity: 0, ...(!calm() && { transform: `scale(${closer ? 0.94 : 1.05})` }) }, { opacity: 1, transform: 'none' }], { duration: calm() ? 150 : 260, easing: curve('--ease-out') })
}

/** Las piezas de una pantalla suben a su sitio, una apenas después de la otra. Nunca bloquea: ya se puede tocar. */
export function enter(parts: Iterable<Element>, { rise = 12, step = 40, delay = 0 } = {}) {
  ;[...parts].slice(0, 8).forEach((el, i) => el.animate(
    [{ opacity: 0, ...(!calm() && { transform: `translateY(${rise}px) scale(.985)` }) }, { opacity: 1, transform: 'none' }],
    { duration: calm() ? 180 : 380, delay: calm() ? 0 : delay + i * step, easing: curve('--ease-out'), fill: 'backwards' }))
}

const placed = (id: string) => document.querySelectorAll<HTMLElement>(`[data-land="${CSS.escape(id)}"]`)
/** Algo nuevo brota en su lugar. Si lo puso o lo cambió la otra persona, además brilla un momento para que se note. */
export function arrive(id: string, theirs = false) {
  requestAnimationFrame(() => {
    for (const el of placed(id)) {
      if (!calm()) el.animate([{ opacity: 0, transform: theirs ? 'scale(.96)' : 'scale(.82)' }, { opacity: 1, offset: 0.25 }, { opacity: 1, transform: 'none' }], { id: 'arrive', duration: 520, easing: curve('--spring') })
      if (theirs) {
        // El brillo ya está dibujado y solo se apaga: animar la sombra obligaría a redibujarla en cada cuadro.
        const glow = document.createElement('span'), gone = () => glow.remove()
        glow.className = 'glow'
        glow.style.cssText = `left:${el.offsetLeft}px;top:${el.offsetTop}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px;--glow:${getComputedStyle(el).getPropertyValue('--edot')}`
        el.parentElement!.append(glow)
        glow.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1600, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone)
      }
    }
  })
}
/** Lo que se borra se encoge donde estaba, en vez de desaparecer de golpe. */
export function vanish(id: string) {
  if (byKeys()) return
  for (const el of placed(id)) {
    const ghost = el.cloneNode(true) as HTMLElement, gone = () => ghost.remove()
    ghost.removeAttribute('data-land')
    ghost.removeAttribute('data-key')
    ghost.inert = true
    el.parentElement!.append(ghost)
    ghost.animate([rest(ghost), { opacity: 0, ...(!calm() && { transform: 'scale(.86)' }) }], { duration: 200, easing: curve('--ease-out'), fill: 'forwards' }).finished.then(gone, gone)
  }
}
/** Un gesto corto sobre algo que se acaba de elegir. */
export function bounce(el: Element | null) {
  if (el && !calm() && !byKeys()) el.animate([{ transform: 'scale(.7) rotate(-10deg)' }, { transform: 'none' }], { duration: 560, easing: curve('--spring') })
}

/** Cambio de día, semana o mes: un desliz mínimo que dice hacia dónde se fue. */
export function slide(box: HTMLElement, dir: number) {
  for (const el of box.querySelectorAll<HTMLElement>('[data-slide]')) {
    el.getAnimations().forEach((a) => a.id === 'slide' && a.cancel())
    el.animate([{ opacity: 0.35, ...(!calm() && { transform: `translateX(${dir * 22}px)` }) }, rest(el)], { id: 'slide', duration: 220, easing: curve('--ease-out') })
  }
}

/** Cambiar el fondo o el color de toda la app: lo de antes se funde con lo nuevo. */
export function crossfade(change: () => void) {
  if (!document.startViewTransition || byKeys()) return change()
  const t = document.startViewTransition(async () => {
    flushSync(change)
    // El paisaje nuevo tiene que estar listo antes de aparecer; si tarda, no se espera más.
    await Promise.race([painted(), new Promise((r) => setTimeout(r, 500))])
  })
  t.ready.catch(() => {})
}

/** La pieza elegida de un selector viaja desde donde estaba, aunque la interrumpan a medio camino. */
export function glide(el: HTMLElement, from: DOMRect) {
  const to = el.getBoundingClientRect()
  if (calm() || !to.width || Math.abs(from.top - to.top) > 4) return
  play(el, { transformOrigin: '0 0' }, [{ transform: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})` }, { transform: 'none' }], { duration: 220, easing: curve('--ease-in-out') })
}

/** Lo que se suelta cae en su sitio desde donde estaba la mano. El título sirve cuando el evento se repite y nace con otro id. */
export function land(from: DOMRect, id: string, title?: string) {
  requestAnimationFrame(() => {
    const cx = from.left + from.width / 2, cy = from.top + from.height / 2
    const far = (el: Element) => { const r = el.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) }
    const el = [...document.querySelectorAll<HTMLElement>('[data-land]')].filter((e) => e.dataset.land === id || (title && e.textContent!.includes(title))).sort((a, b) => far(a) - far(b))[0]
    if (!el) return
    el.getAnimations().forEach((a) => a.id === 'arrive' && a.cancel())
    if (calm()) { el.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 200, easing: 'ease' }); return }
    const to = el.getBoundingClientRect()
    play(el, { transformOrigin: '0 0', zIndex: '4' }, [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(1.04)` }, { transform: 'none' }], { duration: 500, easing: curve('--spring') })
  })
}

/** Si se suelta fuera o se cancela, vuelve a donde estaba. */
export function goHome(el: HTMLElement, source: HTMLElement, done: () => void) {
  if (calm() || !source.isConnected) return done()
  const s = source.getBoundingClientRect(), c = el.getBoundingClientRect(), t = { duration: 250, easing: curve('--ease-out') }
  const at = getComputedStyle(el).transform, base = at === 'none' ? '' : at
  el.animate([{ opacity: 1, transform: `translate(0px, 0px) ${base}` }, { opacity: 0.4, transform: `translate(${s.left - c.left}px, ${s.top - c.top}px) ${base}` }], t).finished.then(done, done)
}

/**
 * Mantiene viva una lista que cambia. Cada fila lleva `data-flip="grupo:id"`.
 * - Agregar, quitar o soltar en el calendario: la lista cierra o abre el hueco en el mismo instante.
 * - Marcar: primero se dibuja la palomita y después la fila baja.
 * Cada fila parte de donde se ve en ese momento, así nada salta si se interrumpe.
 */
export function makeFlip() {
  type Spot = { y: number; x: number; w: number; el: HTMLElement }
  let seen = new Map<string, Spot>(), scope = ''
  const bare = (key: string) => key.slice(key.indexOf(':') + 1)
  return (box: HTMLElement, key: string) => {
    const now = new Map<string, Spot>()
    for (const el of box.querySelectorAll<HTMLElement>('[data-flip]')) now.set(el.dataset.flip!, { y: el.offsetTop, x: el.offsetLeft, w: el.offsetWidth, el })
    if (key === scope && !byKeys()) {
      const before = new Set([...seen.keys()].map(bare)), after = new Set([...now.keys()].map(bare))
      const reorder = seen.size === now.size && [...now.keys()].every((k) => seen.has(k))
      const quick = { duration: 240, easing: curve('--ease-out') }
      const shift: KeyframeAnimationOptions = { id: 'flip', ...(reorder ? { duration: 260, delay: 180, fill: 'backwards', easing: curve('--ease-in-out') } : quick) }
      for (const [k, s] of now) {
        const was = seen.get(k)
        // Lo que solo cambió de día se funde en su sitio: la atención está en el calendario.
        if (!was) s.el.animate([{ opacity: 0, ...(!calm() && !before.has(bare(k)) && { transform: 'translateY(-8px)' }) }, rest(s.el)], quick)
        else if (was.y !== s.y && !calm()) {
          const from = was.y - s.y + new DOMMatrix(getComputedStyle(s.el).transform).m42
          s.el.getAnimations().forEach((a) => a.id === 'flip' && a.cancel())
          s.el.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(0)' }], shift)
        }
      }
      for (const [k, s] of seen) {
        if (now.has(k) || after.has(bare(k))) continue
        // Lo que se va deja de ocupar lugar ya; una copia se desvanece mientras las demás cierran el hueco.
        const ghost = s.el.cloneNode(true) as HTMLElement
        ghost.removeAttribute('data-flip')
        ghost.inert = true
        ghost.style.cssText = `position:absolute;margin:0;top:${s.y}px;left:${s.x}px;width:${s.w}px`
        box.append(ghost)
        const gone = () => ghost.remove()
        ghost.animate([rest(ghost), { opacity: 0, ...(!calm() && { transform: 'scale(.97)' }) }], { duration: 160, easing: curve('--ease-out'), fill: 'forwards' }).finished.then(gone, gone)
      }
    }
    seen = now; scope = key
  }
}

/** Lo que tarda el anillo en verse cerrado. Las chispas y el mensaje caen justo ahí. */
export const RING_CLOSED = 360

/** Chispas o corazones que salen de un punto. Solo para momentos que pasan pocas veces. */
export function burst(x: number, y: number, { hearts = false, n = 14, far = 1, delay = 0 } = {}) {
  if (calm()) return () => {}
  const box = document.createElement('div')
  box.className = 'sparks'
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText = `left:${x}px;top:${y}px`
  const colors = ['sky', 'pink', 'butter', 'sage', 'lilac', 'peach'], loves = ['💙', '💗', '💛', '💜']
  const all = Array.from({ length: n }, (_, i) => {
    const s = document.createElement('i'), a = (i / n) * Math.PI * 2 + (i % 3) * 0.12, d = (36 + (i % 4) * 10) * far
    if (hearts) { s.className = 'love'; s.textContent = loves[i % 4]! } else s.className = `c-${colors[i % 6]}`
    box.append(s)
    return s.animate([
      { opacity: 1, transform: `translate(${Math.cos(a) * 16}px, ${Math.sin(a) * 16}px) scale(${hearts ? 0.4 : 1})` }, { opacity: 1, offset: 0.7 },
      { opacity: 0, transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + (hearts ? -26 : 8)}px) scale(${hearts ? 1 : 0.6})` },
    ], { duration: hearts ? 1300 : 750, delay: delay + (i % 5) * (hearts ? 60 : 18), easing: curve('--ease-out'), fill: 'both' })
  })
  document.body.append(box)
  void Promise.allSettled(all.map((x) => x.finished)).then(() => box.remove())
  return () => all.forEach((x) => x.cancel())
}
export function burstAt(el: Element, o?: Parameters<typeof burst>[2]) {
  const r = el.getBoundingClientRect()
  return burst(r.left + r.width / 2, r.top + r.height / 2, o)
}

/** Toda la semana lista: pasa muy pocas veces, así que puede lucirse. Devuelve cómo detenerlo. */
export function celebrate(ring: Element) {
  const pop = ring.animate([{ transform: 'rotate(-90deg) scale(1.22)' }, { transform: 'rotate(-90deg)' }], { duration: 500, delay: RING_CLOSED, easing: curve('--spring') })
  const stop = burstAt(ring, { delay: RING_CLOSED })
  return () => { pop.cancel(); stop() }
}
