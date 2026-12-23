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
      className={`mt-2 flex w-fit max-w-full items-center rounded-full border border-line bg-subtle px-2 py-0.5 text-xs leading-4 font-semibold whitespace-nowrap tabular-nums ${
        up ? 'text-up' : 'text-down'
      }`}
    >
      {sign}
      {money(Math.abs(delta.deltaMxn))} ({pctSign}
      {Math.abs(delta.deltaPct).toFixed(1)}%)
    </p>
  )
}
