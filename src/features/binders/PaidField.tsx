import { roundCents } from '../../lib/currency'
import { useId } from 'react'
import { useFxRates } from '../../context/PreferencesContext'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { resolveVariant, type CardVariantPrice } from '../../services/cardVariants'
import { quoteVariant } from '../../services/variantPrices'

/** Referencia de hoy en MXN de esta copia. Null si no hay precio cargado o si es graduada: el precio suelto no le aplica. */
export function useTodayPrice(copy: {
  variants: CardVariantPrice[]
  variant: string
  rarity: string
  condition: CardCondition
  language: CardLanguage
  graded?: boolean
}): number | null {
  const fx = useFxRates()
  if (copy.graded) return null
  return quoteVariant(resolveVariant(copy.variant, copy.variants), { ...copy, fx }).intercambio
}

/** «Cuánto pagaste» con el atajo «Usar precio de hoy». El monto es por copia y solo lo ve su dueño. */
export function PaidField({
  value,
  onChange,
  onToday,
  todayMxn,
  perCopy = false,
  inputClassName,
}: {
  value: string
  onChange: (value: string) => void
  /** Por defecto escribe el monto en el campo. */
  onToday?: () => void
  todayMxn: number | null
  /** Hay más de una copia: se aclara que el monto es de cada una. */
  perCopy?: boolean
  inputClassName: string
}) {
  const id = useId()
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-xs text-muted">
        Cuánto pagaste{perCopy ? ' por copia' : ''} (MXN)
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Opcional"
        className={inputClassName}
      />
      <button
        type="button"
        disabled={todayMxn == null}
        title={todayMxn == null ? 'Sin precio de referencia' : undefined}
        onClick={() => {
          if (todayMxn == null) return
          if (onToday) onToday()
          else onChange(String(roundCents(todayMxn)))
        }}
        className="mt-1 min-h-8 text-xs text-accent-text hover:underline disabled:text-muted disabled:no-underline disabled:opacity-70"
      >
        Usar precio de hoy
      </button>
    </div>
  )
}
