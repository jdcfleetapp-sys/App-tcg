import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/formStyles'

/** Ventana corta con una sola acción. Si la acción falla, se queda abierta y dice por qué. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancelar',
  danger = false,
  disabled = false,
  onConfirm,
  onClose,
}: {
  title: string
  children?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  disabled?: boolean
  onConfirm: () => void | Promise<void>
  onClose: () => void
}) {
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function confirm() {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude completar el cambio.'))
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center p-4" role="presentation">
      <button type="button" tabIndex={-1} aria-label={cancelLabel} disabled={busy} className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-4 text-paper shadow-lg"
      >
        <h2 id={titleId} className="font-display text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {children ? <div className="mt-2 text-sm text-muted">{children}</div> : null}
        {error ? (
          <p className="mt-2 text-xs text-alert" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" autoFocus disabled={busy} onClick={onClose} className={SECONDARY_BUTTON}>
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy || disabled}
            onClick={() => void confirm()}
            className={danger ? 'min-h-10 rounded-full border border-alert px-4 py-2 text-sm font-semibold text-alert disabled:opacity-50' : PRIMARY_BUTTON}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
