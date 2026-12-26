import { useEffect, useState } from 'react'
import { CopyLinkButton } from '../../components/CopyLinkButton'
import { changeBinderVisibility } from '../../context/activeBinder'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { binderShareUrl, type BinderRow } from '../../services/binders'

export const PUBLIC_BINDER_NOTE =
  'Quien tenga el enlace ve tus cartas y su valor de mercado, nunca lo que pagaste ni el número de certificado.'

/** Privada o pública, dentro de la carpeta. Hacerla pública pasa antes por `ShareBinderDialog`. */
export function BinderVisibility({ binder, onShare }: { binder: BinderRow; onShare: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function makePrivate() {
    setBusy(true)
    setError(null)
    try {
      await changeBinderVisibility(binder.id, false)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cambiar la carpeta.')
    } finally {
      setBusy(false)
    }
  }

  const option = (selected: boolean) =>
    `min-h-9 rounded-full px-3 py-1 text-sm whitespace-nowrap ${selected ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'}`

  return (
    <div className="pb-1">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="group" aria-label="Quién puede ver la carpeta">
          <button
            type="button"
            aria-pressed={!binder.is_public}
            disabled={busy}
            onClick={() => (binder.is_public ? void makePrivate() : undefined)}
            className={option(!binder.is_public)}
          >
            Privada
          </button>
          <button
            type="button"
            aria-pressed={binder.is_public}
            disabled={busy}
            onClick={() => (binder.is_public ? undefined : onShare())}
            className={option(binder.is_public)}
          >
            Pública (compartible)
          </button>
        </div>
        {binder.is_public ? (
          <CopyLinkButton url={binderShareUrl(binder.share_slug)} label="Copiar enlace" className={SECONDARY_BUTTON} />
        ) : null}
      </div>
      <p className="mt-2 text-xs text-muted">{binder.is_public ? PUBLIC_BINDER_NOTE : 'Solo tú ves esta carpeta.'}</p>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** Aviso previo a compartir. Al aceptar muestra el enlace en la misma ventana. */
export function ShareBinderDialog({ binder, onClose }: { binder: BinderRow; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function share() {
    setBusy(true)
    setError(null)
    try {
      await changeBinderVisibility(binder.id, true)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude compartir la carpeta.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-binder-title"
        aria-describedby="share-binder-note"
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-4 text-paper shadow-lg sm:p-5"
      >
        <h2 id="share-binder-title" className="font-display text-xl font-bold tracking-tight">
          {binder.is_public ? 'Tu carpeta ya es pública' : '¿Hacer pública esta carpeta?'}
        </h2>
        <p id="share-binder-note" className="mt-2 text-sm text-muted">
          {PUBLIC_BINDER_NOTE}
        </p>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-alert">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          {binder.is_public ? (
            <CopyLinkButton url={binderShareUrl(binder.share_slug)} label="Copiar enlace" className={PRIMARY_BUTTON} />
          ) : (
            <button type="button" autoFocus disabled={busy} onClick={() => void share()} className={PRIMARY_BUTTON}>
              {busy ? 'Compartiendo…' : 'Hacer pública'}
            </button>
          )}
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
            {binder.is_public ? 'Listo' : 'Cancelar'}
          </button>
        </div>
      </div>
    </div>
  )
}
