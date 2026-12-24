/**
 * Los recortes de «Tu foto» mientras dura el lote. Una URL `blob:` muere al recargar, y el teléfono recarga la
 * pestaña cuando le falta memoria o al volver de iniciar sesión: por eso la foto se guarda también en IndexedDB,
 * solo en este dispositivo, hasta que la carta sale del lote.
 */
const DB_NAME = 'kardexia-scan'
const STORE = 'photos'
const live = new Map<string, string>()

export function keepPhoto(id: string, photo: Blob): string {
  const url = URL.createObjectURL(photo)
  live.set(id, url)
  void run('readwrite', (store) => store.put(photo, id)).catch(() => undefined)
  return url
}

/** La URL que sigue viva en esta pestaña, aunque la pantalla se haya cerrado y vuelto a abrir. */
export function livePhoto(id: string): string | null {
  return live.get(id) ?? null
}

/** Recupera las fotos que perdieron su URL. Las que ya no están simplemente no vuelven. */
export async function recallPhotos(ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  await Promise.all(
    ids.map(async (id) => {
      const known = live.get(id)
      if (known) return void found.set(id, known)
      const photo = await run<unknown>('readonly', (store) => store.get(id)).catch(() => null)
      if (!(photo instanceof Blob)) return
      const url = live.get(id) ?? URL.createObjectURL(photo)
      live.set(id, url)
      found.set(id, url)
    }),
  )
  return found
}

export function dropPhoto(id: string): void {
  const url = live.get(id)
  if (url) URL.revokeObjectURL(url)
  live.delete(id)
  void run('readwrite', (store) => store.delete(id)).catch(() => undefined)
}

/** Borra lo que quedó de lotes anteriores. */
export async function keepOnlyPhotos(ids: string[]): Promise<void> {
  const wanted = new Set(ids)
  for (const id of [...live.keys()]) if (!wanted.has(id)) dropPhoto(id)
  const saved = await run<IDBValidKey[]>('readonly', (store) => store.getAllKeys()).catch(() => [])
  for (const id of saved) if (typeof id === 'string' && !wanted.has(id) && !live.has(id)) dropPhoto(id)
}

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('Sin IndexedDB'))
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'))
  }).catch((error) => {
    opening = null
    throw error
  })
  return opening
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const request = action(db.transaction(STORE, mode).objectStore(STORE))
    request.onsuccess = () => resolve(request.result as T)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'))
  })
}
