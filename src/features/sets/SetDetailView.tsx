import { FileText } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addToActiveBinder,
  changeCardQuantity,
  useActiveBinder,
} from '../../context/activeBinder'
import { useAuthDialog } from '../../context/authDialog'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import { getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import type { BinderCardRow } from '../../services/binders'
import { variantLabel } from '../../services/cardVariants'
import { safeGetItem, safeSetItem } from '../../lib/storage'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { rarityLabel } from '../../lib/rarity'
import {
  cardImageFromTcgcsv,
  cardImageSources,
  collectionTarget,
  getJapaneseSetCards,
  getSetCards,
  loadSetCardImages,
  loadSetQuotes,
  setIdFromCard,
  type CatalogSet,
  type SetCard,
  type SetQuote,
} from '../../services/sets'
import type { ExpansionCatalog } from './expansionRoute'
import { QuantityStepper } from '../binders/BinderBody'
import { matchesSearchQuery } from '../../services/tcgdex'
import { useBinderQuotes } from '../binders/useBinderQuotes'
import { CardGridSkeleton } from '../search/CardGridSkeleton'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { SetChecklistModal } from './SetChecklistModal'
import { SetLogo } from './SetLogo'
import { buildSetEntries, rowsOfVariant } from './setEntries'
import { loadSheetFacts, type SheetFacts } from './setPrices'

const MASTER_KEY = 'app-tcg.masterSet'
const PAGE_SIZE = 120

type OwnFilter = 'todas' | 'tengo' | 'faltan'
type SortKey = 'numero' | 'precio-desc' | 'precio-asc'

export function SetDetailView({
  set,
  catalog = 'western',
  onBack,
  onOpenCard,
}: {
  set: CatalogSet
  catalog?: ExpansionCatalog
  onBack: () => void
  onOpenCard: (preview: CardPreview) => void
}) {
  const { cardLang } = usePreferences()
  const viewLang: CardLanguage = catalog === 'jp' ? 'JP' : cardLang
  const market = catalog === 'jp' ? 'jp' : 'western'
  const money = useFormatMoney()
  const binder = useActiveBinder()
  const quotes = useBinderQuotes(binder.cards)
  const [cards, setCards] = useState<SetCard[]>([])
  const [releaseDate, setReleaseDate] = useState<string | null>(set.releaseDate)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [own, setOwn] = useState<OwnFilter>('todas')
  const [sort, setSort] = useState<SortKey>('numero')
  const [query, setQuery] = useState('')
  const [quotesBySet, setQuotesBySet] = useState<SetQuote[]>([])
  const [facts, setFacts] = useState<Map<string, SheetFacts>>(() => new Map())
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const [checklistOpen, setChecklistOpen] = useState(false)
  const [masterSet, setMasterSet] = useState(() => safeGetItem(MASTER_KEY) === '1')
  const [visible, setVisible] = useState(PAGE_SIZE)
  const sentinel = useRef<HTMLDivElement>(null)
  const title = catalog === 'jp' ? set.nameLatam : cardLang === 'EN' ? set.nameEn : set.nameLatam
  const target = collectionTarget(set)
  const owned = useMemo(
    () => ownedValue(binder.cards, quotes.lines, set.id, viewLang, catalog),
    [binder.cards, catalog, quotes.lines, set.id, viewLang],
  )
  const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)

  useEffect(() => {
    let active = true
    setStatus('loading')
    void Promise.all([
      catalog === 'jp' ? getJapaneseSetCards(set.id) : getSetCards(set.id, { nameEn: set.nameEn, searchTerms: set.searchTerms }),
      loadSetQuotes(set.id, set.nameEn, market),
      getFxRates(),
    ])
      .then(([checklist, quotes, rates]) => {
        if (!active) return
        setCards(checklist.cards)
        setQuotesBySet(quotes)
        setFx(rates)
        setReleaseDate(checklist.releaseDate ?? set.releaseDate)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setStatus('error')
        setError(reason instanceof Error ? reason.message : 'No pude abrir las cartas de la expansión.')
      })
    return () => {
      active = false
    }
  }, [catalog, market, set.id, set.nameEn, set.searchTerms])

  // Las fotos que llegan después cambian `cards`, no qué cartas son: no repiten la lectura.
  const latestCards = useRef(cards)
  latestCards.current = cards
  const cardKey = useMemo(() => cards.map((card) => card.id).join(), [cards])
  useEffect(() => {
    if (!cardKey) return
    let active = true
    void loadSheetFacts(latestCards.current, quotesBySet, viewLang, setFacts, () => active)
    return () => {
      active = false
    }
  }, [cardKey, quotesBySet, viewLang])

  const entries = useMemo(
    () =>
      buildSetEntries(
        viewLang === 'EN' ? cards.filter((card) => card.nameEn) : cards,
        quotesBySet,
        masterSet,
        viewLang,
        fx,
        facts,
      ),
    [cards, facts, fx, masterSet, quotesBySet, viewLang],
  )
  const hasVariantData = useMemo(() => quotesBySet.some((quote) => quote.variants), [quotesBySet])
  const rowsByCard = useMemo(() => {
    const map = new Map<string, BinderCardRow[]>()
    for (const row of binder.cards) {
      if (row.language !== viewLang) continue
      map.set(row.card_id, [...(map.get(row.card_id) ?? []), row])
    }
    return map
  }, [binder.cards, viewLang])
  // En vista base cuenta tener la carta en cualquier acabado; en Master Set, esa variante.
  const ownedKeys = useMemo(
    () =>
      new Set(
        entries
          .filter((entry) => {
            const rows = rowsByCard.get(entry.card.id) ?? []
            return (masterSet ? rowsOfVariant(rows, entry) : rows).length > 0
          })
          .map((entry) => entry.key),
      ),
    [entries, masterSet, rowsByCard],
  )
  const shown = entries
    .filter(({ key, card }) => {
      const has = ownedKeys.has(key)
      if (own === 'tengo' && !has) return false
      if (own === 'faltan' && has) return false
      if (!query.trim()) return true
      const name = viewLang === 'EN' ? card.nameEn : card.name
      return matchesSearchQuery(query, [name, card.nameEn, card.localId, card.numberLabel, set.nameEn, set.nameLatam, set.id])
    })
    .sort((left, right) => {
      if (sort === 'numero') return 0
      if (left.priceMxn == null && right.priceMxn == null) return 0
      if (left.priceMxn == null) return 1
      if (right.priceMxn == null) return -1
      return sort === 'precio-desc' ? right.priceMxn - left.priceMxn : left.priceMxn - right.priceMxn
    })
  const more = visible < shown.length

  useEffect(() => {
    setVisible(PAGE_SIZE)
  }, [masterSet, own, query, sort, set.id])

  useEffect(() => {
    const node = sentinel.current
    if (!node || !more) return
    const observer = new IntersectionObserver(
      (items) => {
        if (items.some((item) => item.isIntersecting)) setVisible((count) => count + PAGE_SIZE)
      },
      { rootMargin: '900px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [more, visible])

  function toggleMasterSet() {
    setMasterSet(!masterSet)
    safeSetItem(MASTER_KEY, masterSet ? '0' : '1')
  }

  return (
    <section aria-label={title}>
      <button
        type="button"
        onClick={onBack}
        className="mt-3 inline-flex items-center rounded-full border border-line px-3 py-1.5 text-sm font-medium text-paper transition hover:border-accent-text hover:text-accent-text"
      >
        ← Expansiones
      </button>
      <header className="mt-3 flex items-center gap-4">
        <span className="grid shrink-0 place-items-center">
          <SetLogo set={set} lang={viewLang} name={title} size="hero" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-2xl leading-none tracking-wide text-paper uppercase">{title}</h2>
          <p className="mt-1 text-[11px] text-muted">
            {[releaseDate ? formatRelease(releaseDate, viewLang) : null, set.id.toUpperCase(), catalog === 'jp' ? 'JP' : null].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 text-xs text-paper">
            {masterSet ? `${ownedKeys.size} / ${plural(entries.length, 'variante')}` : `${owned.unique} / ${target ?? '—'}`}
            <span className="ml-2 text-accent-text">{value}</span>
          </p>
        </div>
        <button
          type="button"
          disabled={status !== 'ready' || cards.length === 0}
          onClick={() => setChecklistOpen(true)}
          className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-paper transition hover:border-accent-text hover:text-accent-text disabled:opacity-50"
        >
          <FileText size={14} aria-hidden />
          Checklist PDF
        </button>
      </header>
      <SetChecklistModal
        open={checklistOpen}
        set={set}
        title={title}
        entries={entries}
        masterSet={masterSet}
        releaseDate={releaseDate}
        ownedKeys={ownedKeys}
        language={viewLang}
        canSync={Boolean(binder.session && binder.active)}
        onClose={() => setChecklistOpen(false)}
      />
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {(['todas', 'tengo', 'faltan'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setOwn(item)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] ${own === item ? 'border-lime bg-lime font-semibold text-accent-fg' : 'border-line bg-subtle text-paper hover:bg-subtle-hover'}`}
            >
              {item === 'todas' ? 'Todas' : item === 'tengo' ? 'Tengo' : 'Faltan'}
            </button>
          ))}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={masterSet}
          onClick={toggleMasterSet}
          className="inline-flex items-center gap-2 self-start rounded-full py-1 text-[11px] text-muted hover:text-paper sm:ml-2 sm:self-auto"
        >
          <span
            aria-hidden="true"
            className={`relative h-4 w-7 rounded-full border transition-colors ${masterSet ? 'border-lime bg-lime' : 'border-line bg-subtle'}`}
          >
            <span
              className={`absolute top-0.5 h-2.5 w-2.5 rounded-full transition-[left] ${masterSet ? 'left-3.5 bg-accent-fg' : 'left-0.5 bg-muted'}`}
            />
          </span>
          Ver variantes (Master Set)
        </button>
        <div className="flex gap-2 sm:ml-auto">
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
            aria-label="Ordenar cartas"
            className="rounded-lg border border-line bg-subtle px-2 py-1 text-[11px] text-paper"
          >
            <option value="numero">Número (#)</option>
            <option value="precio-desc">Mayor precio</option>
            <option value="precio-asc">Menor precio</option>
          </select>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Nombre o número"
            aria-label="Buscar carta en la expansión"
            className="min-w-0 flex-1 rounded-lg border border-line bg-subtle px-2 py-1 text-[11px] text-paper outline-none placeholder:text-muted sm:w-40"
          />
        </div>
      </div>
      {status === 'loading' ? <CardGridSkeleton /> : null}
      {status === 'error' ? <p className="py-4 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && shown.length === 0 ? <p className="py-4 text-sm text-muted">No hay cartas en este filtro.</p> : null}
      {status === 'ready' && masterSet && cards.length > 0 && !hasVariantData ? (
        <p className="mt-3 text-xs text-muted">La fuente de precios no detalla variantes para esta expansión.</p>
      ) : null}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {shown.slice(0, visible).map((entry, index) => {
          const { card, variantId, priceMxn: price } = entry
          const rows = rowsOfVariant(rowsByCard.get(card.id) ?? [], entry)
          const stack = rows.find((row) => row.condition === 'NM') ?? rows[0] ?? null
          const displayName = viewLang === 'EN' ? card.nameEn : card.name
          const rarity = rarityLabel(entry.rarity, cardLang)
          const sources = cardImageSources(card, viewLang)
          const quantity = stack?.quantity ?? 0
          const open = () =>
            onOpenCard({
              id: card.id,
              name: displayName,
              imageUrl: sources[0] ?? null,
              imageFallbackUrl: sources[1] ?? null,
              setName: title,
              numberLabel: card.numberLabel,
              rarity: entry.rarity || null,
              priceMxn: price,
              variantId,
            })
          return (
            <li key={entry.key} className={`flex flex-col overflow-hidden rounded-xl border bg-surface ${ownedKeys.has(entry.key) ? 'border-accent-text' : 'border-line'}`}>
              <button
                type="button"
                onClick={open}
                className="block w-full text-left"
              >
                <CardImage
                  priority={index < 6}
                  src={sources[0] ?? null}
                  fallbackSrc={null}
                  sources={sources}
                  name={displayName}
                  number={card.numberLabel}
                  className="aspect-[2.5/3.5] w-full object-contain"
                  onExhausted={() => {
                    if (card.imageMarket) return
                    void loadSetCardImages(set.id, set.nameEn, market).then((maps) => {
                      const url = cardImageFromTcgcsv(card, maps)
                      if (!url) return
                      setCards((current) =>
                        current.map((row) => (row.id === card.id && !row.imageMarket ? { ...row, imageMarket: url } : row)),
                      )
                    })
                  }}
                />
              </button>
              <div className="flex flex-col gap-1.5 p-3">
                <button
                  type="button"
                  onClick={open}
                  className="min-w-0 text-left"
                >
                  <p className="truncate text-sm font-semibold text-paper">{displayName}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {numberLine(card, target)}
                    {rarity ? ` · ${rarity}` : ''}
                  </p>
                  {masterSet && variantId ? (
                    <p className="mt-1.5 w-fit max-w-full truncate rounded-md border border-line bg-subtle px-1.5 py-0.5 text-[11px] leading-4 font-semibold text-paper">
                      {variantLabel(variantId)}
                    </p>
                  ) : null}
                </button>
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                  <p className="text-sm font-bold whitespace-nowrap text-paper tabular-nums">
                    {price == null ? <span className="text-xs font-normal text-muted">Sin precio</span> : money(price)}
                    {!masterSet && price != null && variantId && variantId !== 'normal' ? (
                      <span className="block truncate text-[10px] font-normal text-muted">{variantLabel(variantId)}</span>
                    ) : null}
                  </p>
                  <CopyStepper
                    cardId={card.id}
                    name={displayName}
                    variant={variantId ?? 'normal'}
                    signedIn={Boolean(binder.session)}
                    language={viewLang}
                    quantity={quantity}
                    rowId={stack?.id ?? null}
                  />
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      {more ? <div ref={sentinel} className="h-8" aria-hidden="true" /> : null}
    </section>
  )
}

function CopyStepper({
  cardId,
  name,
  variant,
  signedIn,
  language,
  quantity,
  rowId,
}: {
  cardId: string
  name: string
  variant: string
  signedIn: boolean
  language: CardLanguage
  quantity: number
  rowId: string | null
}) {
  const { openAuth } = useAuthDialog()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(next: number) {
    setPending(true)
    setError(null)
    try {
      if (!signedIn) {
        openAuth()
        return
      }
      if (next < 1) {
        if (rowId) await changeCardQuantity(rowId, 0)
        return
      }
      if (!rowId) {
        await addToActiveBinder({ cardId, language, condition: 'NM', variant, quantity: next, askPaidFor: name })
        return
      }
      await changeCardQuantity(rowId, next)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="shrink-0">
      {quantity < 1 ? (
        <button
          type="button"
          disabled={pending}
          aria-label="Sumar una copia"
          onClick={() => void change(1)}
          className="grid h-7 w-7 place-items-center rounded-full border border-line bg-raised font-display text-lg leading-none text-paper"
        >
          +
        </button>
      ) : (
        <QuantityStepper
          className="inline-flex items-center rounded-full border border-line bg-raised"
          quantity={quantity}
          pending={pending}
          onChange={(next) => void change(next)}
        />
      )}
      {error ? <p className="mt-1 max-w-24 font-mono text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}

function numberLine(card: SetCard, total: number | null): string {
  const number = /^\d+$/.test(card.localId) ? card.localId.padStart(3, '0') : card.localId
  return total ? `${number}/${total}` : number
}

function ownedSet(cards: BinderCardRow[], setId: string, language: CardLanguage, catalog: ExpansionCatalog): Set<string> {
  const ids = new Set<string>()
  for (const card of cards) {
    if (setIdFromCard(card.card_id) !== setId) continue
    if (catalog === 'jp' ? !isJapaneseCardId(card.card_id) : isJapaneseCardId(card.card_id)) continue
    if (card.language !== language) continue
    ids.add(card.card_id)
  }
  return ids
}

function ownedValue(
  cards: BinderCardRow[],
  lines: { cardId: string; language: CardLanguage; intercambio: number | null; quantity: number }[],
  setId: string,
  language: CardLanguage,
  catalog: ExpansionCatalog,
) {
  const unique = ownedSet(cards, setId, language, catalog).size
  let valueMxn = 0
  for (const line of lines) {
    if (setIdFromCard(line.cardId) !== setId) continue
    if (catalog === 'jp' ? !isJapaneseCardId(line.cardId) : isJapaneseCardId(line.cardId)) continue
    if (line.language !== language) continue
    valueMxn += (line.intercambio ?? 0) * line.quantity
  }
  return { unique, valueMxn }
}

function formatRelease(value: string, language: CardLanguage): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language === 'EN' || language === 'JP' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' }).format(date)
}
