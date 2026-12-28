import type { Provider } from '@supabase/supabase-js'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { friendlyAuthError, MIN_PASSWORD } from '../lib/authErrors'
import { ACCOUNT_EXISTS, CONFIRM_EMAIL, signUpOutcome, switchAccessLabel, switchAccessMode, type AccessMode } from '@kardexia/shared/auth/accessMode'
import { rememberReturnPath } from '../lib/authReturn'
import { publicUrl } from '../lib/publicUrl'
import { RECOVERY_PATH } from '../lib/recoveryLink'
import { supabase } from '../lib/supabase'

export type AuthMode = AccessMode

const COPY: Record<AuthMode, { title: string; lead: string; submit: string }> = {
  signin: { title: 'Iniciar sesión', lead: 'Entra para guardar carpetas, cambios y publicaciones.', submit: 'Iniciar sesión' },
  signup: { title: 'Crear cuenta', lead: 'Entra para guardar carpetas, cambios y publicaciones.', submit: 'Crear cuenta' },
  recover: {
    title: 'Recuperar contraseña',
    lead: 'Escribe el correo de tu cuenta y te enviamos un enlace para crear una contraseña nueva.',
    submit: 'Enviar enlace',
  },
}

type ProviderId = 'google' | 'apple'

/** Solo se muestran los que ya funcionan en Supabase → Authentication → Providers. */
const PROVIDERS: { id: ProviderId; label: string; errorLabel: string; enabled: boolean }[] = [
  { id: 'google', label: 'Continuar con Google', errorLabel: 'Google', enabled: true },
  // Obligatorio en la app de iOS. Al configurarlo en Supabase basta con ponerlo en `true`.
  { id: 'apple', label: 'Continuar con Apple', errorLabel: 'Apple', enabled: false },
]
const VISIBLE_PROVIDERS = PROVIDERS.filter((provider) => provider.enabled)

