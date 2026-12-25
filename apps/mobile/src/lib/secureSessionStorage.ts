import * as SecureStore from 'expo-secure-store'

/**
 * Sesión de Supabase en el llavero del sistema (Keychain / Keystore), nunca en texto plano.
 * Algunas versiones de iOS rechazan valores de más de ~2048 bytes y una sesión los pasa, así que se guarda en partes.
 * 600 unidades UTF-16 nunca pasan de 1800 bytes en UTF-8.
 */
const CHUNK = 600
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }

/** SecureStore solo acepta letras, números, `.`, `-` y `_`. */
function safeKey(key: string): string {
  return key.replace(/[^\w.-]/g, '_')
}

function split(value: string): string[] {
  const parts: string[] = []
  let start = 0
  while (start < value.length) {
    let end = Math.min(start + CHUNK, value.length)
    // No partir un emoji u otro carácter de dos unidades.
    const last = value.charCodeAt(end - 1)
    if (end < value.length && last >= 0xd800 && last <= 0xdbff) end -= 1
    parts.push(value.slice(start, end))
    start = end
  }
  return parts
}

async function countOf(key: string): Promise<number> {
  const stored = await SecureStore.getItemAsync(`${key}.n`, OPTIONS)
  const count = Number(stored)
  return Number.isInteger(count) && count > 0 ? count : 0
}

async function removeFrom(key: string, from: number, to: number): Promise<void> {
  for (let index = from; index < to; index += 1) await SecureStore.deleteItemAsync(`${key}.${index}`, OPTIONS)
}

export const secureSessionStorage = {
  async getItem(name: string): Promise<string | null> {
    const key = safeKey(name)
    const count = await countOf(key)
    if (count === 0) return null
    const parts = await Promise.all(Array.from({ length: count }, (_, index) => SecureStore.getItemAsync(`${key}.${index}`, OPTIONS)))
    // Si falta una parte, la sesión no sirve: mejor pedir iniciar sesión otra vez.
    return parts.every((part): part is string => typeof part === 'string') ? parts.join('') : null
  },

  async setItem(name: string, value: string): Promise<void> {
    const key = safeKey(name)
    const previous = await countOf(key)
    const parts = split(value)
    for (const [index, part] of parts.entries()) await SecureStore.setItemAsync(`${key}.${index}`, part, OPTIONS)
    await SecureStore.setItemAsync(`${key}.n`, String(parts.length), OPTIONS)
    await removeFrom(key, parts.length, previous)
  },

  async removeItem(name: string): Promise<void> {
    const key = safeKey(name)
    const count = await countOf(key)
    await SecureStore.deleteItemAsync(`${key}.n`, OPTIONS)
    await removeFrom(key, 0, count)
  },
}
