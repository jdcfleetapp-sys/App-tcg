import { Component, type ReactNode } from 'react'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../lib/formStyles'
import { reportError } from '../lib/errorReport'

/** Pantalla de último recurso. No usa contexto ni datos: tiene que funcionar aunque falle el resto. */
export function ErrorScreen() {
  return (
    <main role="alert" className="grid min-h-dvh place-items-center bg-ink px-4 text-paper">
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight">Algo salió mal</h1>
        <p className="mt-2 text-sm text-muted">
          Kardexia tuvo un problema inesperado. Lo que ya guardaste en tu cuenta sigue ahí.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.location.reload()} className={PRIMARY_BUTTON}>
            Recargar Kardexia
          </button>
          <a href="/explorar" className={`inline-flex items-center ${SECONDARY_BUTTON}`}>
            Ir a Explorar
          </a>
        </div>
      </div>
    </main>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    reportError(error)
  }

  render() {
    return this.state.failed ? <ErrorScreen /> : this.props.children
  }
}
