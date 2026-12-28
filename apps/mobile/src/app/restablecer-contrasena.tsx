import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { friendlyAuthError, MIN_PASSWORD } from '@kardexia/shared'
import { BackLink, Body, Button, Field, Notice, Screen, Title } from '../components/ui'
import { supabase } from '../lib/supabase'

/** Recibe `kardexia://restablecer-contrasena` y deja crear una contraseña nueva. */
export default function ResetPasswordScreen() {
  const router = useRouter()
  const url = Linking.useLinkingURL()
  const [password, setPassword] = useState('')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        if (url) {
          const parsed = new URL(url.replace('kardexia://', 'https://kardexia.app/'))
          const code = parsed.searchParams.get('code')
          if (code) {
            const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
            if (exchangeError) throw exchangeError
          }
        }
        const { data } = await supabase.auth.getSession()
        if (!active) return
        setReady(Boolean(data.session))
        // Sin sesión el enlace no sirvió: antes se quedaba en «Abriendo el enlace…» para siempre.
        setError(data.session ? null : 'El enlace ya no es válido. Pide uno nuevo.')
      } catch (reason) {
        if (active) setError(friendlyAuthError(reason))
      }
    })()
    return () => {
      active = false
    }
  }, [url])

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) setError(friendlyAuthError(updateError))
      else router.replace('/')
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <BackLink />
      <Title>Nueva contraseña</Title>
      {!ready && !error ? <Body muted>Abriendo el enlace…</Body> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {error && !ready ? <Button label="Pedir otro enlace" onPress={() => router.replace('/acceso?mode=recover')} /> : null}
      {ready ? (
        <>
          <Field label="Contraseña nueva" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" placeholder={`Al menos ${MIN_PASSWORD} caracteres`} />
          <Button label="Guardar" busy={busy} onPress={() => void save()} disabled={password.length < MIN_PASSWORD} />
        </>
      ) : null}
    </Screen>
  )
}
