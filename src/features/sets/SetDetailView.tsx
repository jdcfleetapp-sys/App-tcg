import { FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  addToActiveBinder,
  changeCardQuantity,
  useActiveBinder,
} from '../../context/activeBinder'
import { useAuthDialog } from '../../context/authDialog'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { calculateCardPrices, type CardLanguage } from '../../engine/priceEngine'
import { getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import type { BinderCardRow } from '../../services/binders'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import {
  cardImageFromTcgcsv,
  cardImageSources,
  collectionTarget,
  getJapaneseSetCards,
  getSetCards,
  loadSetCardImages,
  loadSetQuotes,
  quoteForCard,
  setIdFromCard,
  type CatalogSet,
  type SetCard,
  type SetQuote,
} from '../../services/sets'
import type { ExpansionCatalog } from './expansionRoute'
import { QuantityStepper } from '../binders/BinderBody'
import { useBinderQuotes } from '../binders/useBinderQuotes'
import { CardGridSkeleton } from '../search/CardGridSkeleton'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { SetChecklistModal } from './SetChecklistModal'
import { SetLogo } from './SetLogo'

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
  const [fx, setFx] = useState<FxRates>(() => peekFxRates())
  const [checklistOpen, setChecklistOpen] = useState(false)
  const ownedIds = useMemo(() => ownedSet(binder.cards, set.id, viewLang, catalog), [binder.cards, catalog, set.id, viewLang])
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

  const needle = fold(query)
  const shown = cards
    .filter((card) => {
      if (viewLang === 'EN' && !card.nameEn) return false
      const has = ownedIds.has(card.id)
      if (own === 'tengo' && !has) return false
      if (own === 'faltan' && has) return false
      if (!needle) return true
      const name = viewLang === 'EN' ? card.nameEn : card.name
      return fold(name).includes(needle) || fold(card.nameEn).includes(needle) || fold(card.localId).includes(needle) || fold(card.numberLabel).includes(needle)
    })
    .sort((left, right) => {
      if (sort === 'numero') return 0
      const leftPrice = priceMxn(left, quotesBySet, viewLang, fx)
      const rightPrice = priceMxn(right, quotesBySet, viewLang, fx)
      if (leftPrice == null && rightPrice == null) return 0
      if (leftPrice == null) return 1
      if (rightPrice == null) return -1
      return sort === 'precio-desc' ? rightPrice - leftPrice : leftPrice - rightPrice
    })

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
            {owned.unique} / {target ?? '—'}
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
        cards={cards}
        quotes={quotesBySet}
        ownedIds={ownedIds}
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
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {shown.map((card) => {
          const stack = stackFor(binder.cards, card.id, viewLang)
          const displayName = viewLang === 'EN' ? card.nameEn : card.name
          const sources = cardImageSources(card, viewLang)
          const quote = quoteForCard(card, quotesBySet)
          const price = priceMxn(card, quotesBySet, viewLang, fx)
          const quantity = stack?.quantity ?? 0
          return (
            <li key={card.id} className={`flex flex-col overflow-hidden rounded-xl border bg-surface ${quantity > 0 ? 'border-accent-text' : 'border-line'}`}>
              <button
                type="button"
                onClick={() =>
                  onOpenCard({
                    id: card.id,
                    name: displayName,
                    imageUrl: sources[0] ?? null,
                    imageFallbackUrl: sources[1] ?? null,
                    setName: title,
                    numberLabel: card.numberLabel,
                    rarity: quote?.rarity ?? null,
                    priceMxn: price,
                  })
                }
                className="block w-full text-left"
              >
                <CardImage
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
                  onClick={() =>
                    onOpenCard({
                      id: card.id,
                      name: displayName,
                      imageUrl: sources[0] ?? null,
                      imageFallbackUrl: sources[1] ?? null,
                      setName: title,
                      numberLabel: card.numberLabel,
                      rarity: quote?.rarity ?? null,
                      priceMxn: price,
                    })
                  }
                  className="min-w-0 text-left"
                >
                  <p className="truncate text-sm font-semibold text-paper">{displayName}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {numberLine(card, target)}
                    {quote?.rarity ? ` · ${rarityLabel(quote.rarity, viewLang)}` : ''}
                  </p>
                </button>
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-sm font-bold tabular-nums ${price == null ? 'text-muted' : 'text-paper'}`}>{money(price)}</p>
                  <CopyStepper
                    cardId={card.id}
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
    </section>
  )
}

function CopyStepper({
  cardId,
  signedIn,
  language,
  quantity,
  rowId,
}: {
  cardId: string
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
        await addToActiveBinder({ cardId, language, condition: 'NM', variant: 'normal', quantity: next })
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
          className="grid h-7 w-7 place-items-center rounded-full border border-line bg-ink font-display text-lg leading-none text-paper"
        >
          +
        </button>
      ) : (
        <QuantityStepper
          className="inline-flex items-center rounded-full border border-line bg-ink"
          quantity={quantity}
          pending={pending}
          onChange={(next) => void change(next)}
        />
      )}
      {error ? <p className="mt-1 max-w-24 font-mono text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}

function priceMxn(card: SetCard, quotes: SetQuote[], language: CardLanguage, fx: FxRates): number | null {
  const quote = quoteForCard(card, quotes)
  if (!quote?.marketUsd) return null
  return calculateCardPrices({
    tcgUsd: quote.marketUsd,
    marketUsd: quote.marketUsd,
    cmEur: null,
    usdToMxn: fx.usdToMxn,
    eurToMxn: fx.eurToMxn,
    rarity: quote.rarity,
    condition: 'NM',
    language,
  }).intercambio
}

function numberLine(card: SetCard, total: number | null): string {
  const number = /^\d+$/.test(card.localId) ? card.localId.padStart(3, '0') : card.localId
  return total ? `${number}/${total}` : number
}

function rarityLabel(rarity: string, language: CardLanguage): string {
  if (language === 'EN' || language === 'JP') return rarity
  const key = rarity.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return RARITY_ES[key] ?? rarity
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

const RARITY_ES: Record<string, string> = {
  common: 'Común',
  uncommon: 'Infrecuente',
  rare: 'Rara',
  'rare holo': 'Rara Holo',
  'double rare': 'Doble Rara',
  'ultra rare': 'Ultra Rara',
  'illustration rare': 'Ilustración Rara',
  'special illustration rare': 'Ilustración Rara Especial',
  'hyper rare': 'Hiper Rara',
  'ace spec rare': 'ACE SPEC',
  promo: 'Promo',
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

function stackFor(cards: BinderCardRow[], cardId: string, language: CardLanguage): BinderCardRow | null {
  return (
    cards.find((card) => card.card_id === cardId && card.language === language && card.variant === 'normal' && card.condition === 'NM') ??
    cards.find((card) => card.card_id === cardId && card.language === language) ??
    null
  )
}

function formatRelease(value: string, language: CardLanguage): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language === 'EN' || language === 'JP' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' }).format(date)
}
