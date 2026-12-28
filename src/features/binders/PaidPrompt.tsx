import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dismissPaidPrompt, saveCardPaid, useActiveBinder } from '../../context/activeBinder'
import { CONTROL, PRIMARY_BUTTON } from '../../lib/formStyles'
import type { BinderCardRow } from '../../services/binders'
import { useCardVariants } from '../../services/variantPrices'
import { PaidField, useTodayPrice } from './PaidField'
import { parsePaid } from './paidPrice'

const VISIBLE_MS = 10_000

/** Después de un «+» de un clic: el costo se puede anotar ahí mismo, y si no, el aviso se va solo. */
export function PaidPrompt() {
  const { justAdded, cards, active } = useActiveBinder()
  const row = justAdded ? cards.find((card) => card.id === justAdded.rowId) : null
  if (!row || !justAdded || row.price_paid_mxn != null) return null
  return <Prompt key={row.id} row={row} name={justAdded.name} binderName={active?.name ?? 'tu carpeta'} />
}

function Prompt({ row, name, binderName }: { row: BinderCardRow; name: string; binderName: string }) {
  const known = useCardVariants(row.card_id)
  const [paid, setPaid] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const today = useTodayPrice({
    variants: known?.variants ?? [],
    variant: row.variant,
    rarity: known?.rarity ?? '',
    condition: row.condition ?? 'NM',
    language: row.language ?? 'ES-LATAM',
    graded: row.grading_company != null,
  })

  useEffect(() => {
    if (touched) return
    const timer = window.setTimeout(dismissPaidPrompt, VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [touched])

  async function save() {
    const amount = parsePaid(paid)
    if (amount === 'invalid') return setError('Escribe un monto válido.')
    if (amount == null) return dismissPaidPrompt()
    setBusy(true)
    setError(null)
    try {
      await saveCardPaid(row.id, amount)
      dismissPaidPrompt()
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude guardar el costo.'))
      setBusy(false)
    }
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex justify-center px-3 md:bottom-6">
      <form
        aria-label="Cuánto pagaste"
        onFocus={() => setTouched(true)}
        onPointerEnter={() => setTouched(true)}
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
        className="pointer-events-auto w-full max-w-sm rounded-2xl border border-line bg-surface p-3 text-paper shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <p role="status" className="min-w-0 truncate text-sm">
            <span className="font-semibold">{name}</span> en {binderName}
          </p>
          <button type="button" aria-label="Cerrar" onClick={dismissPaidPrompt} className="tap relative -m-1 shrink-0 p-1 text-muted hover:text-paper">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="mt-2 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <PaidField value={paid} onChange={setPaid} todayMxn={today} perCopy={row.quantity > 1} inputClassName={`${CONTROL} h-10 text-base! tabular-nums`} />
          </div>
          <button type="submit" disabled={busy || !paid.trim()} className={`${PRIMARY_BUTTON} mt-5`}>
            Guardar
          </button>
        </div>
        {error ? (
          <p role="alert" className="mt-1 text-xs text-alert">
            {error}
          </p>
        ) : null}
      </form>
    </div>
  )
}
