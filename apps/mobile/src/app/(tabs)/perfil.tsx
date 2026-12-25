import { friendlyAuthError } from '@kardexia/shared'
import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Button, Card, Notice, Screen, Title } from '../../components/ui'
import { supabase, supabaseConfigError } from '../../lib/supabase'

export default function ProfileScreen() {
  const { session, loading } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signOut() {
    setBusy(true)
    setError(null)
    const { error: authError } = await supabase.auth.signOut()
    if (authError) setError(friendlyAuthError(authError))
    setBusy(false)
  }

  return (
    <Screen>
      <Title>Perfil</Title>
      {supabaseConfigError ? <Notice tone="error">{supabaseConfigError}</Notice> : null}
      {loading ? <Body muted>Revisando tu sesión…</Body> : null}
      {!loading && !session ? <SignInPrompt lead="Entra para guardar carpetas, cambios y publicaciones." /> : null}
      {session ? (
        <Card>
          <Body muted>Sesión iniciada como</Body>
          <Body>{session.user.email ?? 'Cuenta sin correo'}</Body>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Button label="Cerrar sesión" variant="ghost" busy={busy} onPress={signOut} />
        </Card>
      ) : null}
    </Screen>
  )
}
