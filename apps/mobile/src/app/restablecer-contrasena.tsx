import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { MIN_PASSWORD } from '@kardexia/shared'
import { Body, Button, Field, Notice, Screen, Title } from '../components/ui'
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
        if (active) setReady(Boolean(data.session))
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'No pude abrir el enlace de recuperación.')
      }
    })()
    return () => {
      active = false
    }
  }, [url])

  async function save() {
    setBusy(true)
    setError(null)
    const { error: updateError } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateError) setError(updateError.message)
    else router.replace('/')
  }

  return (
    <Screen>
      <Title>Nueva contraseña</Title>
      {!ready && !error ? <Body muted>Abriendo el enlace…</Body> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {ready ? (
        <>
          <Field label="Contraseña nueva" value={password} onChangeText={setPassword} secureTextEntry />
          <Button label="Guardar" busy={busy} onPress={() => void save()} disabled={password.length < MIN_PASSWORD} />
        </>
      ) : null}
    </Screen>
  )
}
