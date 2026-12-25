import { SearchX } from 'lucide-react'
import { PRIMARY_BUTTON } from '../lib/formStyles'

/** Dirección que no es de ninguna sección. El servidor responde 200 con la app, así que se pide no indexarla. */
export function NotFoundPage({ onExplore }: { onExplore: () => void }) {
  return (
    <section aria-labelledby="not-found-title" className="mx-auto max-w-md py-16 text-center sm:py-24">
      <meta name="robots" content="noindex" />
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-line bg-surface text-accent-text">
        <SearchX size={24} aria-hidden="true" />
      </span>
      <p className="mt-5 text-sm font-semibold text-accent-text tabular-nums">404</p>
      <h1 id="not-found-title" className="mt-1 font-display text-2xl leading-tight font-bold tracking-tight text-paper sm:text-3xl">
        Página no encontrada
      </h1>
      <p className="mt-2 text-sm text-muted">El enlace está mal escrito o la página ya no existe.</p>
      <button type="button" onClick={onExplore} className={`mt-6 px-6 ${PRIMARY_BUTTON}`}>
        Volver a Explorar
      </button>
    </section>
  )
}
