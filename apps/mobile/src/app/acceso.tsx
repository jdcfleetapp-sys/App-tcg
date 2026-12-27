import { friendlyAuthError, MIN_PASSWORD } from '@kardexia/shared'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { clearAccountDeletedNotice, peekAccountDeletedNotice } from '../account/deleteAccount'
import { appleSignInAvailable, signInWithApple } from '../auth/appleAuth'
import { signInWithGoogle } from '../auth/googleAuth'
import { AppleMark, GoogleMark } from '../components/BrandMarks'
import { Button, Field, Notice, Screen, TextLink, Title } from '../components/ui'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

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
  const { scheme } = useTheme()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(supabaseConfigError)
  const [notice, setNotice] = useState<string | null>(() => peekAccountDeletedNotice())
  const [loadingEmail, setLoadingEmail] = useState(false)
  const [loadingGoogle, setLoadingGoogle] = useState(false)
  const [loadingApple, setLoadingApple] = useState(false)
  const [appleReady, setAppleReady] = useState(false)
  const busy = loadingEmail || loadingGoogle || loadingApple

  useEffect(() => {
    clearAccountDeletedNotice()
    void appleSignInAvailable().then(setAppleReady)
  }, [])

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

  async function apple() {
    if (supabaseConfigError) return
    setLoadingApple(true)
    setError(null)
    setNotice(null)
    try {
      const result = await signInWithApple()
      if (!result.ok && !result.cancelled) setError(result.message)
    } catch (reason) {
      setError(friendlyAuthError(reason, 'Apple'))
    } finally {
      setLoadingApple(false)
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
              icon={<GoogleMark />}
              busy={loadingGoogle}
              disabled={busy || Boolean(supabaseConfigError)}
              onPress={() => void google()}
            />
          )}
          {mode !== 'recover' && appleReady ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Continuar con Apple"
              accessibilityState={{ disabled: busy || Boolean(supabaseConfigError), busy: loadingApple }}
              disabled={busy || Boolean(supabaseConfigError)}
              onPress={() => void apple()}
              style={({ pressed }) => [
                styles.apple,
                scheme === 'dark' ? styles.appleDark : styles.appleLight,
                { opacity: busy || supabaseConfigError ? 0.55 : pressed ? 0.85 : 1 },
              ]}
            >
              {loadingApple ? (
                <ActivityIndicator color={scheme === 'dark' ? '#000000' : '#FFFFFF'} />
              ) : (
                <AppleMark color={scheme === 'dark' ? '#000000' : '#FFFFFF'} />
              )}
              <Text style={[type.label, { color: scheme === 'dark' ? '#000000' : '#FFFFFF' }]}>Continuar con Apple</Text>
            </Pressable>
          ) : null}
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
  apple: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.xl,
  },
  appleLight: { backgroundColor: '#000000' },
  appleDark: { backgroundColor: '#FFFFFF' },
})