export function AuthModal({ initialMode = 'signin', onClose }: { initialMode?: AuthMode; onClose: () => void }) {
  const titleId = useId()
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  function changeMode(next: AuthMode) {
    setMode(next)
    setPassword('')
    setError(null)
    setNotice(null)
  }

  async function submitEmail(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const trimmed = email.trim()
    try {
      if (mode === 'recover') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(trimmed, { redirectTo: publicUrl(RECOVERY_PATH) })
        if (authError) setError(friendlyAuthError(authError))
        // No dice si la cuenta existe: cualquiera podría probar correos ajenos.
        else setNotice(`Si ${trimmed} tiene cuenta, en unos minutos recibirá un enlace. Ábrelo en este mismo navegador y revisa también la carpeta de spam.`)
        return
      }
      if (mode === 'signin') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: trimmed, password })
        if (authError) {
          setError(friendlyAuthError(authError))
          return
        }
        onClose()
        return
      }
      const { data, error: authError } = await supabase.auth.signUp({
        email: trimmed,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (authError) {
        setError(friendlyAuthError(authError))
        return
      }
      const outcome = signUpOutcome(data)
      if (outcome !== 'signed-in') {
        setMode('signin')
        setPassword('')
        if (outcome === 'already-registered') setError(ACCOUNT_EXISTS)
        else setNotice(CONFIRM_EMAIL)
        return
      }
      onClose()
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setBusy(false)
    }
  }

  async function signInProvider(provider: Provider, label: string) {
    setBusy(true)
    setError(null)
    setNotice(null)
    const { data, error: authError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin, skipBrowserRedirect: true },
    })
    if (authError || !data.url) {
      setError(friendlyAuthError(authError, label))
      setBusy(false)
      return
    }
    try {
      const probe = await fetch(data.url, { redirect: 'manual' })
      if (probe.status >= 400) {
        const body = (await probe.json().catch(() => null)) as { msg?: string; error_code?: string } | null
        setError(friendlyAuthError({ code: body?.error_code, message: body?.msg, status: probe.status }, label))
        setBusy(false)
        return
      }
    } catch {
      setError(`${label} todavía no está habilitado en Kardexia. Entra con correo o con Google.`)
      setBusy(false)
      return
    }
    rememberReturnPath()
    window.location.assign(data.url)
  }

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-black/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-2xl border border-line bg-raised p-6 text-paper shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="font-display text-2xl leading-none font-bold tracking-tight">
              {COPY[mode].title}
            </h2>
            <p className="mt-2 text-sm text-muted">{COPY[mode].lead}</p>
          </div>
          <button type="button" onClick={onClose} className="-mt-2 -mr-2 min-h-11 px-2 text-sm text-muted hover:text-paper" aria-label="Cerrar">
            Cerrar
          </button>
        </div>

        <form className="mt-5" onSubmit={(event) => void submitEmail(event)}>
          <label className="block text-sm text-muted" htmlFor="auth-email">
            Correo
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-lg border border-line bg-raised px-3 py-2 text-base text-paper outline-none"
            />
          </label>
          {mode === 'recover' ? null : (
            <label className="mt-3 block text-sm text-muted" htmlFor="auth-password">
              Contraseña
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                required
                minLength={MIN_PASSWORD}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-raised px-3 py-2 text-base text-paper outline-none"
              />
            </label>
          )}
          {mode === 'signin' ? (
            <button type="button" onClick={() => changeMode('recover')} className="mt-1 min-h-10 text-sm text-accent-text hover:underline">
              ¿Olvidaste tu contraseña?
            </button>
          ) : null}
          {error ? (
            <p className="mt-3 text-sm text-alert" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="mt-3 rounded-xl border border-line bg-surface p-3 text-sm break-words text-paper">
              {notice}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={busy}
            className="mt-4 w-full rounded-full bg-lime py-2.5 font-display font-bold tracking-tight text-accent-fg disabled:opacity-60"
          >
            {busy ? 'Espera…' : mode === 'recover' && notice ? 'Enviar otra vez' : COPY[mode].submit}
          </button>
        </form>

        <button
          type="button"
          className="mt-2 min-h-11 w-full text-sm font-semibold text-accent-text hover:underline"
          onClick={() => changeMode(switchAccessMode(mode))}
        >
          {switchAccessLabel(mode)}
        </button>

        {mode === 'recover' ? null : (
          <>
            <div className="mt-3 flex items-center gap-3 text-[11px] tracking-wide text-muted uppercase">
              <span className="h-px flex-1 bg-line" />
              o continúa con
              <span className="h-px flex-1 bg-line" />
            </div>
            <div className="mt-3 grid gap-2">
              {VISIBLE_PROVIDERS.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void signInProvider(provider.id, provider.errorLabel)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-sm disabled:opacity-60"
                >
                  <ProviderMark id={provider.id} />
                  {provider.label}
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs leading-5 text-muted">
              Al continuar, aceptas los{' '}
              <a href="/terminos" className="text-accent-text hover:underline">
                Términos y Condiciones
              </a>{' '}
              y el{' '}
              <a href="/privacidad" className="text-accent-text hover:underline">
                Aviso de Privacidad
              </a>{' '}
              de Kardexia.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

function ProviderMark({ id }: { id: ProviderId }) {
  if (id === 'google') {
    return (
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" />
        <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" />
        <path fill="#FBBC05" d="M3.964 10.706A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.706V4.962H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.038l3.007-2.332z" />
        <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.962L3.964 7.294C4.672 5.163 6.656 3.58 9 3.58z" />
      </svg>
    )
  }
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="fill-current">
      <path d="M12.6 8.4c0-1.7 1.4-2.5 1.5-2.6-0.8-1.2-2.1-1.3-2.5-1.4-1.1-0.1-2.1 0.6-2.6 0.6s-1.4-0.6-2.3-0.6c-1.2 0-2.3 0.7-2.9 1.8-1.2 2.2-0.3 5.4 0.9 7.1 0.6 0.9 1.3 1.8 2.2 1.8s1.2-0.6 2.3-0.6 1.4 0.6 2.3 0.6 1.6-0.9 2.2-1.7c0.7-1 1-1.9 1-2s-1.9-0.7-2.1-2.6zM10.8 3.6c0.5-0.6 0.8-1.4 0.7-2.2-0.7 0-1.5 0.5-2 1.1-0.4 0.5-0.8 1.4-0.7 2.2 0.8 0.1 1.5-0.4 2-1.1z" />
    </svg>
  )
}
