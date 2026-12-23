import { LayoutGrid, List, MoreVertical, SlidersHorizontal } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { languageBadge } from '../../lib/cardLanguage'
import { useFormatMoney, useFxRates, usePreferences } from '../../context/PreferencesContext'
import { currencyToMxn } from '../../services/fx'
import { GRADING_COMPANIES, gradeBadge, gradesFor, type GradingCompany } from '../../lib/grading'
import { useTrade } from '../trade'
import { useMarketIntent } from '../market'
import { VariantPicker } from '../../components/VariantPicker'
import { resolveVariantId, variantLabel, type CardVariantPrice } from '../../services/cardVariants'
import { quoteVariant, useCardVariants } from '../../services/variantPrices'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { PriceDeltaPill } from '../search/PriceDeltaPill'
import { filterHistory, historyChange, PriceHistoryCard, type HistoryRange } from '../search/PriceHistoryCard'
import { loadPriceDeltas, type PriceDelta } from '../../services/priceHistory'
import { matchesSearchQuery } from '../../services/tcgdex'
import { useBinderHistory, useBinderMonthChange, type BinderTotals, type PricedBinderLine } from './useBinderQuotes'
import { readBinderCardNote, writeBinderCardNote } from './binderNotes'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

type LanguageFilter = 'all' | CardLanguage
type ConditionFilter = 'all' | CardCondition
type SortKey = 'price-desc' | 'price-asc' | 'name'
type CardsView = 'grid' | 'lista'

function MetricCard({ label, value, tone }: { label: string; value: string; tone?: number }) {
  const color = tone == null ? '' : tone > 0 ? 'text-up' : tone < 0 ? 'text-down' : ''
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3 sm:px-4">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`mt-2 font-display text-xl leading-none font-bold tracking-tight tabular-nums sm:text-2xl ${color}`}>{value}</p>
    </div>
  )
}

