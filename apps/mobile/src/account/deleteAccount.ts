import AsyncStorage from '@react-native-async-storage/async-storage'
import { normalizeSupabaseUrl } from '../lib/publicEnv'
import { clearPlatformStores } from '../lib/platform'
import { logOutPurchases } from '../lib/purchases'
import { secureSessionStorage } from '../lib/secureSessionStorage'
import { supabase } from '../lib/supabase'
import { clearLocalAccount, DELETE_WORD } from './deleteAccountLogic'

const TIMEOUT_MS = 60_000
const DELETED_NOTICE = 'Tu cuenta y sus datos se eliminaron.'

let deletedNotice: string | null = null

export function peekAccountDeletedNotice(): string | null {
  return deletedNotice
}

export function clearAccountDeletedNotice(): void {
  deletedNotice = null
}

function sessionStorageKey(): string | null {
  try {
    const host = new URL(normalizeSupabaseUrl(process.env.EXPO_PUBLIC_SUPABASE_URL)).hostname
    const ref = host.split('.')[0]
    return ref ? `sb-${ref}-auth-token` : null
  } catch {
    return null
  }
}

async function failureText(error: unknown): Promise<string> {
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    if (typeof body?.error === 'string') return body.error
  }
  return 'No pude eliminar la cuenta. Revisa tu conexión e inténtalo otra vez.'
}

/** Llama a `delete-account`, limpia el teléfono y deja el aviso para Iniciar sesión. */
export async function deleteMyAccount(): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-account', {
    body: { confirm: DELETE_WORD },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (error) throw new Error(await failureText(error))

  await clearLocalAccount({
    asyncKeys: () => AsyncStorage.getAllKeys(),
    removeAsyncKeys: (keys) => AsyncStorage.multiRemove([...keys]),
    removeSecureSession: async () => {
      const key = sessionStorageKey()
      if (key) await secureSessionStorage.removeItem(key)
    },
    clearMemory: clearPlatformStores,
    logOutPurchases,
  })
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  deletedNotice = DELETED_NOTICE
}
