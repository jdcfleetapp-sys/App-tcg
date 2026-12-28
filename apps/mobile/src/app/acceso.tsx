import { friendlyAuthError, MIN_PASSWORD } from '@kardexia/shared'
import {
  accessFormError,
  accessFormFilled,
  accessModeFrom,
  ACCESS_TABS,
  ACCOUNT_EXISTS,
  CONFIRM_EMAIL,
  signUpOutcome,
  switchAccessLabel,
  switchAccessMode,
  type AccessMode,
} from '@kardexia/shared/auth/accessMode'
import * as Application from 'expo-application'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { clearAccountDeletedNotice, peekAccountDeletedNotice } from '../account/deleteAccount'
import { appleSignInAvailable, signInWithApple } from '../auth/appleAuth'
import { signInWithGoogle } from '../auth/googleAuth'
import { AppleMark, GoogleMark } from '../components/BrandMarks'
import { BackLink, Button, Field, KeyboardSpace, Notice, SHEET_SCROLL, TextLink, Title } from '../components/ui'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { Segmented } from '../scanner/parts'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/** Mismos textos que `src/components/AuthModal.tsx` en la web. */
const COPY: Record<AccessMode, { title: string; lead: string; submit: string }> = {
  signin: { title: 'Iniciar sesión', lead: 'Entra para guardar carpetas, cambios y publicaciones.', submit: 'Iniciar sesión' },
  signup: { title: 'Crear cuenta', lead: 'Es gratis. Guarda carpetas, cambios y publicaciones.', submit: 'Crear cuenta' },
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
  const params = useLocalSearchParams<{ mode?: string }>()
  const { colors, scheme } = useTheme()
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null)
  const [mode, setMode] = useState<AccessMode>(() => accessModeFrom(params.mode))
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

  function changeMode(next: AccessMode) {
    if (busy || next === mode) return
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
    if (supabaseConfigError || busy) return
    setNotice(null)
    const problem = accessFormError(mode, email, password)
    setError(problem)
    if (problem) return
    Keyboard.dismiss()
    setLoadingEmail(true)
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
      const outcome = signUpOutcome(data)
      if (outcome === 'signed-in') return
      // Conserva el correo escrito: solo falta entrar.
      setMode('signin')
      setPassword('')
      if (outcome === 'already-registered') setError(ACCOUNT_EXISTS)
      else setNotice(CONFIRM_EMAIL)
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
  const blocked = busy || Boolean(supabaseConfigError)
  const incomplete = !accessFormFilled(mode, email, password)
  const appleInk = blocked ? colors.textSecondary : scheme === 'dark' ? '#000000' : '#FFFFFF'

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.flex, { backgroundColor: colors.bgBase }]}>
      {/* Fuera del scroll: con el teclado abierto se sigue viendo cómo cambiar a Crear cuenta. */}
      <View style={[styles.top, { backgroundColor: colors.bgBase, borderBottomColor: colors.borderSubtle }]}>
        <BackLink onPress={mode === 'recover' ? () => changeMode('signin') : close} />
        {mode === 'recover' ? null : <Segmented options={[...ACCESS_TABS]} value={mode} onChange={changeMode} />}
      </View>
      <KeyboardSpace sheet>
        <ScrollView {...SHEET_SCROLL} contentContainerStyle={styles.body}>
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
              autoCorrect={false}
              editable={!busy}
              returnKeyType={needsPassword ? 'next' : 'send'}
              submitBehavior={needsPassword ? 'submit' : 'blurAndSubmit'}
              onSubmitEditing={() => (needsPassword ? passwordInput.current?.focus() : void submit())}
            />
            {needsPassword ? (
              <Field
                label="Contraseña"
                ref={passwordInput}
                editable={!busy}
                autoCapitalize="none"
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                textContentType={mode === 'signup' ? 'newPassword' : 'password'}
                placeholder={mode === 'signup' ? `Al menos ${MIN_PASSWORD} caracteres` : undefined}
              />
            ) : null}
            {mode === 'signin' ? <TextLink label="¿Olvidaste tu contraseña?" disabled={busy} onPress={() => changeMode('recover')} /> : null}
            {error ? <Notice tone="error">{error}</Notice> : null}
            {notice ? <Notice tone="ok">{notice}</Notice> : null}
            <Button
              label={loadingEmail ? 'Espera…' : mode === 'recover' && notice ? 'Enviar otra vez' : COPY[mode].submit}
              busy={loadingEmail}
              disabled={blocked || incomplete}
              onPress={() => void submit()}
            />
            {mode === 'recover' ? null : (
              <Button
                label="Continuar con Google"
                variant="ghost"
                icon={<GoogleMark />}
                busy={loadingGoogle}
                disabled={blocked}
                onPress={() => void google()}
              />
            )}
            {mode !== 'recover' && appleReady ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continuar con Apple"
                accessibilityState={{ disabled: blocked, busy: loadingApple }}
                disabled={blocked}
                onPress={() => void apple()}
                style={({ pressed }) => [
                  styles.apple,
                  blocked ? { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle } : scheme === 'dark' ? styles.appleDark : styles.appleLight,
                  { opacity: pressed ? 0.85 : 1 },
                ]}
              >
                {loadingApple ? (
                  <ActivityIndicator color={appleInk} />
                ) : (
                  <AppleMark color={appleInk} />
                )}
                <Text style={[type.label, { color: appleInk }]}>Continuar con Apple</Text>
              </Pressable>
            ) : null}
            <TextLink label={switchAccessLabel(mode)} align="center" disabled={busy} onPress={() => changeMode(switchAccessMode(mode))} />
          </View>
          <Button label="Seguir explorando" variant="ghost" onPress={close} />
        </ScrollView>
      </KeyboardSpace>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { borderBottomWidth: StyleSheet.hairlineWidth, gap: space.xs, paddingBottom: space.md, paddingHorizontal: space.lg, paddingTop: space.xs },
  body: { flexGrow: 1, gap: space.lg, padding: space.lg, paddingBottom: space.xxl },
  form: { gap: space.md },
  apple: {
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.xl,
  },
  appleLight: { backgroundColor: '#000000', borderColor: '#000000' },
  appleDark: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
})
