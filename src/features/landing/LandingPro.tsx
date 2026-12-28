import { formatMxn } from '../../lib/currency'
import { FREE_BINDER_LIMIT } from '../../services/binders'
import { FREE_ACTIVE_LISTING_LIMIT } from '../../services/market'
import {
  FREE_DAILY_GRADED,
  FREE_DAILY_SCANS,
  PRO_DAILY_GRADED,
  PRO_DAILY_SCANS,
  PRO_LISTING_LIMIT,
  PRO_PRICE_MXN,
} from '../../services/subscription'
import { PRO_PUBLIC } from '../subscription/visibility'
import { Reveal } from './Reveal'
import { AppLink, PRIMARY_PILL, type LandingActions } from './links'

const ROWS = [
  { label: 'Carpetas', free: `Hasta ${FREE_BINDER_LIMIT}`, pro: 'Ilimitadas' },
  { label: 'Escáner IA', free: `${FREE_DAILY_SCANS} lecturas/día`, pro: `${PRO_DAILY_SCANS} lecturas/día + modo Página` },
  { label: 'Cartas gradeadas', free: `${FREE_DAILY_GRADED} consultas/día`, pro: `${PRO_DAILY_GRADED} consultas/día` },
  {
    label: 'Tiendas verificadas',
    free: `${FREE_ACTIVE_LISTING_LIMIT} publicaciones`,
    pro: `${PRO_LISTING_LIMIT} publicaciones + exportar CSV`,
  },
] as const

export function LandingPro({ onExplore, onPro }: Pick<LandingActions, 'onExplore' | 'onPro'>) {
  return (
    <section id="pro" aria-labelledby="landing-pro" className="scroll-mt-16 px-4 py-20 sm:px-6 lg:py-28">
      <Reveal className="mx-auto max-w-4xl rounded-2xl border border-line bg-surface p-5 sm:p-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-md">
            <span className="inline-flex rounded-full bg-lime px-2.5 py-0.5 text-xs font-semibold text-accent-fg">PRO</span>
            <h2 id="landing-pro" className="mt-4 font-display text-3xl leading-[1.12] font-bold tracking-[-0.025em] text-balance text-paper sm:text-4xl">
              Lleva tu colección al siguiente nivel.
            </h2>
          </div>
          <p className="text-sm whitespace-nowrap text-muted tabular-nums">
            <span className="font-display text-4xl font-bold tracking-[-0.03em] text-paper">{formatMxn(PRO_PRICE_MXN)}</span> / mes
          </p>
        </div>

        <table className="mt-8 w-full table-fixed text-left text-sm leading-normal tabular-nums sm:text-[15px]">
          <caption className="sr-only">Qué incluye la cuenta gratuita y qué incluye PRO</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="w-[30%] pb-3 font-normal">
                <span className="sr-only">Función</span>
              </th>
              <th scope="col" className="pb-3 pl-3 font-normal text-muted">
                Gratis
              </th>
              <th scope="col" className="pb-3 pl-3 font-semibold text-accent-text">
                PRO
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ROWS.map((row) => (
              <tr key={row.label} className="align-top">
                <th scope="row" className="py-3.5 font-normal text-muted">
                  {row.label}
                </th>
                <td className="py-3.5 pl-3 text-paper">{row.free}</td>
                <td className="py-3.5 pl-3 font-medium text-paper">{row.pro}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-8">
          {PRO_PUBLIC ? (
            <button type="button" onClick={onPro} className={`w-full sm:w-auto ${PRIMARY_PILL}`}>
              Obtener PRO
            </button>
          ) : (
            <AppLink href="/explorar" onOpen={onExplore} className={`w-full sm:w-auto ${PRIMARY_PILL}`}>
              Empezar gratis
            </AppLink>
          )}
        </div>
      </Reveal>
    </section>
  )
}
