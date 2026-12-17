import { useState } from 'react'
import { selectActiveBinder, signInWithGoogle, useActiveBinder } from '../../context/activeBinder'

export function ActiveBinderBar({ placement = 'page' }: { placement?: 'page' | 'sheet' }) {
  const { session, binders, active, bindersReady } = useActiveBinder()
  const [error, setError] = useState<string | null>(null)
  const position = placement === 'page' ? 'sticky top-16 z-10' : ''

  async function signIn() {
    setError(null)
    try {
      await signInWithGoogle()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude iniciar sesión.')
    }
  }

  return (
    <div className={`${position} border-b border-line bg-ink py-2`}>
      <div className="flex items-center gap-2">
        <span className="shrink-0 font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Agregando a:</span>
        {session ? (
          <select
            aria-label="Carpeta activa"
            value={active?.id ?? ''}
            disabled={!bindersReady || binders.length === 0}
            onChange={(event) => {
              void selectActiveBinder(event.target.value)
            }}
            className="min-w-0 flex-1 truncate border border-line bg-ink px-2 py-1 font-display text-lg tracking-wide text-paper uppercase"
          >
            {binders.length === 0 ? <option value="">Principal</option> : null}
            {binders.map((binder) => (
              <option key={binder.id} value={binder.id}>
                {binder.name}
              </option>
            ))}
          </select>
        ) : (
          <button type="button" onClick={() => void signIn()} className="truncate font-display text-lg tracking-wide text-lime uppercase">
            Inicia sesión ▾
          </button>
        )}
      </div>
      {session && bindersReady && binders.length === 0 ? (
        <p className="mt-1 font-mono text-[11px] text-muted">Principal se crea al agregar la primera carta.</p>
      ) : null}
      {error ? <p className="mt-1 font-mono text-[11px] text-alert">{error}</p> : null}
    </div>
  )
}
