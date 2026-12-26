import { LayoutGrid, List, Minus, MoreVertical, Plus, SlidersHorizontal } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useEffect, useMemo, useState } from 'react'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { languageBadge } from '../../lib/cardLanguage'
import type { BinderCardDraft } from '../../context/activeBinder'
import { useFormatMoney, useFxRates, usePreferences } from '../../context/PreferencesContext'
import { currencyToMxn } from '../../services/fx'
import { GRADING_COMPANIES, gradeBadge, gradesFor, type GradingCompany } from '../../lib/grading'
import { useTrade } from '../trade'
import { STORE_SHARE } from '../../engine/priceEngine'
import { PRICE_LEVEL_LABEL } from '../../lib/priceLevels'
import { useMarketIntent } from '../market'
import { VariantPicker } from '../../components/VariantPicker'
import { resolveVariantId, variantLabel, type CardVariantPrice } from '../../services/cardVariants'
import { quoteVariant, useCardVariants } from '../../services/variantPrices'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { PriceDeltaPill } from '../search/PriceDeltaPill'
import { PriceHistoryCard } from '../search/PriceHistoryCard'
import { formatPercent, withSign } from '../../lib/currency'
import { portfolioHistoryView, priceChange, type HistoryRange, type PortfolioView } from '../../lib/priceChange'
import { loadPriceDeltas, type PriceDelta } from '../../services/priceHistory'
import { matchesSearchQuery } from '../../services/tcgdex'
import { useBinderHistory, type BinderTotals, type PricedBinderLine } from './useBinderQuotes'
import { NOTE_MAX, readLocalNotes } from './binderNotes'
import { CardMenu, MoveCardDialog, RemoveCardDialog, type FolderOption } from './CardActions'
import { PaidField, useTodayPrice } from './PaidField'
import { parsePaid } from './paidPrice'
import { gradedNotice, progressLabel, topBinderLines, unpricedNote } from './binderPricing'
import { previewFromLine, TopCards } from './TopCards'

const CONDITIONS: CardCondition[] = ['NM', 'LP', 'MP', 'HP', 'DMG']

type LanguageFilter = 'all' | CardLanguage
type ConditionFilter = 'all' | CardCondition
type SortKey = 'price-desc' | 'price-asc' | 'name'
type CardsView = 'grid' | 'lista'

function MetricCard({ label, value, tone, compact = false }: { label: string; value: string; tone?: number; compact?: boolean }) {
  const color = tone == null ? '' : tone > 0 ? 'text-up' : tone < 0 ? 'text-down' : ''
  return (
    <div className="rounded-2xl border border-line bg-surface px-3 py-3 sm:px-4">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`mt-2 font-display font-bold tracking-tight tabular-nums ${compact ? 'text-base leading-tight sm:text-xl' : 'text-xl leading-none sm:text-2xl'} ${color}`}>{value}</p>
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
    <span className={`inline-flex rounded-full border border-line bg-surface px-1.5 py-0.5 font-sans text-[10px] font-semibold tracking-wide text-paper ${className}`}>
      {label}
    </span>
  )
}

