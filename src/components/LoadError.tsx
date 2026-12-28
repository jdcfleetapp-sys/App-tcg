import { SECONDARY_BUTTON } from '../lib/formStyles'

/** Algo no cargó: por qué, y `Reintentar`. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-4">
      <p role="alert" className="text-sm text-alert">
        {message}
      </p>
      <button type="button" onClick={onRetry} className={SECONDARY_BUTTON}>
        Reintentar
      </button>
    </div>
  )
}
