import { safeGetItem, safeSetItem } from '../lib/storage.ts'

export type ScanMode = 'card' | 'page'
const MODE_KEY = 'app-tcg.scanMode.v1'

/** El último modo elegido en este dispositivo. */
export function savedScanMode(): ScanMode {
  return safeGetItem(MODE_KEY) === 'page' ? 'page' : 'card'
}

/**
 * El modo que se usa. Mientras el plan se confirma vale el guardado: si no, al recargar una cuenta PRO aparecía en
 * `1 carta`. `scan-card` comprueba el plan antes de leer una página, sin gastar lecturas.
 */
export function activeScanMode(saved: ScanMode, plan: { ready: boolean; pro: boolean }): ScanMode {
  return saved === 'page' && (plan.pro || !plan.ready) ? 'page' : 'card'
}

export function saveScanMode(mode: ScanMode): void {
  safeSetItem(MODE_KEY, mode)
}
