import { rpc } from './cloud.ts'
import * as idb from './lib/idb.ts'

// La foto de fondo se guarda en el equipo: así aparece al instante y también sin internet.
interface Saved { v: number; image: string }

const toUrl = (blob: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => ok(r.result as string)
  r.onerror = () => no(r.error)
  r.readAsDataURL(blob)
})

export async function uploadPhoto(f: File): Promise<number> {
  const img = await createImageBitmap(f)
  const k = Math.min(1, 2000 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/webp', 0.82))
  const image = await toUrl(blob!), v = Date.now()
  await rpc('set_background', { image })
  await idb.save('photo', { v, image } satisfies Saved)
  return v
}

/** `v` es la versión que dicen los ajustes; si el equipo tiene otra, baja la nueva. */
export async function loadPhoto(v: number): Promise<string | null> {
  const saved = await idb.load<Saved>('photo')
  if (saved?.v === v) return saved.image
  try {
    const image = await rpc<string | null>('get_background')
    if (image) await idb.save('photo', { v, image } satisfies Saved)
    return image
  } catch { return saved?.image ?? null }
}
