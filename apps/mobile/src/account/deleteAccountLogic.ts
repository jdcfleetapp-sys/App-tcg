export const DELETE_WORD = 'ELIMINAR'

export function deleteConfirmReady(word: string): boolean {
  return word.trim().toUpperCase() === DELETE_WORD
}

export type LocalAccountClear = {
  asyncKeys: () => Promise<readonly string[]>
  removeAsyncKeys: (keys: readonly string[]) => Promise<void>
  removeSecureSession: () => Promise<void>
  clearMemory: () => void
  logOutPurchases: () => Promise<void>
}

/** Borra caché local, sesión en el llavero y la identidad de RevenueCat. */
export async function clearLocalAccount(deps: LocalAccountClear): Promise<void> {
  deps.clearMemory()
  const keys = (await deps.asyncKeys()).filter((key) => key.startsWith('kx:') || key.startsWith('sb-'))
  if (keys.length > 0) await deps.removeAsyncKeys(keys)
  await deps.removeSecureSession()
  await deps.logOutPurchases()
}
