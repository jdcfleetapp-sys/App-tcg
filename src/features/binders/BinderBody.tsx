import { useMemo, useState } from 'react'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { useTrade } from '../trade'
import { useMarketIntent } from '../market'
import { variantLabel } from '../../services/cardVariants'
import { CardImage } from '../search/CardImage'
import { PriceHistoryCard, type HistoryRange } from '../search/PriceHistoryCard'
import { useBinderHistory, useBinderMonthChange, type BinderTotals, type PricedBinderLine } from './useBinderQuotes'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']
const VARIANTS = [
  'normal',
  'holofoil',
  'reverse-holofoil',
  '1stEdition',
  '1stEditionHolofoil',
  'shadowless',
  'shadowlessHolofoil',
]

type LanguageFilter = 'all' | CardLanguage
type ConditionFilter = 'all' | CardCondition
type SortKey = 'price-desc' | 'price-asc' | 'name'

function MetricCard({ label, value, tone }: { label: string; value: string; tone?: number }) {
  const color = tone == null ? '' : tone > 0 ? 'text-up' : tone < 0 ? 'text-down' : ''
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className="font-mono text-[10px] tracking-wider text-muted uppercase">{label}</p>
      <p className={`mt-2 font-display text-2xl leading-none tracking-tight tabular-nums ${color}`}>{value}</p>
    </div>
  )
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function parseBound(value: string): number | null {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) return null
  const numeric = Number(trimmed)
  return Number.isFinite(numeric) ? numeric : null
}

