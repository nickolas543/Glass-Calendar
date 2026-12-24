// Una sola entrada en IndexedDB con la última copia de todo: abrir la app no espera a la red.
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('glass', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
let db: Promise<IDBDatabase> | undefined
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const d = await (db ??= open())
    return await new Promise<T>((ok, no) => {
      const r = f(d.transaction('kv', mode).objectStore('kv'))
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
  } catch { return undefined } // navegación privada: la app funciona igual, solo sin copia local
}
export const load = <T>(k: string) => run<T>('readonly', (s) => s.get(k))
export const save = (k: string, v: unknown) => run('readwrite', (s) => s.put(v, k))
export const clear = () => run('readwrite', (s) => s.clear())
