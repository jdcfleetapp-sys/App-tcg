import Ionicons from '@expo/vector-icons/Ionicons'
import { friendlyAuthError } from '@kardexia/shared'
import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useTheme } from '../theme/useTheme'
import { Button, Notice } from './ui'

/** `Cerrar sesión` de Resumen y Ajustes. `AuthProvider` vacía el perfil en cuanto la sesión termina. */
export function SignOutButton() {
  const { colors } = useTheme()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signOut() {
    setBusy(true)
    setError(null)
    try {
      const { error: authError } = await supabase.auth.signOut()
      if (authError) setError(friendlyAuthError(authError))
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button label="Cerrar sesión" variant="exit" busy={busy} icon={<Ionicons name="log-out-outline" size={18} color={colors.statusDown} />} onPress={() => void signOut()} />
    </>
  )
}
