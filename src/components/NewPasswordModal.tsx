import { useId, useState, type FormEvent } from 'react'
import { friendlyAuthError, MIN_PASSWORD, newPasswordError } from '../lib/authErrors'
import { CONTROL, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/formStyles'
import { finishPasswordRecovery, usePasswordRecovery } from '../lib/passwordRecovery'
import { supabase } from '../lib/supabase'

/** Se abre sola al llegar desde el correo de recuperación. `onRequest` abre el formulario para pedir otro enlace. */
export function NewPasswordModal({ onRequest }: { onRequest: () => void }) {
  const state = usePasswordRecovery()
  const titleId = useId()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  if (state === 'idle') return null

  function close() {
    setPassword('')
    setConfirmation('')
    setError(null)
    setSaved(false)
    finishPasswordRecovery()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const problem = newPasswordError(password, confirmation)
    setError(problem)
    if (problem) return
    setBusy(true)
    try {
      const { error: authError } = await supabase.auth.updateUser({ password })
      if (authError) setError(friendlyAuthError(authError))
      else setSaved(true)
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setBusy(false)
    }
  }

  const failed = state === 'invalid' || state === 'offline'
  const title = saved ? 'Contraseña actualizada' : failed ? 'No pude abrir el enlace' : 'Nueva contraseña'

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center overflow-y-auto bg-black/60 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-2xl border border-line bg-raised p-6 text-paper shadow-xl"
      >
        <h2 id={titleId} className="font-display text-2xl leading-none font-bold tracking-tight">
          {title}
        </h2>
        {saved ? (
          <>
            <p role="status" className="mt-3 text-sm text-muted">
              Ya puedes usar tu contraseña nueva. Tu sesión quedó abierta en este navegador.
            </p>
            <button type="button" onClick={close} className={`mt-5 w-full ${PRIMARY_BUTTON}`}>
              Continuar
            </button>
          </>
        ) : failed ? (
          <>
            <p role="alert" className="mt-3 text-sm text-muted">
              {state === 'offline'
                ? 'No hubo conexión para comprobarlo. Recarga la página o pide otro enlace.'
                : 'Venció, ya se usó o lo pediste desde otro navegador. Pide otro y ábrelo en este mismo navegador.'}
            </p>
            <div className="mt-5 grid gap-2">
              <button
                type="button"
                onClick={() => {
                  close()
                  onRequest()
                }}
                className={PRIMARY_BUTTON}
              >
                Pedir otro enlace
              </button>
              <button type="button" onClick={close} className={SECONDARY_BUTTON}>
                Ir a Explorar
              </button>
            </div>
          </>
        ) : state === 'checking' ? (
          <p role="status" className="mt-3 text-sm text-muted">
            Comprobando el enlace…
          </p>
        ) : (
          <form className="mt-4" noValidate onSubmit={(event) => void submit(event)}>
            <p id="new-password-hint" className="text-sm text-muted">
              Usa al menos {MIN_PASSWORD} caracteres.
            </p>
            <label className="mt-3 block text-sm text-muted">
              Contraseña nueva
              <input
                type="password"
                autoComplete="new-password"
                autoFocus
                required
                minLength={MIN_PASSWORD}
                aria-describedby="new-password-hint"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={`h-11 text-base! ${CONTROL}`}
              />
            </label>
            <label className="mt-3 block text-sm text-muted">
              Confirma la contraseña
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                className={`h-11 text-base! ${CONTROL}`}
              />
            </label>
            {error ? (
              <p role="alert" className="mt-3 text-sm text-alert">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={busy} className={`mt-4 w-full ${PRIMARY_BUTTON}`}>
              {busy ? 'Guardando…' : 'Guardar contraseña'}
            </button>
            <button type="button" disabled={busy} onClick={close} className="mt-2 min-h-10 w-full text-sm text-muted hover:text-paper">
              Ahora no
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
