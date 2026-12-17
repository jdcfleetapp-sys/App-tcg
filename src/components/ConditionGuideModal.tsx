import { useEffect } from 'react'
import { CONDITION_GUIDE, CONDITION_TONE } from '../lib/conditions'

export function ConditionGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar guía" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="condition-guide-title"
        className="relative z-10 max-h-[85dvh] w-full max-w-md overflow-y-auto border border-line bg-ink px-4 py-4 shadow-lg sm:mx-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="condition-guide-title" className="font-display text-2xl tracking-wide uppercase">
              Guía de condición
            </h2>
            <p className="mt-1 text-sm text-muted">
              Mira esquinas, bordes, superficie y holo. Así el trato no se cae al recibir la carta.
            </p>
          </div>
          <button type="button" onClick={onClose} className="font-display text-sm tracking-wide text-muted uppercase">
            Cerrar
          </button>
        </div>
        <ul className="mt-4 space-y-3">
          {CONDITION_GUIDE.map((item) => (
            <li key={item.id} className="border border-line px-3 py-3">
              <p className="flex items-center gap-2 font-mono text-[12px]">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CONDITION_TONE[item.id] }}
                />
                <span style={{ color: CONDITION_TONE[item.id] }}>{item.id}</span>
                <span className="text-paper">{item.name}</span>
              </p>
              <p className="mt-1 text-sm text-muted">{item.summary}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export function ConditionGuideButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Guía de condiciones"
      className="grid h-6 w-6 place-items-center rounded-full border border-line font-mono text-[12px] text-muted"
    >
      ?
    </button>
  )
}
