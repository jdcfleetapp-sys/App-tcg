import './polyfills'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { configurePlatform } from '@kardexia/shared/platform/platform'
import { createMemoryStore } from './memoryStore'
import { supabase } from './supabase'

const PREFIX = 'kx:'
export const WEB_ORIGIN = 'https://kardexia.app'

const persistent = createMemoryStore((key, value) => {
  const stored = PREFIX + key
  void (value == null ? AsyncStorage.removeItem(stored) : AsyncStorage.setItem(stored, value)).catch(() => undefined)
})
/** Dura mientras la app sigue abierta, como `sessionStorage`. */
const session = createMemoryStore()

configurePlatform({
  supabase: () => supabase,
  storage: () => persistent,
  session: () => session,
  logoOrigin: WEB_ORIGIN,
})

/** Vacía cachés en memoria y en AsyncStorage (`kx:`). El tema se puede volver a guardar después. */
export function clearPlatformStores(): void {
  persistent.clear()
  session.clear()
}

let hydrated: Promise<void> | null = null

/** Lee lo guardado en el teléfono (modo de escaneo, tipo de cambio, cachés). Si falla, la app sigue sin caché. */
export function hydrateStorage(): Promise<void> {
  hydrated ??= (async () => {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX))
      const entries = await AsyncStorage.multiGet(keys)
      persistent.load(entries.map(([key, value]) => [key.slice(PREFIX.length), value] as const))
    } catch {
      // Sin almacenamiento todo vive en memoria.
    }
  })()
  return hydrated
}
