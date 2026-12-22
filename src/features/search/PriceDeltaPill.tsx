import type { PriceDelta } from '../../services/priceHistory'

export function PriceDeltaPill({
  delta,
  money,
}: {
  delta: PriceDelta
  money: (mxn: number | null | undefined) => string
}) {
  if (delta.deltaMxn === 0) return null
  const up = delta.deltaMxn > 0
  const sign = up ? '+' : '-'
  const pctSign = delta.deltaPct > 0 ? '+' : delta.deltaPct < 0 ? '-' : ''
  return (
    <p
      className={`mt-1 inline-flex rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
        up
          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
          : 'bg-red-500/12 text-red-600 dark:text-red-400'
      }`}
    >
      {sign}
      {money(Math.abs(delta.deltaMxn))} ({pctSign}
      {Math.abs(delta.deltaPct).toFixed(1)}%)
    </p>
  )
}
