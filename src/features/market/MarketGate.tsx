import { PRIMARY_BUTTON } from '../../lib/formStyles'
import { MARKET_AVAILABILITY } from '../../services/market'

const POINTS = [
  ['Radar de Producto Cerrado', 'Ofertas con precio por sobre.'],
  ['Cartas sueltas y gradeadas', 'De tiendas verificadas.'],
  ['Contacto directo', 'Sin comisiones.'],
] as const

/** Mercado sin sesión. No consulta nada: las páginas `/tienda/:slug` siguen siendo públicas. */
export function MarketGate({ onSignIn, onExplore }: { onSignIn: () => void; onExplore: () => void }) {
  return (
    <section aria-labelledby="market-gate-title" className="mx-auto max-w-2xl py-10 text-center sm:py-16">
      <h2 id="market-gate-title" className="font-display text-2xl leading-tight font-bold tracking-tight text-paper sm:text-3xl">
        Entra para ver Mercado
      </h2>
      <p className="mt-2 text-sm text-muted">{MARKET_AVAILABILITY}</p>
      <ul className="mt-6 grid gap-3 text-left sm:grid-cols-3">
        {POINTS.map(([title, detail]) => (
          <li key={title} className="rounded-xl border border-line bg-surface p-4">
            <p className="font-display text-base leading-tight font-semibold tracking-tight text-paper">{title}</p>
            <p className="mt-1 text-sm text-muted">{detail}</p>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onSignIn} className={`mt-6 px-6 ${PRIMARY_BUTTON}`}>
        Iniciar sesión gratis
      </button>
      <div className="mt-2">
        <button type="button" onClick={onExplore} className="min-h-10 px-2 text-sm text-accent-text hover:underline">
          Seguir explorando cartas
        </button>
      </div>
    </section>
  )
}
