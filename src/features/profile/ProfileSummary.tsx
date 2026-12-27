import { formatPercent, withSign } from '../../lib/currency'
import { ArrowLeftRight, ExternalLink, ScanLine, Store, type LucideIcon } from 'lucide-react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { storePath } from '../../lib/storePath'
import { unpricedNote } from '../binders/binderPricing'
import { TopCards } from '../binders/TopCards'
import type { CardPreview } from '../search/cardPreview'
import type { ProfileStats } from './profileStats'

const CARD = 'rounded-2xl border border-line bg-surface p-4 sm:p-5'
const GRID = 'grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-6'
const ACTION =
  'flex min-h-12 w-full touch-manipulation items-center gap-3 text-left text-sm text-paper transition-colors hover:text-accent-text'

export function ProfileSummary({
  stats,
  error,
  seller,
  storeSlug,
  onGo,
  onScan,
  onWatchlist,
  onStore,
  onOpenCard,
}: {
  stats: ProfileStats | null
  error: string | null
  /** Vendedor verificado. */
  seller: boolean
  /** Página pública de la tienda, si ya existe. */
  storeSlug: string | null
  onGo: (tab: 'carpetas' | 'cambios') => void
  onScan: () => void
  onWatchlist: () => void
  onStore: () => void
  onOpenCard: (preview: CardPreview) => void
}) {
  const money = useFormatMoney()
  if (error && !stats) {
    return (
      <p role="alert" className="text-sm text-alert">
        {error}
      </p>
    )
  }
  if (!stats) return <SummarySkeleton />
  const { gainMxn: gain, gainPct, paidMxn, valueMxn: paidValueMxn, unpriced } = stats.performance

  return (
    <div className={GRID}>
      <div className="space-y-4 lg:col-span-7 lg:space-y-6">
        <div className={CARD}>
          <p className="text-xs text-muted">Valor de tu colección</p>
          <p className="mt-1 font-display text-3xl leading-none font-bold tracking-tight text-paper tabular-nums">
            {money(stats.valueMxn)}
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            <Stat label="Cartas" value={stats.cards} />
            <Stat label="Gradeadas" value={stats.graded} />
            <Stat label="Intercambios" value={stats.trades} />
          </dl>
        </div>

        <div className={CARD}>
          <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Rendimiento</h2>
          {gain != null ? (
            <>
              <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${gain >= 0 ? 'text-up' : 'text-down'}`}>
                {withSign(gain, money)}
                {gainPct != null ? <span className="ml-2 text-sm font-semibold">({formatPercent(gainPct)})</span> : null}
              </p>
              <p className="mt-1 text-sm text-muted">
                Pagaste {money(paidMxn)} y hoy valen {money(paidValueMxn)}. Solo cuenta las cartas con precio de compra.
              </p>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">
              Anota cuánto pagaste por tus cartas para ver cuánto ganaste o perdiste. Al
              agregar una carta, o al editarla en Carpetas, puedes usar el precio de hoy.
            </p>
          )}
          {unpriced > 0 ? <p className="mt-2 text-xs text-muted">{unpricedNote(unpriced)}</p> : null}
        </div>

        <TopCards lines={stats.top} heading="h2" onOpenCard={onOpenCard} />
      </div>

      <div className="space-y-4 lg:col-span-5 lg:space-y-6">
        <div className={CARD}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold tracking-tight text-paper">Carpetas</h2>
            <div className="flex gap-4">
              <button type="button" onClick={onWatchlist} className="min-h-10 text-sm text-accent-text hover:underline">
                Watchlist
              </button>
              <button type="button" onClick={() => onGo('carpetas')} className="min-h-10 text-sm text-accent-text hover:underline">
                Ver todas
              </button>
            </div>
          </div>
          {stats.folders.length === 0 ? <p className="text-sm text-muted">Aún no tienes carpetas.</p> : null}
          <ul className="divide-y divide-line">
            {stats.folders.map((folder) => (
              <li key={folder.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-paper">{folder.name}</span>
                <span className="shrink-0 text-muted tabular-nums">
                  {folder.cards} {folder.cards === 1 ? 'carta' : 'cartas'} · <span className="text-paper">{money(folder.valueMxn)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <section aria-labelledby="shortcuts-title" className={CARD}>
          <h2 id="shortcuts-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            Accesos rápidos
          </h2>
          <ul className="mt-1 divide-y divide-line">
            <li>
              <Action icon={ArrowLeftRight} label="Ver mis intercambios" onClick={() => onGo('cambios')} />
            </li>
            <li>
              <Action icon={ScanLine} label="Escanear cartas" onClick={onScan} />
            </li>
            {seller ? (
              <li>
                <Action icon={Store} label="Mi tienda" onClick={onStore} />
              </li>
            ) : null}
            {storeSlug ? (
              <li>
                <a href={storePath(storeSlug)} target="_blank" rel="noopener" className={ACTION}>
                  <ExternalLink size={18} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="min-w-0">
                    Ver página pública
                    <span className="block truncate text-xs text-muted">{storePath(storeSlug)}</span>
                  </span>
                </a>
              </li>
            ) : null}
          </ul>
        </section>
      </div>
    </div>
  )
}

function Action({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ACTION}>
      <Icon size={18} aria-hidden="true" className="shrink-0 text-muted" />
      {label}
    </button>
  )
}

function Bone({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-line ${className}`} />
}

/** Mismas tarjetas y alturas que el resumen, para que nada salte al llegar los datos. */
function SummarySkeleton() {
  return (
    <div role="status" aria-label="Calculando tu colección" className={GRID}>
      <div className="space-y-4 lg:col-span-7 lg:space-y-6">
        <div className={CARD}>
          <Bone className="h-4 w-32" />
          <Bone className="mt-1 h-8 w-44" />
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[0, 1, 2].map((item) => (
              <div key={item}>
                <Bone className="h-4 w-16 max-w-full" />
                <Bone className="mt-1 h-6 w-10" />
              </div>
            ))}
          </div>
        </div>
        <div className={CARD}>
          <Bone className="h-6 w-32" />
          <Bone className="mt-2 h-7 w-40" />
          <Bone className="mt-2 h-4 w-full max-w-md" />
        </div>
        <div className={CARD}>
          <Bone className="h-6 w-32" />
          {[0, 1, 2].map((item) => (
            <Bone key={item} className="mt-3 h-16 w-full" />
          ))}
        </div>
      </div>
      <div className={`${CARD} lg:col-span-5`}>
        <Bone className="h-6 w-28" />
        <div className="mt-3 divide-y divide-line">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center justify-between gap-3 py-2.5">
              <Bone className="h-4 w-1/3" />
              <Bone className="h-4 w-1/4" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 font-display text-xl font-semibold text-paper tabular-nums">{value}</dd>
    </div>
  )
}
