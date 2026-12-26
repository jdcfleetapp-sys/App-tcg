import { scanErrorMessage } from '../../../../packages/shared/src/scanner/scanClient.ts'

const OFFLINE = 'Sin conexión. Revisa tu internet e inténtalo otra vez.'

/**
 * El mensaje para la pantalla. Los textos del servidor y del código compartido ya vienen en español; los de la
 * red de React Native («Network request failed») no, y nunca se muestran.
 */
export function friendlyError(error: unknown, fallback: string): string {
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'TimeoutError' || name === 'AbortError') return 'La conexión tardó demasiado. Inténtalo otra vez.'
  const message = scanErrorMessage(error, fallback)
  if (error instanceof TypeError || /network request failed|failed to fetch|network error|load failed/i.test(message)) return OFFLINE
  if (/^(TCGdex|TCGCSV|HTTP) \d{3}$/i.test(message)) return 'El catálogo no respondió. Inténtalo otra vez.'
  return message
}
