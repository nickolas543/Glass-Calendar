// El paisaje y el vidrio se dibujan una sola vez, cuando cambian el fondo, el color o el tamaño de la ventana.
// Desenfocar en vivo obligaba a la tarjeta gráfica a repetir el trabajo en cada cuadro de cada animación.

const root = document.documentElement
/** Con el desenfoque, un dibujo cuatro veces más chico se ve idéntico. */
const SMALL = 4
let last = '', size = { w: 0, h: 0 }, turn = 0, url = '', done: Promise<unknown> = Promise.resolve()

/** Termina cuando lo que se ve ya corresponde al fondo elegido. */
export const painted = () => done

const makeCanvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) })

async function draw() {
  const box = document.querySelector<HTMLElement>('.backdrop')
  if (!box || !innerWidth || !innerHeight) return
  const css = getComputedStyle(root), { back, mode } = root.dataset
  const src = /url\("(.+?)"\)/.exec(getComputedStyle(box).backgroundImage)?.[1]
  // El teclado del celular achica la pantalla un momento: el paisaje se queda quieto.
  if (innerWidth !== size.w || innerHeight > size.h || innerWidth >= 760) size = { w: innerWidth, h: innerHeight }
  const { w, h } = size, hue = +css.getPropertyValue('--h'), k = +css.getPropertyValue('--k')
  const key = [src, w, h, devicePixelRatio, mode, back === 'nubes' && [hue, k]].join()
  if (key === last) return
  const mine = ++turn
  last = key
  const show = (paper?: HTMLCanvasElement, glass?: string) => {
    if (url) URL.revokeObjectURL(url)
    url = glass ?? ''
    box.replaceChildren(...(paper ? [paper] : []))
    box.toggleAttribute('data-painted', !!paper)
    // Sin dibujo también hace falta un fondo opaco: si no, el degradado del borde se vería en todo el panel.
    if (glass || !src) root.style.setProperty('--glass', glass ? `url(${glass})` : 'var(--scene)')
    else root.style.removeProperty('--glass')
    root.style.setProperty('--gw', `${w}px`)
    root.style.setProperty('--gh', `${h}px`)
  }
  // Los fondos lisos no necesitan desenfoque.
  if (!src) return show()
  try {
    const img = Object.assign(new Image(), { src })
    await img.decode()
    if (mine !== turn) return
    const d = Math.min(devicePixelRatio, 2, 2560 / Math.max(w, h)), fit = Math.max(w / img.naturalWidth, h / img.naturalHeight)
    const iw = img.naturalWidth * fit, ih = img.naturalHeight * fit
    const paper = makeCanvas(w * d, h * d), p = paper.getContext('2d')!
    // El lago toma el color del tema.
    if (back === 'nubes') p.filter = `hue-rotate(${hue - 238}deg) saturate(${0.35 + 0.75 * k})`
    p.imageSmoothingQuality = 'high'
    p.drawImage(img, ((w - iw) / 2) * d, ((h - ih) / 2) * d, iw * d, ih * d)
    if (back === 'foto' && mode === 'dark') { p.filter = 'none'; p.fillStyle = `oklch(.15 .02 ${hue} / .42)`; p.fillRect(0, 0, paper.width, paper.height) }
    const pane = makeCanvas(w / SMALL, h / SMALL), g = pane.getContext('2d')!
    // Primero sin desenfocar: así los bordes no quedan transparentes.
    g.drawImage(paper, 0, 0, pane.width, pane.height)
    g.filter = `blur(${13 / SMALL}px) saturate(1.4)`
    g.drawImage(paper, 0, 0, pane.width, pane.height)
    const blob = await new Promise<Blob | null>((r) => pane.toBlob(r))
    if (!blob || mine !== turn) return
    const glass = URL.createObjectURL(blob)
    await Object.assign(new Image(), { src: glass }).decode()
    if (mine !== turn) return URL.revokeObjectURL(glass)
    show(paper, glass)
  } catch { if (mine === turn) { last = ''; show() } }
}
export const paint = () => (done = draw())

let timer = 0
addEventListener('resize', () => { clearTimeout(timer); timer = window.setTimeout(paint, 120) })
