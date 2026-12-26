import { friendlyAuthError, MIN_PASSWORD } from '@kardexia/shared'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native'
import { signInWithGoogle } from '../auth/googleAuth'
import { Button, Field, Notice, Screen, TextLink, Title } from '../components/ui'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { space } from '../theme/tokens'

type AuthMode = 'signin' | 'signup' | 'recover'

/** Mismos textos que `src/components/AuthModal.tsx` en la web. */
const COPY: Record<AuthMode, { title: string; lead: string; submit: string }> = {
  signin: { title: 'Iniciar sesión', lead: 'Entra para guardar carpetas, cambios y publicaciones.', submit: 'Iniciar sesión' },
  signup: { title: 'Crear cuenta', lead: 'Entra para guardar carpetas, cambios y publicaciones.', submit: 'Crear cuenta' },
  recover: {
    title: 'Recuperar contraseña',
    lead: 'Escribe el correo de tu cuenta y te enviamos un enlace para crear una contraseña nueva.',
    submit: 'Enviar enlace',
  },
}

/** Los enlaces de los correos abren la web: ahí se confirma la cuenta y se crea la contraseña nueva. */
const WEB_APP_URL = 'https://kardexia.app'
const RECOVERY_PATH = '/restablecer-contrasena'

export default function AccessScreen() {
  const router = useRouter()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(supabaseConfigError)
  const [notice, setNotice] = useState<string | null>(null)
  const [loadingEmail, setLoadingEmail] = useState(false)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const busy = loadingEmail || loadingGoogle

  function changeMode(next: AuthMode) {
    setMode(next)
    setPassword('')
    setError(supabaseConfigError)
    setNotice(null)
  }

  function close() {
    if (router.canGoBack()) router.back()
    else router.replace('/')
  }

  async function submit() {
    if (supabaseConfigError) return
    setLoadingEmail(true)
    setError(null)
    setNotice(null)
    const trimmed = email.trim()
    try {
      if (mode === 'recover') {
        const nativeApp = Application.applicationId === 'app.kardexia.mobile'
        const { error: authError } = await supabase.auth.resetPasswordForEmail(trimmed, {
          redirectTo: nativeApp ? 'kardexia://restablecer-contrasena' : `${WEB_APP_URL}${RECOVERY_PATH}`,
        })
        // No dice si la cuenta existe: cualquiera podría probar correos ajenos.
        if (authError) setError(friendlyAuthError(authError))
        else setNotice(`Si ${trimmed} tiene cuenta, en unos minutos recibirá un enlace. Revisa también la carpeta de spam.`)
        return
      }
      if (mode === 'signin') {
        // Con la sesión abierta, `Stack.Protected` en `_layout.tsx` regresa solo a las pestañas.
        const { error: authError } = await supabase.auth.signInWithPassword({ email: trimmed, password })
        if (authError) setError(friendlyAuthError(authError))
        return
      }
      const { data, error: authError } = await supabase.auth.signUp({
        email: trimmed,
        password,
        options: { emailRedirectTo: WEB_APP_URL },
      })
      if (authError) {
        setError(friendlyAuthError(authError))
        return
      }
      if (!data.session) {
        setNotice('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.')
        setMode('signin')
      }
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setLoadingEmail(false)
    }
  }

  async function google() {
    if (supabaseConfigError) return
    setLoadingGoogle(true)
    setError(null)
    setNotice(null)
    try {
      const result = await signInWithGoogle()
      if (!result.ok) setError(result.message)
    } catch (reason) {
      setError(friendlyAuthError(reason, 'Google'))
    } finally {
      setLoadingGoogle(false)
    }
  }

  const needsPassword = mode !== 'recover'
  const ready = email.trim().length > 0 && (!needsPassword || password.length >= (mode === 'signup' ? MIN_PASSWORD : 1))

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <Screen>
        <Title lead={COPY[mode].lead}>{COPY[mode].title}</Title>
        <View style={styles.form}>
          <Field
            label="Correo"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            placeholder="tu@correo.com"
          />
          {needsPassword ? (
            <Field
              label="Contraseña"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              placeholder={mode === 'signup' ? `Al menos ${MIN_PASSWORD} caracteres` : undefined}
            />
          ) : null}
          {mode === 'signin' ? <TextLink label="¿Olvidaste tu contraseña?" onPress={() => changeMode('recover')} /> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
          {notice ? <Notice tone="ok">{notice}</Notice> : null}
          <Button
            label={loadingEmail ? 'Espera…' : mode === 'recover' && notice ? 'Enviar otra vez' : COPY[mode].submit}
            busy={loadingEmail}
            disabled={!ready || busy || Boolean(supabaseConfigError)}
            onPress={submit}
          />
          {mode === 'recover' ? null : (
            <Button
              label="Continuar con Google"
              variant="ghost"
              busy={loadingGoogle}
              disabled={busy || Boolean(supabaseConfigError)}
              onPress={() => void google()}
            />
          )}
          <TextLink
            label={mode === 'signin' ? '¿No tienes cuenta? Crear cuenta' : mode === 'signup' ? '¿Ya tienes cuenta? Iniciar sesión' : 'Volver a iniciar sesión'}
            onPress={() => changeMode(mode === 'signin' ? 'signup' : 'signin')}
          />
        </View>
        <Button label="Seguir explorando" variant="ghost" onPress={close} />
      </Screen>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  form: { gap: space.md },
})