function GradedNotice({
  line,
  own,
  onSetValue,
  className = '',
}: {
  line: PricedBinderLine
  own: boolean
  onSetValue?: () => void
  className?: string
}) {
  const notice = gradedNotice(line, own)
  if (!notice) return null
  return (
    <div className={`mt-2 rounded-lg border border-line bg-subtle px-2 py-1.5 text-[11px] leading-snug text-muted ${className}`} data-graded-notice>
      <p>{notice}</p>
      {own && onSetValue ? (
        <button type="button" onClick={onSetValue} className="min-h-8 touch-manipulation text-left font-semibold text-accent-text hover:underline">
          Ingresa valor manual
        </button>
      ) : null}
    </div>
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
  refreshing,
  fx,
  onOpenCard,
  onRename,
  onDelete,
  onQuantity,
  onSave,
  folders = [],
  onMove,
  onRemove,
}: {
  lines: PricedBinderLine[]
  totals: BinderTotals
  editable: boolean
  refreshing?: boolean
  fx?: import('../../services/fx').FxRates
  onOpenCard?: (preview: CardPreview) => void
  onRename?: (name: string) => Promise<void>
  onDelete?: () => Promise<void>
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (id: string, patch: BinderCardDraft) => Promise<void>
  folders?: FolderOption[]
  onMove?: (id: string, binderId: string) => Promise<void>
  onRemove?: (id: string) => Promise<void>
}) {
  const [tab, setTab] = useState<'resumen' | 'cartas'>('resumen')
  const [editing, setEditing] = useState(false)
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const history = useBinderHistory(lines)
  const [range, setRange] = useState<HistoryRange>('3M')
  const view = useMemo(() => portfolioHistoryView(history.series ?? [], range), [history.series, range])
  const variation = priceChange(view.points)
  const unique = useMemo(() => new Set(lines.map((line) => line.cardId)).size, [lines])

  return (
    <div>
      {editable ? (
        <div className="flex flex-wrap items-center justify-end gap-2 py-3">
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
          <p className="text-[11px] text-muted">{PRICE_LEVEL_LABEL.mercado} · {currency}</p>
          <p className="mt-2 font-display text-xl leading-none font-bold tracking-tight tabular-nums sm:text-2xl">
            {money(totals.intercambio)}
          </p>
          {variation ? (
            <p className={`mt-2 text-xs tabular-nums ${variation.deltaMxn > 0 ? 'text-up' : variation.deltaMxn < 0 ? 'text-down' : 'text-muted'}`}>
              {withSign(variation.deltaMxn, money)} ({formatPercent(variation.deltaPct)}) · {range}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted">Sin variación todavía</p>
          )}
        </div>
        <MetricCard label={PRICE_LEVEL_LABEL.trato} value={money(totals.efectivo)} />
        <MetricCard label="Copias y cartas" value={progressLabel(totals.quantity, unique)} compact />
        {totals.balance != null ? (
          <MetricCard label="Ganancia / Pérdida" value={withSign(totals.balance, money)} tone={totals.balance} />
        ) : null}
      </div>
      {totals.unpriced > 0 && !refreshing ? <p className="mt-2 text-xs text-muted">{unpricedNote(totals.unpriced)}</p> : null}
      {refreshing ? <p className="mt-2 text-sm text-muted">Actualizando precios...</p> : null}
      <div className="mt-4 inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Vista de la carpeta">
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
        <BinderOverview
          lines={lines}
          totals={totals}
          fx={fx}
          view={view}
          status={history.status}
          range={range}
          onRange={setRange}
          onOpenCard={onOpenCard}
        />
      ) : (
        <BinderCardsTab lines={lines} editable={editable} onOpenCard={onOpenCard} onQuantity={onQuantity} onSave={onSave} folders={folders} onMove={onMove} onRemove={onRemove} />
      )}
    </div>
  )
}

function BinderOverview({
  lines,
  totals,
  fx,
  view,
  status,
  range,
  onRange,
  onOpenCard,
}: {
  lines: PricedBinderLine[]
  totals: BinderTotals
  fx?: import('../../services/fx').FxRates
  view: PortfolioView
  status: 'loading' | 'ready' | 'error'
  range: HistoryRange
  onRange: (range: HistoryRange) => void
  onOpenCard?: (preview: CardPreview) => void
}) {
  const money = useFormatMoney()
  const { currency } = usePreferences()
  const liveFx = useFxRates()
  const rates = fx ?? liveFx
  const top = useMemo(() => topBinderLines(lines), [lines])

  return (
    <div className="mt-4 grid gap-4">
      <PriceHistoryCard
        points={view.points}
        status={status}
        range={range}
        onRange={onRange}
        currency={currency}
        fx={rates}
        currentMxn={totals.intercambio}
        format={money}
        title="Evolución del portafolio"
        label="Evolución del portafolio"
        note={
          view.points.length >= 2 && view.compared < view.total
            ? `La variación compara ${view.compared} de ${plural(view.total, 'carta')}: las que tienen precio guardado al inicio y al final del periodo.`
            : undefined
        }
        emptyNote="Historial de carpeta en construcción — se actualiza diariamente"
      />
      <TopCards lines={top} onOpenCard={onOpenCard} />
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
      {error ? <p className="font-sans text-xs text-alert">{error}</p> : null}
    </div>
  )
}

