import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { FREE_DAILY_SCANS } from '../../services/subscription'

/** Escáner sin sesión. No abre la cámara: cada lectura cuenta para el límite diario de una cuenta. */
export function ScannerGate({ onSignIn, onClose }: { onSignIn: () => void; onClose: () => void }) {
  return (
    <section aria-labelledby="scanner-gate-title" className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 id="scanner-gate-title" className="font-display text-2xl leading-tight font-bold tracking-tight text-paper sm:text-3xl">
        Entra para escanear cartas
      </h1>
      <p className="mt-2 text-sm text-muted">Con tu cuenta gratis tienes hasta {FREE_DAILY_SCANS} lecturas al día.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onSignIn} className={`px-6 ${PRIMARY_BUTTON}`}>
          Iniciar sesión gratis
        </button>
        <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>
          Volver
        </button>
      </div>
    </section>
  )
}
