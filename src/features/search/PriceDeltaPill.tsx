import { formatPercent, withSign } from '../../lib/currency'
import type { PriceDelta } from '../../services/priceHistory'

export function PriceDeltaPill({
  delta,
  money,
}: {
  delta: PriceDelta
  money: (mxn: number | null | undefined) => string
}) {
  // Menos de un centavo se mostraría como `MX$ 0`.
  if (Math.abs(delta.deltaMxn) < 0.005) return null
  const up = delta.deltaMxn > 0
  return (
    <p
      className={`mt-2 flex w-fit max-w-full items-center rounded-full border border-line bg-subtle px-2 py-0.5 text-xs leading-4 font-semibold whitespace-nowrap tabular-nums ${
        up ? 'text-up' : 'text-down'
      }`}
    >
      {withSign(delta.deltaMxn, money)} ({formatPercent(delta.deltaPct)})
    </p>
  )
}