function GradeBadge({
  company,
  grade,
  className = '',
}: {
  company: string | null
  grade: string | null
  className?: string
}) {
  const label = gradeBadge(company, grade)
  if (!label) return null
  return (
    <span className={`inline-flex rounded-full border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-paper ${className}`}>
      {label}
    </span>
  )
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
  fx,
  onOpenCard,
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
  fx?: import('../../services/fx').FxRates
  onOpenCard?: (preview: CardPreview) => void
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
      gradingCompany: GradingCompany | null
      grade: string | null
      certNumber: string | null
      gradedValueMxn: number | null
    },
  ) => Promise<void>
}) {
  const [tab, setTab] = useState<'resumen' | 'cartas'>('resumen')
  const [editing, setEditing] = useState(false)
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const month = useBinderMonthChange(lines)
  const history = useBinderHistory(lines)
  const unique = useMemo(() => new Set(lines.map((line) => line.cardId)).size, [lines])
  const livePoints = filterHistory(history.points ?? [], '3M')
  const livePct = historyChange(livePoints)
  const liveDelta =
    livePoints.length >= 2 && livePoints[0] && livePoints[livePoints.length - 1]
      ? livePoints[livePoints.length - 1]!.mxn - livePoints[0]!.mxn
      : null
  const variation = month
    ? { deltaMxn: month.deltaMxn, deltaPct: month.deltaPct }
    : liveDelta != null && livePct != null
      ? { deltaMxn: liveDelta, deltaPct: livePct }
      : null

  return (
    <div>
      {editable ? (
        <div className="flex flex-wrap items-center justify-end gap-2 py-3">
          <button type="button" onClick={onCopy} className="min-h-9 rounded-full border border-line px-3 py-1.5 text-sm">
            {copied ? 'Link copiado' : 'Compartir link'}
          </button>
          <button
            type="button"
            onClick={() => setEditing((current) => !current)}
            className="min-h-9 rounded-full border border-line px-3 py-1.5 text-sm"
          >
            Editar / Eliminar
          </button>
        </div>
      ) : null}
      {editing && onRename && onDelete ? <BinderActions onRename={onRename} onDelete={onDelete} /> : null}
      <div className="mt-3 grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        <div className="rounded-2xl border border-line bg-surface px-3 py-3 sm:px-4">
          <p className="text-[11px] text-muted">Valor total · {currency}</p>
          <p className="mt-2 font-display text-xl leading-none font-bold tracking-tight tabular-nums sm:text-2xl">
            {money(totals.intercambio)}
          </p>
          {variation ? (
            <p className={`mt-2 text-xs tabular-nums ${variation.deltaMxn > 0 ? 'text-up' : variation.deltaMxn < 0 ? 'text-down' : 'text-muted'}`}>
              {variation.deltaMxn > 0 ? '+' : ''}
              {money(variation.deltaMxn)} ({variation.deltaPct > 0 ? '+' : ''}
              {variation.deltaPct.toFixed(1)}%)
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted">Sin variación todavía</p>
          )}
        </div>
        <MetricCard label="Efectivo 85%" value={money(totals.efectivo)} />
        <MetricCard label="Progreso / Cartas" value={`${totals.quantity} / ${unique}`} />
        {totals.balance != null ? (
          <MetricCard label="Ganancia / Pérdida" value={money(totals.balance)} tone={totals.balance} />
        ) : null}
      </div>
      {refreshing ? <p className="mt-2 text-sm text-muted">Actualizando precios...</p> : null}
      <div className="mt-4 inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Vista de la carpeta">
        {(['resumen', 'cartas'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`min-h-9 rounded-full px-4 py-1.5 text-sm capitalize ${
              tab === item ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      {tab === 'resumen' ? (
        <BinderOverview lines={lines} totals={totals} fx={fx} onOpenCard={onOpenCard} />
      ) : (
        <BinderCardsTab lines={lines} editable={editable} onOpenCard={onOpenCard} onQuantity={onQuantity} onSave={onSave} />
      )}
    </div>
  )
}

function BinderOverview({
  lines,
  totals,
  fx,
  onOpenCard,
}: {
  lines: PricedBinderLine[]
  totals: BinderTotals
  fx?: import('../../services/fx').FxRates
  onOpenCard?: (preview: CardPreview) => void
}) {
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const liveFx = useFxRates()
  const rates = fx ?? liveFx
  const history = useBinderHistory(lines)
  const [range, setRange] = useState<HistoryRange>('3M')
  const top = useMemo(
    () =>
      [...lines]
        .filter((line) => line.intercambio != null)
        .sort((a, b) => (b.intercambio ?? 0) * b.quantity - (a.intercambio ?? 0) * a.quantity)
        .slice(0, 5),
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
        fx={rates}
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
              <li key={line.id}>
                <button
                  type="button"
                  onClick={() =>
                    onOpenCard?.({
                      id: line.cardId,
                      name: line.name,
                      imageUrl: line.imageUrl,
                      imageFallbackUrl: null,
                      setName: line.setName,
                      numberLabel: line.numberLabel,
                      rarity: null,
                      priceMxn: line.intercambio,
                      variantId: line.variant,
                    })
                  }
                  className="flex min-h-10 w-full items-center gap-3 py-2 text-left"
                >
                  <span className="w-5 font-mono text-xs text-accent-text tabular-nums">{index + 1}</span>
                  <CardImage
                    src={line.imageUrl}
                    fallbackSrc={null}
                    name={line.name}
                    number={line.numberLabel}
                    className="h-16 w-12 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 font-display text-base leading-none tracking-wide uppercase sm:text-lg">{line.name}</p>
                    <GradeBadge company={line.gradingCompany} grade={line.grade} className="mt-1" />
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      {variantLabel(line.variant)} · {line.condition}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-muted tabular-nums">
                      {line.quantity} × {money(line.intercambio)}
                    </p>
                  </div>
                </button>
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
  onOpenCard,
  onQuantity,
  onSave,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  onOpenCard?: (preview: CardPreview) => void
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (
    id: string,
    patch: {
      language: CardLanguage
      condition: CardCondition
      variant: string
      quantity: number
      pricePaidMxn: number | null
      gradingCompany: GradingCompany | null
      grade: string | null
      certNumber: string | null
      gradedValueMxn: number | null
    },
  ) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState<LanguageFilter>('all')
  const [condition, setCondition] = useState<ConditionFilter>('all')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sort, setSort] = useState<SortKey>('price-desc')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [view, setView] = useState<CardsView>('grid')
  const { cardLang, currency } = usePreferences()
  const fx = useFxRates()
  const [deltas, setDeltas] = useState<Map<string, PriceDelta>>(new Map())
  const deltaKey = lines.map((line) => line.cardId).join('|')

  useEffect(() => {
    let active = true
    const ids = [...new Set(lines.map((line) => line.cardId))]
    if (ids.length === 0) {
      setDeltas(new Map())
      return
    }
    void loadPriceDeltas(ids, cardLang)
      .then((next) => {
        if (active) setDeltas(next)
      })
      .catch(() => {
        if (active) setDeltas(new Map())
      })
    return () => {
      active = false
    }
  }, [deltaKey, cardLang, lines])

  const shown = useMemo(() => {
    const minRaw = parseBound(minPrice)
    const maxRaw = parseBound(maxPrice)
    const min = minRaw == null ? null : currencyToMxn(minRaw, currency, fx)
    const max = maxRaw == null ? null : currencyToMxn(maxRaw, currency, fx)
    const next = lines.filter((line) => {
      if (query.trim() && !matchesSearchQuery(query, [line.name, line.numberLabel, line.setName])) return false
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
  }, [lines, query, language, condition, minPrice, maxPrice, sort, currency, fx])

  return (
    <div>
      <div className="border-b border-line py-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar en la carpeta"
            aria-label="Buscar en la carpeta"
            className="min-h-10 w-full min-w-0 rounded-xl border border-line bg-ink px-3 py-2 text-base text-paper outline-none md:flex-1"
          />
          <div className="flex items-center gap-2">
          <select
            aria-label="Ordenar cartas"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="hidden min-h-10 rounded-xl border border-line bg-ink px-2 py-2 text-sm text-paper md:block"
          >
            <option value="price-desc">Mayor precio</option>
            <option value="price-asc">Menor precio</option>
            <option value="name">Nombre</option>
          </select>
          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-subtle px-3 text-sm"
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            Filtros
          </button>
          <div className="inline-flex shrink-0 rounded-full border border-line p-0.5" role="group" aria-label="Vista de cartas">
            <button
              type="button"
              aria-pressed={view === 'grid'}
              aria-label="Vista en grid"
              onClick={() => setView('grid')}
              className={`grid min-h-9 min-w-9 place-items-center rounded-full ${view === 'grid' ? 'bg-lime text-accent-fg' : 'text-muted'}`}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              aria-pressed={view === 'lista'}
              aria-label="Vista en lista"
              onClick={() => setView('lista')}
              className={`grid min-h-9 min-w-9 place-items-center rounded-full ${view === 'lista' ? 'bg-lime text-accent-fg' : 'text-muted'}`}
            >
              <List size={16} />
            </button>
          </div>
          </div>
        </div>
        {filtersOpen ? (
          <div className="mt-2 grid gap-2 rounded-xl border border-line bg-surface p-3">
            <select
              aria-label="Ordenar cartas"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className="min-h-10 rounded-xl border border-line bg-ink px-2 py-2 text-sm text-paper md:hidden"
            >
              <option value="price-desc">Mayor precio</option>
              <option value="price-asc">Menor precio</option>
              <option value="name">Nombre</option>
            </select>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['all', 'Todos'],
                  ['ES-LATAM', 'ES-LATAM'],
                  ['EN', 'EN'],
                  ['JP', 'JP'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={language === id}
                  onClick={() => setLanguage(id)}
                  className={`min-h-9 rounded-full px-3 py-1.5 font-mono text-[11px] ${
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
                  className={`min-h-9 rounded-full px-3 py-1.5 font-mono text-[11px] ${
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
                placeholder={`Min ${currency}`}
                aria-label={`Precio mínimo ${currency}`}
                className="min-h-10 rounded-xl border border-line bg-ink px-3 py-2 text-base text-paper outline-none tabular-nums"
              />
              <input
                inputMode="decimal"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder={`Max ${currency}`}
                aria-label={`Precio máximo ${currency}`}
                className="min-h-10 rounded-xl border border-line bg-ink px-3 py-2 text-base text-paper outline-none tabular-nums"
              />
            </div>
          </div>
        ) : null}
      </div>
      {shown.length === 0 && lines.length > 0 ? (
        <p className="py-4 text-sm text-muted">Ninguna carta coincide con los filtros.</p>
      ) : (
        <BinderCardList
          lines={shown}
          editable={editable}
          view={view}
          deltas={deltas}
          onOpenCard={onOpenCard}
          onQuantity={onQuantity}
          onSave={onSave}
        />
      )}
    </div>
  )
}

export function BinderCardList({
  lines,
  editable,
  view = 'lista',
  deltas,
  onRemove,
  onOpenCard,
  onQuantity,
  onSave,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  view?: CardsView
  deltas?: Map<string, PriceDelta>
  onRemove?: (id: string) => void
  onOpenCard?: (preview: CardPreview) => void
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (
    id: string,
    patch: {
      language: CardLanguage
      condition: CardCondition
      variant: string
      quantity: number
      pricePaidMxn: number | null
      gradingCompany: GradingCompany | null
      grade: string | null
      certNumber: string | null
      gradedValueMxn: number | null
    },
  ) => Promise<void>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const money = useFormatMoney()
  const { marketEnabled } = usePreferences()
  const { add } = useTrade()
  const { openPublish, canPublish } = useMarketIntent()

  if (lines.length === 0) {
    return <p className="py-4 text-sm text-muted">Todavía no hay cartas en esta carpeta.</p>
  }

  function openLine(line: PricedBinderLine) {
    onOpenCard?.({
      id: line.cardId,
      name: line.name,
      imageUrl: line.imageUrl,
      imageFallbackUrl: null,
      setName: line.setName,
      numberLabel: line.numberLabel,
      rarity: null,
      priceMxn: line.intercambio,
      variantId: line.variant,
    })
  }

  function sendToTrade(line: PricedBinderLine) {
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
    setMenuId(null)
  }

  function publish(line: PricedBinderLine) {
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
    setMenuId(null)
  }

  const editingLine = editing ? (lines.find((line) => line.id === editing) ?? null) : null
  const editor =
    editingLine && onSave ? (
      <CardEditor
        line={editingLine}
        onClose={() => setEditing(null)}
        onSave={async (patch) => {
          await onSave(editingLine.id, patch)
          setEditing(null)
        }}
      />
    ) : null

  if (view === 'grid') {
    return (
      <>
      <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {lines.map((line) => {
          const delta = line.isBaseVariant ? deltas?.get(line.cardId) : undefined
          return (
          <li
            key={line.id}
            className="relative overflow-visible rounded-xl border border-line bg-surface"
          >
            <button type="button" onClick={() => openLine(line)} className="block w-full touch-manipulation text-left">
              <span className="relative grid place-items-center bg-surface px-2 pt-2">
                <CardImage
                  src={line.imageUrl}
                  fallbackSrc={null}
                  name={line.name}
                  number={line.numberLabel}
                  className="aspect-[2.5/3.5] w-full object-contain"
                />
                <GradeBadge company={line.gradingCompany} grade={line.grade} className="absolute top-3 left-3" />
              </span>
              <div className="px-2.5 pt-2">
                <p className="line-clamp-1 font-semibold text-paper">{line.name}</p>
                <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
                  <span className="min-w-0 truncate">
                    {[line.setName, line.numberLabel].filter(Boolean).join(' · ') || '—'}
                  </span>
                  <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-mono text-[10px]">
                    {languageBadge(line.language)}
                  </span>
                  <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-mono text-[10px]">{line.condition}</span>
                </p>
                <p className="mt-1 truncate text-sm font-bold text-paper tabular-nums">
                  {line.intercambio == null ? 'Sin precio' : money(line.intercambio)}
                  {line.variant !== 'normal' ? (
                    <span className="ml-1.5 text-[11px] font-normal text-muted">{variantLabel(line.variant)}</span>
                  ) : null}
                </p>
                {delta ? <PriceDeltaPill delta={delta} money={money} /> : null}
              </div>
            </button>
            <div className="flex items-center justify-between gap-1 px-2 pb-2 pt-2">
              {editable && onQuantity ? (
                <QuantityStepper
                  className="inline-flex min-h-10 items-center rounded-full border border-line"
                  quantity={line.quantity}
                  onChange={(quantity) => void onQuantity(line.id, quantity)}
                />
              ) : (
                <p className="font-mono text-[11px] text-muted tabular-nums">× {line.quantity}</p>
              )}
              {editable ? (
                <button
                  type="button"
                  aria-label="Acciones de la carta"
                  aria-expanded={menuId === line.id}
                  onClick={() => setMenuId((current) => (current === line.id ? null : line.id))}
                  className="grid min-h-10 min-w-10 touch-manipulation place-items-center rounded-full text-muted"
                >
                  <MoreVertical size={16} />
                </button>
              ) : null}
            </div>
            {menuId === line.id && editable ? (
              <div className="absolute right-2 bottom-12 z-10 grid min-w-36 gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm">
                {onSave ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(line.id)
                      setMenuId(null)
                    }}
                    className="min-h-9 rounded-lg px-3 text-left text-sm"
                  >
                    Editar
                  </button>
                ) : null}
                <button type="button" onClick={() => sendToTrade(line)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                  {flash === line.id ? 'Agregada' : 'A intercambio'}
                </button>
                {marketEnabled && canPublish ? (
                  <button type="button" onClick={() => publish(line)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                    Publicar
                  </button>
                ) : null}
                {onRemove ? (
                  <button type="button" onClick={() => onRemove(line.id)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                    Quitar
                  </button>
                ) : null}
              </div>
            ) : null}
          </li>
          )
        })}
      </ul>
      {editor}
      </>
    )
  }

  return (
    <>
    <ul className="divide-y divide-line border-b border-line">
      {lines.map((line) => (
        <li key={line.id} className="py-3">
          <div className="flex gap-3">
            <button type="button" onClick={() => openLine(line)} className="shrink-0">
              <CardImage
                src={line.imageUrl}
                fallbackSrc={null}
                name={line.name}
                number={line.numberLabel}
                className="h-24 w-[4.3rem] object-contain"
              />
            </button>
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => openLine(line)} className="block w-full text-left">
                <p className="line-clamp-1 font-display text-lg leading-none tracking-wide uppercase">{line.name}</p>
                <GradeBadge company={line.gradingCompany} grade={line.grade} className="mt-1" />
                <p className="mt-1 font-mono text-[11px] text-lime">
                  {line.numberLabel || '—'} · {line.language} · {line.condition} · {variantLabel(line.variant)}
                </p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {money(line.intercambio)}
                  {line.pricePaid != null ? ` · pagado ${money(line.pricePaid)}` : ''}
                </p>
              </button>
              {line.setName ? <p className="line-clamp-1 text-[12px] text-muted">{line.setName}</p> : null}
              {editable && onQuantity ? (
                <QuantityStepper
                  quantity={line.quantity}
                  onChange={(quantity) => void onQuantity(line.id, quantity)}
                />
              ) : (
                <p className="mt-1 font-mono text-[11px] text-muted">× {line.quantity}</p>
              )}
            </div>
            {editable ? (
              <div className="relative shrink-0">
                <button
                  type="button"
                  aria-label="Acciones de la carta"
                  aria-expanded={menuId === line.id}
                  onClick={() => setMenuId((current) => (current === line.id ? null : line.id))}
                  className="grid min-h-9 min-w-9 place-items-center rounded-full border border-line"
                >
                  <MoreVertical size={16} />
                </button>
                {menuId === line.id ? (
                  <div className="absolute top-10 right-0 z-10 grid min-w-36 gap-1 rounded-xl border border-line bg-surface p-1 shadow-sm">
                    {onSave ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(line.id)
                          setMenuId(null)
                        }}
                        className="min-h-9 rounded-lg px-3 text-left text-sm"
                      >
                        Editar
                      </button>
                    ) : null}
                    <button type="button" onClick={() => sendToTrade(line)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                      {flash === line.id ? 'Agregada' : 'A intercambio'}
                    </button>
                    {marketEnabled && canPublish ? (
                      <button type="button" onClick={() => publish(line)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                        Publicar
                      </button>
                    ) : null}
                    {onRemove ? (
                      <button type="button" onClick={() => onRemove(line.id)} className="min-h-9 rounded-lg px-3 text-left text-sm">
                        Quitar
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
    {editor}
    </>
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
    <div className={className ?? 'mt-2 inline-flex min-h-9 items-center border border-line'}>
      <button
        type="button"
        disabled={pending}
        aria-label="Quitar una copia"
        onClick={() => onChange(quantity - 1)}
        className="grid min-h-10 min-w-10 touch-manipulation place-items-center font-display text-lg leading-none"
      >
        -
      </button>
      <span className="min-w-6 text-center font-mono text-sm tabular-nums">{quantity}</span>
      <button
        type="button"
        disabled={pending}
        aria-label="Sumar una copia"
        onClick={() => onChange(quantity + 1)}
        className="grid min-h-10 min-w-10 touch-manipulation place-items-center font-display text-lg leading-none"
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
    gradingCompany: GradingCompany | null
    grade: string | null
    certNumber: string | null
    gradedValueMxn: number | null
  }) => Promise<void>
  onClose: () => void
}) {
  const [language, setLanguage] = useState<CardLanguage>(line.language)
  const [condition, setCondition] = useState<CardCondition>(line.condition)
  const [variant, setVariant] = useState(line.variant)
  const [quantity, setQuantity] = useState(String(line.quantity))
  const [paid, setPaid] = useState(line.pricePaid == null ? '' : String(line.pricePaid))
  const [gradingCompany, setGradingCompany] = useState<GradingCompany | null>(line.gradingCompany)
  const [grade, setGrade] = useState(line.grade ?? '')
  const [certNumber, setCertNumber] = useState(line.certNumber ?? '')
  const [gradedValue, setGradedValue] = useState(line.gradedValueMxn == null ? '' : String(line.gradedValueMxn))
  const [notes, setNotes] = useState(() => readBinderCardNote(line.id))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const known = useCardVariants(line.cardId)
  const fx = useFxRates()
  const money = useFormatMoney()
  const priceOf = (item: CardVariantPrice) => {
    const mxn = quoteVariant(item, { rarity: known?.rarity ?? '', condition, language, fx }).intercambio
    return mxn == null ? 'sin precio' : money(mxn)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" role="presentation">
      <button type="button" aria-label="Cerrar edición" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-editor-title"
        className="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4"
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
          if (gradingCompany && !grade.trim()) {
            setError('Elige el grado del slab.')
            return
          }
          const gradedTrim = gradedValue.trim().replace(',', '.')
          let gradedValueMxn: number | null = null
          if (gradingCompany && gradedTrim) {
            const numeric = Number(gradedTrim)
            if (!Number.isFinite(numeric) || numeric < 0) {
              setError('El valor estimado no es válido.')
              return
            }
            gradedValueMxn = numeric
          }
          setBusy(true)
          setError(null)
          writeBinderCardNote(line.id, notes)
          void onSave({
            language,
            condition,
            variant: resolveVariantId(variant, known?.variants ?? []),
            quantity: count,
            pricePaidMxn,
            gradingCompany,
            grade: gradingCompany ? grade.trim() : null,
            certNumber: gradingCompany ? certNumber.trim() || null : null,
            gradedValueMxn,
          })
            .catch((reason: unknown) => {
              setError(reason instanceof Error ? reason.message : 'No pude guardar la carta.')
            })
            .finally(() => setBusy(false))
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="card-editor-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            Editar carta
          </h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full text-muted hover:text-paper"
          >
            ×
          </button>
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <div className="flex gap-3 sm:w-36 sm:shrink-0 sm:flex-col">
            <CardImage
              src={line.imageUrl}
              fallbackSrc={line.imageUrl}
              lang={line.language}
              name={line.name}
              number={line.numberLabel}
              className="w-28 shrink-0 rounded-lg object-contain sm:w-32"
            />
            <div className="min-w-0">
              <p className="line-clamp-2 text-sm font-semibold text-paper">{line.name}</p>
              <p className="mt-1 text-xs text-muted">
                {[line.numberLabel, line.setName].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
          </div>
          <div className="grid min-w-0 flex-1 gap-2">
            <label className="text-xs text-muted">
              Cantidad
              <input
                inputMode="numeric"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                aria-label="Cantidad"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums outline-none"
              />
            </label>
            <div>
              <p className="text-xs text-muted">Idioma</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {(['EN', 'ES-LATAM', 'JP'] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={language === item}
                    onClick={() => setLanguage(item)}
                    className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                      language === item ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs text-muted">Condición</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {CONDITIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={condition === item}
                    onClick={() => setCondition(item)}
                    className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                      condition === item ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs text-muted">Variante</p>
              <VariantPicker variants={known?.variants ?? []} value={variant} onChange={setVariant} detail={priceOf} />
            </div>
            <label className="text-xs text-muted">
              Precio de compra
              <input
                inputMode="decimal"
                value={paid}
                onChange={(event) => setPaid(event.target.value)}
                placeholder="MXN"
                aria-label="Precio de compra"
                className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums outline-none"
              />
            </label>
            <div>
              <p className="text-xs text-muted">Certificación</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <button
                  type="button"
                  aria-pressed={gradingCompany == null}
                  onClick={() => {
                    setGradingCompany(null)
                    setGrade('')
                  }}
                  className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                    gradingCompany == null ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                  }`}
                >
                  Raw
                </button>
                {GRADING_COMPANIES.map((company) => (
                  <button
                    key={company}
                    type="button"
                    aria-pressed={gradingCompany === company}
                    onClick={() => {
                      setGradingCompany(company)
                      setGrade((current) => current || gradesFor(company)[0] || '10')
                    }}
                    className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
                      gradingCompany === company ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
                    }`}
                  >
                    {company}
                  </button>
                ))}
              </div>
            </div>
            {gradingCompany ? (
              <>
                <label className="text-xs text-muted">
                  Grado
                  <select
                    aria-label="Grado"
                    value={grade}
                    onChange={(event) => setGrade(event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
                  >
                    {gradesFor(gradingCompany).map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs text-muted">
                  N.º de certificado
                  <input
                    value={certNumber}
                    onChange={(event) => setCertNumber(event.target.value)}
                    aria-label="Número de certificado"
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper outline-none"
                  />
                </label>
                <label className="text-xs text-muted">
                  Valor estimado
                  <input
                    inputMode="decimal"
                    value={gradedValue}
                    onChange={(event) => setGradedValue(event.target.value)}
                    placeholder="MXN"
                    aria-label="Valor estimado"
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums outline-none"
                  />
                </label>
              </>
            ) : null}
            <label className="text-xs text-muted">
              Notas
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                rows={2}
                aria-label="Notas"
                className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-1.5 text-sm text-paper outline-none"
              />
            </label>
          </div>
        </div>
        {error ? <p className="mt-2 text-xs text-alert">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-line px-3 py-1.5 text-sm font-semibold text-paper"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-lime px-3 py-1.5 text-sm font-semibold text-accent-fg disabled:opacity-50"
          >
            Guardar cambios
          </button>
        </div>
      </form>
    </div>
  )
}