function BinderCardsTab({
  lines,
  editable,
  onOpenCard,
  onQuantity,
  onSave,
  folders = [],
  onMove,
  onRemove,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  onOpenCard?: (preview: CardPreview) => void
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (id: string, patch: BinderCardDraft) => Promise<void>
  folders?: FolderOption[]
  onMove?: (id: string, binderId: string) => Promise<void>
  onRemove?: (id: string) => Promise<void>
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
            className="min-h-10 w-full min-w-0 rounded-xl border border-line bg-raised px-3 py-2 text-base text-paper outline-none md:flex-1"
          />
          <div className="flex items-center gap-2">
          <select
            aria-label="Ordenar cartas"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            className="hidden min-h-10 rounded-xl border border-line bg-raised px-2 py-2 text-sm text-paper md:block"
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
          <div className="inline-flex shrink-0 rounded-full border border-line bg-raised p-0.5" role="group" aria-label="Vista de cartas">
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
              className="min-h-10 rounded-xl border border-line bg-raised px-2 py-2 text-sm text-paper md:hidden"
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
                  className={`min-h-9 rounded-full px-3 py-1.5 font-sans text-[11px] ${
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
                  className={`min-h-9 rounded-full px-3 py-1.5 font-sans text-[11px] ${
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
                className="min-h-10 rounded-xl border border-line bg-raised px-3 py-2 text-base text-paper outline-none tabular-nums"
              />
              <input
                inputMode="decimal"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder={`Max ${currency}`}
                aria-label={`Precio máximo ${currency}`}
                className="min-h-10 rounded-xl border border-line bg-raised px-3 py-2 text-base text-paper outline-none tabular-nums"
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
          folders={folders}
          onMove={onMove}
          onRemove={onRemove}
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
  onOpenCard,
  onQuantity,
  onSave,
  folders = [],
  onMove,
  onRemove,
}: {
  lines: PricedBinderLine[]
  editable: boolean
  view?: CardsView
  deltas?: Map<string, PriceDelta>
  onOpenCard?: (preview: CardPreview) => void
  onQuantity?: (id: string, quantity: number) => Promise<void>
  onSave?: (id: string, patch: BinderCardDraft) => Promise<void>
  folders?: FolderOption[]
  onMove?: (id: string, binderId: string) => Promise<void>
  onRemove?: (id: string) => Promise<void>
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [focusGraded, setFocusGraded] = useState(false)
  const [asking, setAsking] = useState<{ id: string; action: 'move' | 'remove' } | null>(null)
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
    onOpenCard?.(previewFromLine(line))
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
        tienda: line.intercambio == null ? null : Math.round(line.intercambio * STORE_SHARE),
      },
    })
    setMenuId(null)
  }

  function edit(line: PricedBinderLine, graded = false) {
    setFocusGraded(graded)
    setEditing(line.id)
    setMenuId(null)
  }

  function ask(line: PricedBinderLine, action: 'move' | 'remove') {
    setAsking({ id: line.id, action })
    setMenuId(null)
  }

  function menuFor(line: PricedBinderLine, className: string) {
    if (menuId !== line.id || !editable) return null
    return (
      <CardMenu
        className={className}
        sent={flash === line.id}
        onEdit={onSave ? () => edit(line) : undefined}
        onTrade={() => sendToTrade(line)}
        onPublish={marketEnabled && canPublish ? () => publish(line) : undefined}
        onMove={onMove ? () => ask(line, 'move') : undefined}
        onRemove={onRemove ? () => ask(line, 'remove') : undefined}
      />
    )
  }

  const askedLine = asking ? (lines.find((line) => line.id === asking.id) ?? null) : null
  const closeAsk = () => setAsking(null)
  const editingLine = editing ? (lines.find((line) => line.id === editing) ?? null) : null
  const editor =
    editingLine && onSave ? (
      <CardEditor
        line={editingLine}
        focusGraded={focusGraded}
        onClose={() => setEditing(null)}
        onSave={async (patch) => {
          await onSave(editingLine.id, patch)
          setEditing(null)
        }}
      />
    ) : null
  const dialogs = (
    <>
      {editor}
      {askedLine && asking?.action === 'move' && onMove ? (
        <MoveCardDialog line={askedLine} folders={folders} onMove={(binderId) => onMove(askedLine.id, binderId)} onClose={closeAsk} />
      ) : null}
      {askedLine && asking?.action === 'remove' && onRemove ? (
        <RemoveCardDialog line={askedLine} onRemove={() => onRemove(askedLine.id)} onClose={closeAsk} />
      ) : null}
    </>
  )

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
                  <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-sans text-[10px]">
                    {languageBadge(line.language)}
                  </span>
                  <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-sans text-[10px]">{line.condition}</span>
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
            <GradedNotice line={line} own={editable} onSetValue={onSave ? () => edit(line, true) : undefined} className="mx-2.5" />
            <div className="flex items-center justify-between gap-1 px-2 pb-2 pt-2">
              {editable && onQuantity ? (
                <QuantityStepper
                  className="inline-flex min-h-10 items-center rounded-full border border-line"
                  quantity={line.quantity}
                  onChange={(quantity) => void onQuantity(line.id, quantity)}
                />
              ) : (
                <p className="text-[11px] text-muted tabular-nums">{line.quantity > 1 ? `${line.quantity} copias` : null}</p>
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
            {menuFor(line, 'right-2 bottom-12')}
          </li>
          )
        })}
      </ul>
      {dialogs}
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
                <p className="line-clamp-1 text-base leading-tight font-semibold text-paper">{line.name}</p>
                <GradeBadge company={line.gradingCompany} grade={line.grade} className="mt-1" />
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {line.numberLabel || '—'} · {line.language} · {line.condition} · {variantLabel(line.variant)}
                </p>
                <p className="mt-1 text-sm font-bold tabular-nums">
                  {line.intercambio == null ? 'Sin precio' : money(line.intercambio)}
                  {line.pricePaid != null ? (
                    <span className="font-normal text-muted"> · pagado {money(line.pricePaid)}</span>
                  ) : null}
                </p>
              </button>
              {line.setName ? <p className="line-clamp-1 text-[12px] text-muted">{line.setName}</p> : null}
              <GradedNotice line={line} own={editable} onSetValue={onSave ? () => edit(line, true) : undefined} />
              {editable && onQuantity ? (
                <QuantityStepper
                  quantity={line.quantity}
                  onChange={(quantity) => void onQuantity(line.id, quantity)}
                />
              ) : line.quantity > 1 ? (
                <p className="mt-1 text-[11px] text-muted tabular-nums">{line.quantity} copias</p>
              ) : null}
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
                {menuFor(line, 'top-10 right-0')}
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
    {dialogs}
    </>
  )
}

