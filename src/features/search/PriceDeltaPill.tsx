import { formatPercent, withSign } from '../../lib/currency'
import { CHIP_DAYS, isNotableChange } from '../../lib/priceChange'
import type { PriceDelta } from '../../services/priceHistory'

/** Variación con su periodo. En tarjetas angostas deja solo el porcentaje, para no desbordarlas. */
export function PriceDeltaPill({
  delta,
  money,
  days = CHIP_DAYS,
}: {
  delta: PriceDelta
  money: (mxn: number | null | undefined) => string
  days?: number
}) {
  if (!isNotableChange(delta)) return null
  const period = `${formatPercent(delta.deltaPct)} · ${days}d`
  return (
    <div className="@container mt-2">
      <p
        title={`Cambio en ${days} días`}
        className={`flex w-fit max-w-full items-center rounded-full border border-line bg-surface px-2 py-0.5 text-xs leading-4 font-semibold whitespace-nowrap tabular-nums dark:bg-subtle ${
          delta.deltaMxn > 0 ? 'text-up' : 'text-down'
        }`}
      >
        <span className="@min-[11.5rem]:hidden">{period}</span>
        <span className="hidden @min-[11.5rem]:inline">
          {withSign(delta.deltaMxn, money)} ({period})
        </span>
      </p>
    </div>
  )
}
