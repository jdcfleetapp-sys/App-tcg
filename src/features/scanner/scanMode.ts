import { safeGetItem, safeSetItem } from '../../lib/storage'

export type ScanMode = 'card' | 'page'
const MODE_KEY = 'app-tcg.scanMode.v1'

/** El último modo elegido en este dispositivo. */
export function savedScanMode(): ScanMode {
  return safeGetItem(MODE_KEY) === 'page' ? 'page' : 'card'
}

export function saveScanMode(mode: ScanMode): void {
  safeSetItem(MODE_KEY, mode)
}
