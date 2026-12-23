import { useSyncExternalStore } from 'react'
import { hasNewVersion, subscribeToNewVersion } from '../lib/deployReload'

export function UpdateNotice() {
  const visible = useSyncExternalStore(subscribeToNewVersion, hasNewVersion)
  if (!visible) return null

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[100] flex justify-center px-4 md:bottom-6">
      <div
        role="status"
        className="pointer-events-auto flex items-center gap-3 rounded-full border border-line bg-surface py-1.5 pr-1.5 pl-4 text-sm text-paper shadow-lg"
      >
        Nueva versión disponible
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-9 rounded-full bg-lime px-4 font-semibold text-accent-fg"
        >
          Actualizar
        </button>
      </div>
    </div>
  )
}