const OVERLAY_PILL =
  'inline-flex h-8 items-center rounded-full bg-surface/95 px-0.5 text-paper shadow-sm ring-2 ring-white backdrop-blur-sm dark:bg-surface/85 dark:ring-white/20'
/** Se ve de 28 px; el área táctil invisible llega al borde de la carta. */
const OVERLAY_BUTTON =
  'relative grid h-7 w-7 touch-manipulation place-items-center rounded-full transition before:absolute before:inset-x-0 before:-inset-y-2 hover:bg-paper/10 active:scale-95 disabled:opacity-50 motion-reduce:transform-none'

export function QuantityStepper({
  quantity,
  onChange,
  pending,
  className,
  overlay = false,
}: {
  quantity: number
  onChange: (quantity: number) => void
  pending?: boolean
  className?: string
  /** Píldora de 32 px para ir encima del arte de la carta. */
  overlay?: boolean
}) {
  const button = overlay
    ? OVERLAY_BUTTON
    : 'grid min-h-10 min-w-10 touch-manipulation place-items-center font-display text-lg leading-none'
  return (
    <div className={overlay ? OVERLAY_PILL : (className ?? 'mt-2 inline-flex min-h-9 items-center rounded-full border border-line')}>
      <button
        type="button"
        disabled={pending}
        aria-label="Quitar una copia"
        onClick={() => onChange(quantity - 1)}
        className={`${button} ${overlay ? 'before:-left-2' : ''}`}
      >
        {overlay ? <Minus size={14} strokeWidth={2.25} aria-hidden="true" /> : '-'}
      </button>
      <span className={`text-center font-sans tabular-nums ${overlay ? 'min-w-4 text-[13px] font-semibold' : 'min-w-6 text-sm'}`}>{quantity}</span>
      <button
        type="button"
        disabled={pending}
        aria-label="Sumar una copia"
        onClick={() => onChange(quantity + 1)}
        className={`${button} ${overlay ? 'before:-right-2' : ''}`}
      >
        {overlay ? <Plus size={14} strokeWidth={2.25} aria-hidden="true" /> : '+'}
      </button>
    </div>
  )
}

