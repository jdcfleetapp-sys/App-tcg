import type { SupabaseClient } from '@supabase/supabase-js'

/** Lo que usan los cachés de `localStorage`. En móvil es una copia en memoria que se guarda en AsyncStorage. */
export type KeyValueStore = {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type Platform = {
  /** Se lee en cada llamada: las pruebas de la web cambian el cliente de `src/lib/supabase`. */
  supabase: () => SupabaseClient
  /** Lo que sobrevive a cerrar la app. */
  storage: () => KeyValueStore | null
  /** Lo que dura mientras la app sigue abierta. */
  session: () => KeyValueStore | null
  /** Origen de `/logos/`: vacío en la web, que los sirve ella misma. */
  logoOrigin: string
  /** Logo propio de un set japonés, si la app lo trae. */
  japaneseLogo: (setId: string) => string | null
}

function browserStore(name: 'localStorage' | 'sessionStorage'): () => KeyValueStore | null {
  return () => {
    try {
      return ((globalThis as Record<string, unknown>)[name] as KeyValueStore | undefined) ?? null
    } catch {
      // El navegador puede bloquear el almacenamiento.
      return null
    }
  }
}

let current: Platform = {
  supabase: () => {
    throw new Error('Falta conectar Supabase con configurePlatform().')
  },
  storage: browserStore('localStorage'),
  session: browserStore('sessionStorage'),
  logoOrigin: '',
  japaneseLogo: () => null,
}

export function configurePlatform(next: Partial<Platform>): void {
  current = { ...current, ...next }
}

export function platform(): Platform {
  return current
}

/** El cliente que conectó la app. Se resuelve al usarlo, no al importar. */
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, key) {
    const client = current.supabase()
    const value: unknown = Reflect.get(client, key, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})