export function BinderPortfolio({
  lines,
  totals,
  editable,
  copied,
  refreshing,
  usdToMxn,
  onCopy,
  onRename,
  onDelete,
  onQuantity,
  onSave,
}: {
  lines: PricedBinderLine[]
  totals: BinderTotals
  editable: boolean
  copied: boolean
  refreshing?: boolean
  usdToMxn?: number
  onCopy: () => void
  onRename?: (name: string) => Promise<void>
  onDelete?: () => Promise<void>
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (
    id: string,
    patch: {
      language: CardLanguage
      condition: CardCondition
      variant: string
      quantity: number
      pricePaidMxn: number | null
    },
  ) => Promise<void>
}) {
  const [tab, setTab] = useState<'resumen' | 'cartas'>('resumen')
  const [editing, setEditing] = useState(false)
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const month = useBinderMonthChange(lines)
  const unique = useMemo(() => new Set(lines.map((line) => line.cardId)).size, [lines])

  return (
    <div>
      {editable ? (
        <div className="flex flex-wrap items-center justify-end gap-2 py-3">
          <button type="button" onClick={onCopy} className="rounded-full border border-line px-3 py-1.5 text-sm">
            {copied ? 'Link copiado' : 'Compartir link'}
          </button>
          <button
            type="button"
            onClick={() => setEditing((current) => !current)}
            className="rounded-full border border-line px-3 py-1.5 text-sm"
          >
            Editar / Eliminar
          </button>
        </div>
      ) : null}
      {editing && onRename && onDelete ? <BinderActions onRename={onRename} onDelete={onDelete} /> : null}
      <div className="py-2">
        <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Valor total · {currency}</p>
        <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight">{money(totals.intercambio)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {month ? (
            <p className={`tabular-nums ${month.deltaMxn > 0 ? 'text-up' : month.deltaMxn < 0 ? 'text-down' : 'text-muted'}`}>
              30 días {month.deltaMxn > 0 ? '+' : ''}
              {money(month.deltaMxn)} ({month.deltaPct > 0 ? '+' : ''}
              {month.deltaPct.toFixed(1)}%)
            </p>
          ) : null}
          {refreshing ? <p className="text-sm text-muted">Actualizando precios...</p> : null}
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard label="Efectivo (85%)" value={money(totals.efectivo)} />
        <MetricCard label="Cartas totales / únicas" value={`${totals.quantity} / ${unique}`} />
        {totals.balance != null ? (
          <MetricCard label="Ganancia / Pérdida" value={money(totals.balance)} tone={totals.balance} />
        ) : null}
      </div>
      <div className="mt-4 inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Vista de la carpeta">
        {(['resumen', 'cartas'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`rounded-full px-4 py-1.5 text-sm capitalize ${
              tab === item ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      {tab === 'resumen' ? (
        <BinderOverview lines={lines} totals={totals} usdToMxn={usdToMxn ?? 20} />
      ) : (
        <BinderCardsTab lines={lines} editable={editable} onQuantity={onQuantity} onSave={onSave} />
      )}
    </div>
  )
}

function BinderOverview({
  lines,
  totals,
  usdToMxn,
}: {
  lines: PricedBinderLine[]
  totals: BinderTotals
  usdToMxn: number
}) {
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const history = useBinderHistory(lines)
  const [range, setRange] = useState<HistoryRange>('3M')
  const top = useMemo(
    () =>
      [...lines]
        .filter((line) => line.intercambio != null)
        .sort((a, b) => (b.intercambio ?? 0) * b.quantity - (a.intercambio ?? 0) * a.quantity)
        .slice(0, 3),
    [lines],
  )

  return (
    <div className="mt-4 grid gap-4">
      <PriceHistoryCard
        points={history.points}
        status={history.status}
        range={range}
        onRange={setRange}
        currency={currency}
        usdToMxn={usdToMxn}
        currentMxn={totals.intercambio}
        format={money}
        title="Evolución del portafolio"
        label="Evolución del portafolio"
        emptyNote="Historial de carpeta en construcción — se actualiza diariamente"
      />
      <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-display text-sm font-semibold tracking-wide uppercase">Más valiosas</h3>
        {top.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Todavía no hay valores para ordenar.</p>
        ) : (
          <ol className="mt-2 divide-y divide-line">
            {top.map((line, index) => (
              <li key={line.id} className="flex items-center gap-3 py-2">
                <span className="w-5 font-mono text-xs text-accent-text tabular-nums">{index + 1}</span>
                <CardImage
                  src={line.imageUrl}
                  fallbackSrc={null}
                  name={line.name}
                  number={line.numberLabel}
                  className="h-16 w-12 shrink-0 object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg leading-none tracking-wide uppercase">{line.name}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted tabular-nums">
                    {line.quantity} × {money(line.intercambio)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function BinderActions({
  onRename,
  onDelete,
}: {
  onRename: (name: string) => Promise<void>
  onDelete: () => Promise<void>
}) {
  const [rename, setRename] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3 border-b border-line py-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await onRename(rename)
            setRename('')
          })
        }}
      >
        <input
          value={rename}
          onChange={(event) => setRename(event.target.value)}
          maxLength={80}
          placeholder="Nuevo nombre"
          aria-label="Renombrar carpeta"
          className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base text-paper outline-none"
        />
        <button
          type="submit"
          disabled={busy || !rename.trim()}
          className="shrink-0 rounded-full border border-line px-3 text-sm"
        >
          Renombrar
        </button>
      </form>
      {confirming ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(onDelete)}
          className="rounded-full border border-alert py-2 text-sm text-alert"
        >
          Confirmar eliminación
        </button>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="rounded-full border border-line py-2 text-sm">
          Eliminar carpeta
        </button>
      )}
      {error ? <p className="font-mono text-xs text-alert">{error}</p> : null}
    </div>
  )
}

function BinderCardsTab({
  lines,
  editable,
  onQuantity,
  onSave,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (
    id: string,
    patch: {
      language: CardLanguage
      condition: CardCondition
      variant: string
      quantity: number
      pricePaidMxn: number | null
    },
  ) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState<LanguageFilter>('all')
  const [condition, setCondition] = useState<ConditionFilter>('all')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sort, setSort] = useState<SortKey>('price-desc')

  const shown = useMemo(() => {
    const needle = fold(query.trim())
    const min = parseBound(minPrice)
    const max = parseBound(maxPrice)
    const next = lines.filter((line) => {
      if (needle && !fold(line.name).includes(needle) && !fold(line.numberLabel).includes(needle)) return false
      if (language !== 'all' && line.language !== language) return false
      if (condition !== 'all' && line.condition !== condition) return false
      if (min != null && (line.intercambio == null || line.intercambio < min)) return false
      if (max != null && (line.intercambio == null || line.intercambio > max)) return false
      return true
    })
    next.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'es')
      const left = a.intercambio
      const right = b.intercambio
      if (left == null && right == null) return 0
      if (left == null) return 1
      if (right == null) return -1
      return sort === 'price-asc' ? left - right : right - left
    })
    return next
  }, [lines, query, language, condition, minPrice, maxPrice, sort])

  return (
    <div>
      <div className="grid gap-2 border-b border-line py-3">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar en la carpeta"
          aria-label="Buscar en la carpeta"
          className="w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
        />
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['all', 'Todos'],
              ['ES-LATAM', 'ES-LATAM'],
              ['EN', 'EN'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={language === id}
              onClick={() => setLanguage(id)}
              className={`rounded-full px-3 py-1.5 font-mono text-[11px] ${
                language === id ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {(['all', ...CONDITIONS] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={condition === item}
              onClick={() => setCondition(item)}
              className={`rounded-full px-3 py-1.5 font-mono text-[11px] ${
                condition === item ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
              }`}
            >
              {item === 'all' ? 'Todas' : item}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input
            inputMode="decimal"
            value={minPrice}
            onChange={(event) => setMinPrice(event.target.value)}
            placeholder="Min MXN"
            aria-label="Precio mínimo MXN"
            className="border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
          />
          <input
            inputMode="decimal"
            value={maxPrice}
            onChange={(event) => setMaxPrice(event.target.value)}
            placeholder="Max MXN"
            aria-label="Precio máximo MXN"
            className="border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
          />
        </div>
        <select
          aria-label="Ordenar cartas"
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          className="border border-line bg-ink px-3 py-2 text-base text-paper"
        >
          <option value="price-desc">Mayor precio</option>
          <option value="price-asc">Menor precio</option>
          <option value="name">Nombre</option>
        </select>
      </div>
      {shown.length === 0 && lines.length > 0 ? (
        <p className="py-4 text-sm text-muted">Ninguna carta coincide con los filtros.</p>
      ) : (
        <BinderCardList lines={shown} editable={editable} onQuantity={onQuantity} onSave={onSave} />
      )}
    </div>
  )
}

export function BinderCardList({
  lines,
  editable,
  onRemove,
  onQuantity,
  onSave,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  onRemove?: (id: string) => void
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (
    id: string,
    patch: {
      language: CardLanguage
      condition: CardCondition
      variant: string
      quantity: number
      pricePaidMxn: number | null
    },
  ) => Promise<void>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const money = useFormatMoney()
  const { add } = useTrade()
  const { openPublish } = useMarketIntent()

  if (lines.length === 0) {
    return <p className="py-4 text-sm text-muted">Todavía no hay cartas en esta carpeta.</p>
  }

  return (
    <ul className="divide-y divide-line border-b border-line">
      {lines.map((line) => (
        <li key={line.id} className="py-3">
          <div className="flex gap-3">
            <CardImage
              src={line.imageUrl}
              fallbackSrc={null}
              name={line.name}
              number={line.numberLabel}
              className="h-24 w-[4.3rem] shrink-0 object-contain"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-xl leading-none tracking-wide uppercase">{line.name}</p>
              <p className="mt-1 font-mono text-[11px] text-lime">
                {line.numberLabel || '—'} · {line.language} · {line.condition} · {variantLabel(line.variant)}
              </p>
              <p className="mt-1 text-sm text-muted">
                {money(line.intercambio)}
                {line.pricePaid != null ? ` · pagado ${money(line.pricePaid)}` : ''}
              </p>
              {line.setName ? <p className="truncate text-[12px] text-muted">{line.setName}</p> : null}
              {editable && onQuantity ? (
                <QuantityStepper
                  quantity={line.quantity}
                  onChange={(quantity) => void onQuantity(line.id, quantity)}
                />
              ) : (
                <p className="mt-1 font-mono text-[11px] text-muted">× {line.quantity}</p>
              )}
              {editable ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      add('give', {
                        cardId: line.cardId,
                        name: line.name,
                        setName: line.setName,
                        numberLabel: line.numberLabel,
                        localId: line.numberLabel,
                        variantId: line.variant,
                        variantLabel: variantLabel(line.variant),
                        language: line.language,
                        condition: line.condition,
                        intercambio: line.intercambio,
                        imageUrl: line.imageUrl,
                        binderCardId: line.id,
                      })
                      setFlash(line.id)
                    }}
                    className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
                  >
                    {flash === line.id ? 'Agregada' : 'A intercambio'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      openPublish({
                        cardId: line.cardId,
                        cardName: line.name,
                        setName: line.setName || null,
                        localId: line.numberLabel || null,
                        officialImageUrl: line.imageUrl,
                        language: line.language,
                        condition: line.condition,
                        variant: line.variant,
                        binderCardId: line.id,
                        suggested: {
                          intercambio: line.intercambio,
                          efectivo: line.efectivo,
                          tienda: line.intercambio == null ? null : Math.round(line.intercambio * 1.15),
                        },
                      })
                    }
                    className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
                  >
                    Publicar
                  </button>
                </div>
              ) : null}
            </div>
            {editable ? (
              <div className="flex shrink-0 flex-col gap-1">
                {onSave ? (
                  <button
                    type="button"
                    onClick={() => setEditing((current) => (current === line.id ? null : line.id))}
                    className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
                  >
                    Editar
                  </button>
                ) : null}
                {onRemove ? (
                  <button
                    type="button"
                    onClick={() => onRemove(line.id)}
                    className="border border-line px-2 py-1 font-display text-sm tracking-wide uppercase"
                  >
                    Quitar
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
          {editing === line.id && onSave ? (
            <CardEditor
              line={line}
              onClose={() => setEditing(null)}
              onSave={async (patch) => {
                await onSave(line.id, patch)
                setEditing(null)
              }}
            />
          ) : null}
        </li>
      ))}
    </ul>
  )
}

export function QuantityStepper({
  quantity,
  onChange,
  pending,
  className,
}: {
  quantity: number
  onChange: (quantity: number) => void
  pending?: boolean
  className?: string
}) {
  return (
    <div className={className ?? 'mt-2 inline-flex items-center border border-line'}>
      <button
        type="button"
        disabled={pending}
        aria-label="Quitar una copia"
        onClick={() => onChange(quantity - 1)}
        className="px-2 py-1 font-display text-lg leading-none"
      >
        -
      </button>
      <span className="min-w-6 text-center font-mono text-sm">{quantity}</span>
      <button
        type="button"
        disabled={pending}
        aria-label="Sumar una copia"
        onClick={() => onChange(quantity + 1)}
        className="px-2 py-1 font-display text-lg leading-none"
      >
        +
      </button>
    </div>
  )
}

function CardEditor({
  line,
  onSave,
  onClose,
}: {
  line: PricedBinderLine
  onSave: (patch: {
    language: CardLanguage
    condition: CardCondition
    variant: string
    quantity: number
    pricePaidMxn: number | null
  }) => Promise<void>
  onClose: () => void
}) {
  const [language, setLanguage] = useState<CardLanguage>(line.language)
  const [condition, setCondition] = useState<CardCondition>(line.condition)
  const [variant, setVariant] = useState(line.variant)
  const [quantity, setQuantity] = useState(String(line.quantity))
  const [paid, setPaid] = useState(line.pricePaid == null ? '' : String(line.pricePaid))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const options = VARIANTS.includes(variant) ? VARIANTS : [variant, ...VARIANTS]

  return (
    <form
      className="mt-3 grid gap-2 border border-line p-3"
      onSubmit={(event) => {
        event.preventDefault()
        const count = Number(quantity)
        if (!Number.isInteger(count) || count < 1) {
          setError('La cantidad tiene que ser un entero mayor que cero.')
          return
        }
        const trimmed = paid.trim().replace(',', '.')
        let pricePaidMxn: number | null = null
        if (trimmed) {
          const numeric = Number(trimmed)
          if (!Number.isFinite(numeric) || numeric < 0) {
            setError('El precio pagado no es válido.')
            return
          }
          pricePaidMxn = numeric
        }
        setBusy(true)
        setError(null)
        void onSave({
          language,
          condition,
          variant: variant || 'normal',
          quantity: count,
          pricePaidMxn,
        })
          .catch((reason: unknown) => {
            setError(reason instanceof Error ? reason.message : 'No pude guardar la carta.')
          })
          .finally(() => setBusy(false))
      }}
    >
      <div className="grid grid-cols-2 gap-px bg-line">
        {(['ES-LATAM', 'EN'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={language === item}
            onClick={() => setLanguage(item)}
            className={`py-2 font-mono text-[11px] ${language === item ? 'bg-lime text-ink' : 'bg-ink text-muted'}`}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-5 gap-px bg-line">
        {CONDITIONS.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={condition === item}
            onClick={() => setCondition(item)}
            className={`py-2 font-mono text-[11px] ${condition === item ? 'bg-lime text-ink' : 'bg-ink text-muted'}`}
          >
            {item}
          </button>
        ))}
      </div>
      <select
        aria-label="Variante"
        value={variant}
        onChange={(event) => setVariant(event.target.value)}
        className="border border-line bg-ink px-2 py-2 text-sm text-paper"
      >
        {options.map((item) => (
          <option key={item} value={item}>
            {variantLabel(item)}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <input
          inputMode="numeric"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          aria-label="Cantidad"
          className="border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
        />
        <input
          inputMode="decimal"
          value={paid}
          onChange={(event) => setPaid(event.target.value)}
          placeholder="Pagado MXN"
          aria-label="Precio pagado MXN"
          className="border border-line bg-ink px-2 py-2 text-base text-paper outline-none"
        />
      </div>
      {error ? <p className="font-mono text-xs text-alert">{error}</p> : null}
      <div className="grid grid-cols-2 gap-2">
        <button type="submit" disabled={busy} className="bg-lime py-2 font-display text-sm text-ink uppercase">
          Guardar
        </button>
        <button type="button" onClick={onClose} className="border border-line py-2 font-display text-sm uppercase">
          Cancelar
        </button>
      </div>
    </form>
  )
}
