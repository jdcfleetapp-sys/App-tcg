import { safeGetItem, safeRemoveItem, safeSetItem } from './storage'
import { forgetScanBatch } from '../features/scanner/scanBatch'

const OWNER_KEY = 'app-tcg.dataOwner'
const SIGNED_OUT_KEY = 'app-tcg.signedOutAt'
/** Lo que una persona deja escrito en este navegador: borrador de cambio, notas de sus cartas y búsquedas. */
const PERSONAL_KEYS = ['app-tcg.trade.v1', 'app-tcg.binderCardNotes.v1', 'app-tcg.recentSearches.v1']

function erase(): void {
  for (const key of PERSONAL_KEYS) safeRemoveItem(key)
  forgetScanBatch()
}

/** Al cerrar sesión. La marca avisa a las otras pestañas abiertas para que también limpien su memoria. */
export function erasePersonalData(): void {
  erase()
  safeRemoveItem(OWNER_KEY)
  safeSetItem(SIGNED_OUT_KEY, String(Date.now()))
}

/** Avisa cuando otra pestaña cerró sesión. */
export function onSignedOutElsewhere(run: () => void): () => void {
  function onStorage(event: StorageEvent) {
    if (event.key === SIGNED_OUT_KEY && event.newValue) run()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

/**
 * Una sesión vencida no borra nada, para que la misma persona siga donde iba. Si después entra otra cuenta,
 * lo que dejó la anterior se borra; devuelve true si hubo que hacerlo.
 */
export function claimPersonalData(userId: string): boolean {
  const owner = safeGetItem(OWNER_KEY)
  if (owner === userId) return false
  safeSetItem(OWNER_KEY, userId)
  if (!owner) return false
  erase()
  return true
}