function CardEditor({
  line,
  focusGraded = false,
  onSave,
  onClose,
}: {
  line: PricedBinderLine
  onSave: (patch: BinderCardDraft) => Promise<void>
  /** Abre con el cursor en el valor de gradeada. */
  focusGraded?: boolean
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
  const [notes, setNotes] = useState(() => line.notes ?? readLocalNotes()[line.id] ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const known = useCardVariants(line.cardId)
  const fx = useFxRates()
  const money = useFormatMoney()
  const today = useTodayPrice({ variants: known?.variants ?? [], variant, rarity: known?.rarity ?? '', condition, language })
  // De una graduada, la referencia es el valor que anotó su dueño.
  const estimated = parsePaid(gradedValue)
  const gradedToday = estimated === 'invalid' ? null : estimated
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
          const pricePaidMxn = parsePaid(paid)
          if (pricePaidMxn === 'invalid') {
            setError('Escribe un monto válido en Cuánto pagaste.')
            return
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
            notes,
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
                    className={`rounded-full px-2.5 py-1 font-sans text-[11px] ${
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
                    className={`rounded-full px-2.5 py-1 font-sans text-[11px] ${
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
            <PaidField
              value={paid}
              onChange={setPaid}
              todayMxn={gradingCompany ? gradedToday : today}
              perCopy={Number(quantity) > 1}
              inputClassName="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums outline-none"
            />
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
                  className={`rounded-full px-2.5 py-1 font-sans text-[11px] ${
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
                    className={`rounded-full px-2.5 py-1 font-sans text-[11px] ${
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
                    autoFocus={focusGraded}
                    placeholder="MXN"
                    aria-label="Valor estimado"
                    className="mt-1 h-9 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums outline-none"
                  />
                  {gradedToday == null || gradedToday <= 0 ? <span className="mt-1 block">Sin este valor, se valúa como raw.</span> : null}
                </label>
              </>
            ) : null}
            <label className="text-xs text-muted">
              Notas
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={NOTE_MAX}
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
