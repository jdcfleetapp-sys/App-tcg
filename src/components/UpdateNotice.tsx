import { X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { hasNewVersion, subscribeToNewVersion } from '../lib/deployReload'

/** Tras cerrarlo con ✕, el aviso vuelve a salir pasado este tiempo. */
const SNOOZE_MS = 30 * 60_000

export function UpdateNotice() {
  const visible = useSyncExternalStore(subscribeToNewVersion, hasNewVersion)
  const [snoozed, setSnoozed] = useState(false)

  useEffect(() => {
    if (!snoozed) return
    const timer = window.setTimeout(() => setSnoozed(false), SNOOZE_MS)
    return () => window.clearTimeout(timer)
  }, [snoozed])

  if (!visible || snoozed) return null

  return (
    <div className="pointer-events-none fixed right-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-[100] md:right-6 md:bottom-6">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-surface p-1 pl-3 text-xs text-paper shadow-lg"
      >
        Nueva versión disponible
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-8 rounded-full bg-lime px-3 font-semibold text-accent-fg"
        >
          Actualizar
        </button>
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={() => setSnoozed(true)}
          className="tap relative grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-subtle-hover hover:text-paper"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
