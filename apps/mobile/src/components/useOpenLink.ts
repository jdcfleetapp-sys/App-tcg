import { useState } from 'react'
import { Linking } from 'react-native'

/** Abre un enlace fuera de la app. Si el teléfono no puede abrirlo, deja el aviso en `error`. */
export function useOpenLink(): { open: (url: string) => void; error: string | null } {
  const [error, setError] = useState<string | null>(null)
  function open(url: string) {
    setError(null)
    Linking.openURL(url).catch(() => setError('No pude abrir el enlace. Inténtalo otra vez.'))
  }
  return { open, error }
}
