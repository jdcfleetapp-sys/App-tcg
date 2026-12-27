import type { KeyValueStore } from '../../../../packages/shared/src/platform/platform.ts'

export type MemoryStore = KeyValueStore & {
  /** Carga lo guardado sin avisar de cambios: es lo que ya estaba en el disco. */
  load(entries: readonly (readonly [string, string | null])[]): void
  /** Vacía la memoria y avisa cada clave para que el disco también la borre. */
  clear(): void
}

/**
 * `localStorage` síncrono para el código compartido. Cada cambio se avisa a `onChange` para guardarlo aparte
 * (AsyncStorage es asíncrono); leer nunca espera al disco.
 */
export function createMemoryStore(onChange: (key: string, value: string | null) => void = () => undefined): MemoryStore {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem(key, value) {
      const text = String(value)
      if (data.get(key) === text) return
      data.set(key, text)
      onChange(key, text)
    },
    removeItem(key) {
      if (!data.delete(key)) return
      onChange(key, null)
    },
    load(entries) {
      for (const [key, value] of entries) {
        // Lo que se escribió antes de terminar de leer el disco es más nuevo.
        if (value != null && !data.has(key)) data.set(key, value)
      }
    },
    clear() {
      const keys = [...data.keys()]
      data.clear()
      for (const key of keys) onChange(key, null)
    },
  }
}
