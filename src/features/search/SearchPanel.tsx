import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { LoadError } from '../../components/LoadError'
import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { currencyToMxn, getFxRates, peekFxRates, type FxRates } from '../../services/fx'
import { loadPriceDeltas, orderTopGainers, type CachedQuote, type PriceDelta } from '../../services/priceHistory'
import type { CardLanguage, DisplayCurrency } from '../../engine/priceEngine'
import {
  loadFeaturedCards,
  readPreviousExploreBatch,
  writeExploreBatch,
  type FeaturedCard,
} from '../../services/sets'
import { getBilingualSets, type BilingualSet, type CardHit } from '../../services/tcgdex'
import { CompactFolderSelect } from '../binders/ActiveBinderBar'
import { CardGridSkeleton } from './CardGridSkeleton'
import { CardImage } from './CardImage'
import { useMarketImages } from './useMarketImages'
import { ExploreGrid, type ExploreCard } from './ExploreGrid'
import { lastFeatured, readFeatured, readHits, writeFeatured, writeHits } from './exploreCache'
import type { CardPreview } from './cardPreview'
import { collectorLabel } from '../../lib/collectorNumber'
import { rarityLabel } from '../../lib/rarity'
import { safeGetItem, safeSetItem } from '../../lib/storage'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { findPrintedCards, type ExploreLanguage } from './catalogSearch'
import { loadSearchQuotes } from './searchQuotes'
import { featuredHit, featuredNumber, featuredSetId, repriceFeatured, uniqueFeatured } from '@kardexia/shared/catalog/featured'

const RECENT_KEY = 'app-tcg.recentSearches.v1'
const SUGGEST_LIMIT = 10
const SUGGEST_DELAY_MS = 220
const EXPLORE_SEED_KEY = 'app-tcg.exploreSeed.v1'
const EXPLORE_SCROLL_KEY = 'app-tcg.exploreScroll.v1'
type SortKey = 'destacadas' | 'precio-desc' | 'precio-asc' | 'subidas' | 'nombre'

function freshExploreSeed(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function readExploreSeed(language: CardLanguage): string {
  const next = lastFeatured(language)?.seed ?? freshExploreSeed()
  writeExploreSeed(next)
  return next
}

function writeExploreSeed(seed: string) {
  try {
    sessionStorage.setItem(EXPLORE_SEED_KEY, seed)
  } catch {
    // El navegador puede bloquear sessionStorage.
  }
}

function readExploreScroll(): number {
  try {
    const saved = Number(sessionStorage.getItem(EXPLORE_SCROLL_KEY))
    return Number.isFinite(saved) && saved > 0 ? saved : 0
  } catch {
    return 0
  }
}

function writeExploreScroll(value: number) {
  try {
    sessionStorage.setItem(EXPLORE_SCROLL_KEY, String(Math.max(0, Math.round(value))))
  } catch {
    // El navegador puede bloquear sessionStorage.
  }
}

function readRecent(): string[] {
  try {
    const raw = safeGetItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 5)
  } catch {
    return []
  }
}

function writeRecent(items: string[]): string[] {
  const saved = items.slice(0, 5)
  try {
    safeSetItem(RECENT_KEY, JSON.stringify(saved))
  } catch {
    // El navegador puede bloquear localStorage.
  }
  return saved
}

function rememberSearch(term: string): string[] {
  const next = term.trim()
  if (next.length < 2) return readRecent()
  return writeRecent([next, ...readRecent().filter((item) => item.toLowerCase() !== next.toLowerCase())])
}

function forgetSearch(term: string): string[] {
  return writeRecent(readRecent().filter((item) => item.toLowerCase() !== term.trim().toLowerCase()))
}

export function SearchPanel({
  onOpenCard,
  hint,
  initialQuery = '',
  visible = true,
}: {
  onOpenCard: (preview: CardPreview) => void
  hint: string | null
  initialQuery?: string
  visible?: boolean
}) {
  const [query, setQuery] = useState(initialQuery)
  const [sets, setSets] = useState<BilingualSet[]>([])
  const [hits, setHits] = useState<CardHit[]>([])
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [featuredAttempt, setFeaturedAttempt] = useState(0)
  const [recent, setRecent] = useState<string[]>(readRecent)
  const { cardLang, currency } = usePreferences()
  const [exploreSeed, setExploreSeed] = useState(() => readExploreSeed(cardLang))
  const [featured, setFeatured] = useState<FeaturedCard[]>(() => readFeatured(cardLang, exploreSeed)?.cards ?? [])
  const [featuredStatus, setFeaturedStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const previousBatch = useRef<string[]>(readPreviousExploreBatch())
  const loadedOnce = useRef(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sort, setSort] = useState<SortKey>('destacadas')
  const [rarity, setRarity] = useState('todas')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [exploreLang, setExploreLang] = useState<ExploreLanguage>('western')
  const [quotes, setQuotes] = useState<Map<string, CachedQuote>>(new Map())
  const [quotesPending, setQuotesPending] = useState(false)
  const [deltas, setDeltas] = useState<Map<string, PriceDelta>>(new Map())
  const [fx, setFx] = useState(() => peekFxRates())
  const [menuOpen, setMenuOpen] = useState(false)
  const [committed, setCommitted] = useState(initialQuery.trim())
  const [suggestions, setSuggestions] = useState<CardHit[]>([])
  const [suggestQuery, setSuggestQuery] = useState('')
  const [suggestQuotes, setSuggestQuotes] = useState<Map<string, CachedQuote>>(new Map())
  const [activeIndex, setActiveIndex] = useState(-1)
  const [shownIds, setShownIds] = useState('')
  const searchBox = useRef<HTMLDivElement>(null)
  const money = useFormatMoney()
  const quoteLang: CardLanguage = exploreLang === 'jp' ? 'JP' : cardLang

  useEffect(() => {
    let active = true
    void getBilingualSets()
      .then((rows) => {
        if (active) setSets(rows)
      })
      .catch(() => {
        if (active) setSets([])
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const language: CardLanguage = exploreLang === 'jp' ? 'JP' : cardLang
    const saved = readFeatured(language, exploreSeed)
    if (saved) {
      setFeatured(saved.cards)
      setFeaturedStatus('ready')
      return
    }
    setFeatured([])
    setFeaturedStatus('loading')
    let started = false
    const showFirst = (rows: FeaturedCard[]) => {
      if (!active) return
      started = true
      setFeatured(uniqueFeatured(rows))
      setFeaturedStatus('ready')
    }
    // `Mezclar` ya tiene el catálogo en memoria: espera la mezcla completa para dar más variedad.
    const firstLoad = !loadedOnce.current
    void loadFeaturedCards(language, exploreSeed, previousBatch.current, firstLoad ? showFirst : undefined)
      .then((rows) => {
        if (!active) return
        loadedOnce.current = true
        const unique = uniqueFeatured(rows)
        previousBatch.current = unique.slice(0, 24).map((card) => card.id)
        writeExploreBatch(previousBatch.current)
        writeFeatured({ language, seed: exploreSeed, at: Date.now(), quoted: [], cards: unique })
        // Conserva los precios que ya se actualizaron en la primera pantalla.
        setFeatured((current) => {
          const prices = new Map(current.map((card) => [card.id, card]))
          return unique.map((card) => {
            const shown = prices.get(card.id)
            return shown?.priceMxn == null ? card : { ...card, priceMxn: shown.priceMxn, variantId: shown.variantId }
          })
        })
        setFeaturedStatus('ready')
      })
      .catch(() => {
        if (!active || started) return
        setFeatured([])
        setFeaturedStatus('error')
      })
    return () => {
      active = false
    }
  }, [cardLang, exploreLang, exploreSeed, featuredAttempt])

  // La caché puede tener precios de hace días: cada carta de Destacadas se vuelve a cotizar al aparecer en pantalla.
  const lotKey = `${quoteLang}:${exploreSeed}`
  const lot = useRef({ key: lotKey, asked: new Set<string>() })
  useEffect(() => {
    if (!shownIds) return
    if (lot.current.key !== lotKey) lot.current = { key: lotKey, asked: new Set() }
    const { asked } = lot.current
    const quoted = readFeatured(quoteLang, exploreSeed)?.quoted ?? []
    const wanted = new Set(shownIds.split(','))
    const pending = featured.filter((card) => wanted.has(card.id) && !asked.has(card.id) && !quoted.includes(card.id))
    if (pending.length === 0) return
    for (const card of pending) asked.add(card.id)
    const hits = pending.map(featuredHit)
    // Bajar en la lista no cancela lo pedido; otro lote o idioma sí.
    void loadSearchQuotes(hits, quoteLang, (next) => {
      if (lot.current.key === lotKey) setFeatured((current) => repriceFeatured(current, next))
    }, { sheetPrices: true })
      .then((next) => {
        const entry = readFeatured(quoteLang, exploreSeed)
        if (!entry) return
        writeFeatured({
          ...entry,
          quoted: [...new Set([...entry.quoted, ...hits.map((hit) => hit.id)])],
          cards: repriceFeatured(entry.cards, next),
        })
      })
      .catch(() => {
        // Destacadas conserva el precio del set si el lote híbrido no responde.
        for (const hit of hits) asked.delete(hit.id)
      })
  }, [shownIds, featured, lotKey, quoteLang, exploreSeed])

  const wasVisible = useRef(false)
  useEffect(() => {
    if (!visible) {
      wasVisible.current = false
      return
    }
    if (wasVisible.current) return
    wasVisible.current = true
    const saved = readExploreScroll()
    if (saved <= 0) return
    const restore = () => window.scrollTo(0, saved)
    const frame = window.requestAnimationFrame(() => {
      restore()
      window.requestAnimationFrame(restore)
    })
    const timer = window.setTimeout(restore, 40)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [visible])

  useEffect(() => {
    return () => writeExploreScroll(window.scrollY)
  }, [])

  useEffect(() => {
    let active = true
    void getFxRates().then((rates) => {
      if (active) setFx(rates)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const next = committed.trim()
    const key = catalogKey(exploreLang, cardLang, next)
    if (next.length < 2) {
      setHits([])
      setStatus('idle')
      setError(null)
      return
    }
    const cached = readHits(key)
    if (cached) {
      setHits(cached)
      setStatus('ready')
      setError(null)
      return
    }
    let active = true
    setHits([])
    setStatus('loading')
    setError(null)
    void findPrintedCards(next, sets, quoteLang)
      .then((rows) => {
        if (!active) return
        // Sin expansiones cargadas la búsqueda no reconoce sets: ese resultado no se guarda.
        if (sets.length > 0) writeHits(key, rows)
        setHits(rows)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setHits([])
        setStatus('error')
        setError(friendlyError(reason, 'No pude buscar cartas.'))
      })
    return () => {
      active = false
    }
  }, [committed, sets, cardLang, exploreLang, quoteLang, attempt])

  useEffect(() => {
    const next = query.trim()
    setActiveIndex(-1)
    if (next.length < 2) {
      setSuggestions([])
      setSuggestQuotes(new Map())
      return
    }
    let active = true
    const handle = window.setTimeout(() => {
      const key = catalogKey(exploreLang, cardLang, next)
      const cached = readHits(key)
      void (cached ? Promise.resolve(cached) : findPrintedCards(next, sets, quoteLang))
        .then((rows) => {
          if (!active) return
          if (sets.length > 0) writeHits(key, rows)
          setSuggestQuery(next)
          setSuggestions(rows.slice(0, SUGGEST_LIMIT))
        })
        .catch(() => {
          if (!active) return
          setSuggestQuery(next)
          setSuggestions([])
        })
    }, SUGGEST_DELAY_MS)
    return () => {
      active = false
      window.clearTimeout(handle)
    }
  }, [query, sets, cardLang, exploreLang, quoteLang])

  useEffect(() => {
    if (suggestions.length === 0) return
    let active = true
    void loadSearchQuotes(suggestions, quoteLang, (next) => {
      if (active) setSuggestQuotes(next)
    }, { sheetPrices: true }).catch(() => {
      // La fila sigue visible con el nombre y la imagen de TCGdex.
    })
    return () => {
      active = false
    }
  }, [suggestions, quoteLang])

  useEffect(() => {
    if (activeIndex < 0) return
    document.getElementById(`card-suggest-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  useEffect(() => {
    if (!menuOpen) return
    function onPointer(event: PointerEvent) {
      if (!searchBox.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [menuOpen])

  const inputsEmpty = query.trim() === ''
  const showingResults = query.trim().length >= 2 && query.trim() === committed.trim()
  const suggestReady = suggestQuery === query.trim()
  const suggestionRows = suggestReady ? suggestions : []
  const { images: suggestImages } = useMarketImages(suggestionRows)
  const menuItems = inputsEmpty ? recent : suggestionRows
  const showRecent = menuOpen && inputsEmpty && recent.length > 0
  const showSuggest = menuOpen && !inputsEmpty && query.trim().length >= 2
  const filterCount =
    Number(sort !== 'destacadas') +
    Number(rarity !== 'todas') +
    Number(minPrice.trim() !== '') +
    Number(maxPrice.trim() !== '') +
    Number(exploreLang !== 'western')
  const officialTotals = useMemo(() => new Map(sets.map((set) => [set.id, set.officialCount ?? set.cardCount])), [sets])
  const exploreCards = useMemo(() => {
    const source: (ExploreCard & { rank: number })[] = !showingResults
      ? featured.map((card, index) => ({
          id: card.id,
          name: card.name,
          localId: card.localId,
          numberLabel: featuredNumber(card, officialTotals),
          setId: featuredSetId(card.id),
          setName: card.setName,
          imageUrl: card.imageUrl,
          imageFallbackUrl: card.imageFallbackUrl,
          imageEs: card.imageUrl,
          imageEn: card.imageFallbackUrl,
          rarity: card.rarity,
          priceMxn: card.priceMxn,
          variantId: card.variantId,
          language: exploreLang === 'jp' ? 'JP' : cardLang,
          rank: index,
        }))
      : hits.map((hit, index) => {
          const quote = quotes.get(hit.id)
          return {
            id: hit.id,
            name: quotes.get(hit.id)?.label || hit.name,
            nameEn: quotes.get(hit.id)?.label || hit.nameEn,
            localId: hit.localId,
            numberLabel: hit.numberLabel,
            setId: hit.setId,
            setName: hit.setName,
            setNameEn: hit.setNameEn,
            imageUrl: hit.imageUrl,
            imageFallbackUrl: hit.imageMarket || hit.imageFallbackUrl,
            imageEs: hit.imageEs,
            imageEn: hit.imageEn,
            imageMarket: hit.imageMarket ?? null,
            rarity: quote?.rarity ?? null,
            priceMxn: quote?.priceMxn ?? null,
            variantId: quote?.variantId,
            pricePending: quotesPending && quote?.priceMxn == null,
            language: exploreLang === 'jp' ? 'JP' : cardLang,
            rank: index,
          }
        })
    const minMxn = boundToMxn(minPrice, currency, fx)
    const maxMxn = boundToMxn(maxPrice, currency, fx)
    const filtered = source.filter((card) => {
      if (rarity !== 'todas' && rarityLabel(card.rarity, 'ES-LATAM') !== rarity) return false
      if (minMxn != null && (card.priceMxn == null || card.priceMxn < minMxn)) return false
      if (maxMxn != null && (card.priceMxn == null || card.priceMxn > maxMxn)) return false
      return true
    })
    const priced = sort === 'precio-asc' ? filtered.filter((card) => card.priceMxn != null && card.priceMxn > 0) : filtered
    const sorted = [...priced]
    if (sort === 'precio-desc') sorted.sort((left, right) => (right.priceMxn ?? -1) - (left.priceMxn ?? -1))
    else if (sort === 'precio-asc') {
      sorted.sort((left, right) => (left.priceMxn ?? 0) - (right.priceMxn ?? 0))
    } else if (sort === 'nombre') sorted.sort((left, right) => left.name.localeCompare(right.name, 'es'))
    else if (sort === 'subidas') {
      const gainers = orderTopGainers(sorted, deltas)
      if (gainers) return gainers
      sorted.sort((left, right) => left.rank - right.rank)
    } else sorted.sort((left, right) => left.rank - right.rank)
    return sorted
  }, [cardLang, currency, deltas, exploreLang, featured, fx, hits, maxPrice, minPrice, officialTotals, quotes, quotesPending, rarity, showingResults, sort])
  const rarities = useMemo(() => {
    // La clave es el nombre en español: `Double Rare` y `Rara Doble` son la misma opción.
    const names = new Map<string, string>()
    for (const card of showingResults ? hits : featured) {
      const label = inputsEmpty ? (card as FeaturedCard).rarity : quotes.get(card.id)?.rarity
      const key = rarityLabel(label, 'ES-LATAM')
      if (key && !names.has(key)) names.set(key, rarityLabel(label, cardLang))
    }
    return [...names].sort((left, right) => left[1].localeCompare(right[1], 'es'))
  }, [cardLang, featured, hits, quotes, showingResults])

  useEffect(() => {
    const ids = (showingResults ? hits : featured).map((card) => card.id)
    if (ids.length === 0) return
    let active = true
    void loadPriceDeltas(ids, quoteLang).then((next) => {
      if (active) setDeltas(next)
    })
    return () => {
      active = false
    }
  }, [quoteLang, featured, hits, showingResults])

  useEffect(() => {
    setRarity('todas')
  }, [query, cardLang, exploreLang])

  useEffect(() => {
    if (hits.length === 0) {
      setQuotes(new Map())
      setQuotesPending(false)
      return
    }
    let active = true
    setQuotesPending(true)
    void loadSearchQuotes(hits, quoteLang, (next) => {
      if (active) setQuotes(next)
    }, { sheetPrices: true })
      .then((next) => {
        if (!active) return
        setQuotes(next)
        setQuotesPending(false)
      })
      .catch(() => {
        if (active) setQuotesPending(false)
      })
    return () => {
      active = false
    }
  }, [quoteLang, hits])

  function runSearch(term: string) {
    const next = term.trim()
    setMenuOpen(false)
    setActiveIndex(-1)
    setQuery(next)
    setCommitted(next)
    if (next.length >= 2) setRecent(rememberSearch(next))
  }

  function clearQuery() {
    setQuery('')
    setCommitted('')
    setSuggestions([])
    setActiveIndex(-1)
    setMenuOpen(readRecent().length > 0)
  }

  function keepSearch() {
    const next = query.trim()
    if (next.length < 2) return
    setRecent(rememberSearch(next))
  }

  function openSuggestion(hit: CardHit) {
    const quote = suggestQuotes.get(hit.id)
    keepSearch()
    setMenuOpen(false)
    setActiveIndex(-1)
    writeExploreScroll(window.scrollY)
    onOpenCard({
      id: hit.id,
      name: quote?.label || hit.name,
      imageUrl: hit.imageUrl,
      imageFallbackUrl: suggestImages.get(hit.id) || hit.imageMarket || hit.imageFallbackUrl,
      setName: hit.setName,
      numberLabel: hit.numberLabel,
      rarity: quote?.rarity ?? null,
      priceMxn: quote?.priceMxn ?? null,
      variantId: quote?.variantId,
      language: exploreLang === 'jp' ? 'JP' : cardLang,
    })
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setMenuOpen(false)
      setActiveIndex(-1)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (menuItems.length === 0) return
      event.preventDefault()
      setMenuOpen(true)
      const delta = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => {
        const next = current + delta
        if (next < 0) return menuItems.length - 1
        if (next >= menuItems.length) return 0
        return next
      })
      return
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (showSuggest && activeIndex >= 0 && suggestionRows[activeIndex]) {
      openSuggestion(suggestionRows[activeIndex])
      return
    }
    if (showRecent && activeIndex >= 0 && recent[activeIndex]) {
      runSearch(recent[activeIndex])
      return
    }
    runSearch(query)
  }

  const wide = useMediaQuery('(min-width: 768px)')
  const resultLabel = `${plural(exploreCards.length, 'resultado')} para "${query.trim()}"`

  return (
    <section aria-label="Buscar cartas" hidden={!visible}>
      <div className="mt-3 flex items-center gap-2">
        <div ref={searchBox} className="relative min-w-0 flex-1">
          <button
            type="button"
            aria-label="Buscar"
            onClick={() => runSearch(query)}
            className="tap absolute top-1/2 left-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-paper"
          >
            <Search size={16} aria-hidden="true" />
          </button>
          <input
            id="card-query"
            name="kardexia-card-query"
            type="text"
            role="combobox"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            aria-expanded={showRecent || showSuggest}
            aria-controls="card-search-menu"
            aria-activedescendant={activeIndex >= 0 ? `card-suggest-${activeIndex}` : undefined}
            aria-autocomplete="list"
            onChange={(event) => {
              setQuery(event.target.value)
              setMenuOpen(true)
            }}
            onKeyDown={onSearchKey}
            onFocus={() => setMenuOpen(true)}
            placeholder={wide ? 'Nombre, número o expansión' : 'Buscar carta'}
            aria-label="Buscar por nombre, número o expansión"
            className="h-10 w-full rounded-full border border-line bg-surface py-2 pr-10 pl-9 text-sm text-paper outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={clearQuery}
              aria-label="Limpiar búsqueda"
              className="tap absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-paper"
            >
              <X size={15} />
            </button>
          ) : null}
          {showRecent ? (
            <div id="card-search-menu" className="absolute z-20 mt-1 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
              <div className="flex items-center justify-between px-3 pt-2 pb-1">
                <span className="text-[11px] tracking-wide text-muted uppercase">Recientes</span>
                <button
                  type="button"
                  onClick={() => {
                    setRecent(writeRecent([]))
                    setMenuOpen(false)
                  }}
                  className="text-xs text-muted hover:text-paper"
                >
                  Limpiar
                </button>
              </div>
              <ul className="pb-1" role="listbox">
                {recent.map((term, index) => (
                  <li key={term} className="flex items-center">
                    <button
                      id={`card-suggest-${index}`}
                      type="button"
                      role="option"
                      aria-selected={activeIndex === index}
                      onClick={() => runSearch(term)}
                      className={`min-w-0 flex-1 truncate px-3 py-2 text-left text-sm text-paper hover:bg-subtle ${activeIndex === index ? 'bg-subtle' : ''}`}
                    >
                      {term}
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar ${term}`}
                      onClick={() => {
                        const next = forgetSearch(term)
                        setRecent(next)
                        if (next.length === 0) setMenuOpen(false)
                        if (activeIndex >= next.length) setActiveIndex(next.length - 1)
                      }}
                      className="grid h-8 w-8 shrink-0 place-items-center text-muted hover:text-paper"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {showSuggest ? (
            <div id="card-search-menu" className="absolute z-20 mt-1 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
              {suggestionRows.length === 0 ? (
                <p className="px-3 py-3 text-sm text-muted">{suggestReady ? 'Sin coincidencias' : 'Buscando…'}</p>
              ) : (
                <ul className="max-h-80 overflow-y-auto scroll-smooth" role="listbox">
                  {suggestionRows.map((hit, index) => {
                    const quote = suggestQuotes.get(hit.id)
                    const name = quote?.label || hit.name
                    const meta = [hit.setName, rarityLabel(quote?.rarity, cardLang), collectorLabel(hit.numberLabel)].filter((part) => part.trim().length > 0).join(' • ')
                    const imageLang = exploreLang === 'jp' ? 'JP' : cardLang
                    return (
                      <li key={hit.id} className="border-b border-line last:border-b-0">
                        <button
                          id={`card-suggest-${index}`}
                          type="button"
                          role="option"
                          aria-selected={activeIndex === index}
                          onClick={() => openSuggestion(hit)}
                          className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-subtle ${activeIndex === index ? 'bg-subtle' : ''}`}
                        >
                          <CardImage
                            key={`${hit.id}-${imageLang}`}
                            framed
                            compact
                            src={hit.imageUrl}
                            fallbackSrc={hit.imageFallbackUrl}
                            imageMarket={suggestImages.get(hit.id) ?? hit.imageMarket}
                            lang={imageLang}
                            name={name}
                            number={hit.numberLabel}
                            className="aspect-[5/7] w-9 shrink-0 rounded"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="line-clamp-1 text-sm font-semibold text-paper">{name}</span>
                              {imageLang === 'JP' ? (
                                <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-mono text-[10px] text-muted">JP</span>
                              ) : null}
                            </span>
                            <span className="mt-0.5 block line-clamp-1 text-xs text-muted">{meta}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-label="Filtros"
          onClick={() => setFiltersOpen((open) => !open)}
          className="relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-subtle px-3 text-sm text-paper hover:bg-subtle-hover"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Filtros</span>
          {filterCount > 0 ? (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1 font-mono text-[10px] font-bold text-accent-fg tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </button>
        <CompactFolderSelect />
      </div>
      {filtersOpen ? (
        <div className="mt-2 grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-muted">
            Idioma
            <select
              value={exploreLang}
              onChange={(event) => setExploreLang(event.target.value as ExploreLanguage)}
              className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper"
            >
              <option value="western">Occidental (EN / ES-LATAM)</option>
              <option value="jp">Japonés (JP)</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            Ordenar
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper"
            >
              <option value="destacadas">Destacadas</option>
              <option value="precio-desc">Mayor precio</option>
              <option value="precio-asc">Menor precio</option>
              <option value="subidas">Top subidas</option>
              <option value="nombre">Nombre A-Z</option>
            </select>
          </label>
          <label className="text-xs text-muted">
            Rareza
            <select
              value={rarity}
              onChange={(event) => setRarity(event.target.value)}
              className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper"
            >
              <option value="todas">Todas</option>
              {rarities.map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-muted">
            Precio mín. ({currency})
            <input
              inputMode="decimal"
              value={minPrice}
              onChange={(event) => setMinPrice(event.target.value)}
              className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper tabular-nums"
            />
          </label>
          <label className="text-xs text-muted">
            Precio máx. ({currency})
            <input
              inputMode="decimal"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
              className="mt-1 w-full rounded-lg border border-line bg-subtle px-2 py-2 text-sm text-paper tabular-nums"
            />
          </label>
        </div>
      ) : null}

      <div className="mt-2 flex min-h-8 items-center justify-between gap-3">
        {!showingResults ? (
          <>
            <p className="text-sm font-medium text-paper">Destacadas</p>
            <button
              type="button"
              onClick={() => {
                const next = freshExploreSeed()
                writeExploreSeed(next)
                writeExploreScroll(0)
                setExploreSeed(next)
              }}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-subtle px-2.5 text-xs text-paper hover:bg-subtle-hover"
            >
              <RefreshCw size={13} aria-hidden="true" />
              Mezclar
            </button>
          </>
        ) : (
          <>
            <p className="min-w-0 truncate text-sm text-muted tabular-nums">
              {status === 'loading' ? 'Buscando…' : status === 'ready' ? resultLabel : query.trim()}
            </p>
            <button type="button" onClick={clearQuery} className="shrink-0 text-sm text-accent-text">
              Limpiar
            </button>
          </>
        )}
      </div>

      {hint ? <p className="border-b border-line py-2 font-mono text-[11px] text-lime">{hint}</p> : null}

      {!showingResults ? (
        <div className="pb-4">
          {featuredStatus === 'loading' && featured.length === 0 ? <CardGridSkeleton /> : null}
          {featuredStatus === 'error' ? (
            <LoadError
              message="No pude cargar las destacadas. Revisa tu conexión."
              onRetry={() => {
                setFeaturedStatus('loading')
                setFeaturedAttempt((value) => value + 1)
              }}
            />
          ) : null}
          {featuredStatus === 'ready' && exploreCards.length === 0 ? (
            <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
          ) : null}
          <ExploreGrid
            cards={exploreCards}
            deltas={deltas}
            money={money}
            onShown={setShownIds}
            onOpenCard={(preview) => {
              writeExploreScroll(window.scrollY)
              onOpenCard(preview)
            }}
          />
        </div>
      ) : null}

      {showingResults && status === 'loading' && hits.length === 0 ? <CardGridSkeleton /> : null}
      {showingResults && status === 'error' ? <LoadError message={error ?? 'No pude buscar cartas.'} onRetry={() => setAttempt((value) => value + 1)} /> : null}
      {showingResults && status === 'ready' && hits.length === 0 ? (
        <p className="py-3 text-sm text-muted">
          Sin resultados en {exploreLang === 'jp' ? 'japonés' : cardLang === 'EN' ? 'inglés' : 'español'}.
        </p>
      ) : null}
      {showingResults && status === 'ready' && hits.length > 0 && exploreCards.length === 0 ? (
        <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
      ) : null}

      {showingResults && (status === 'ready' || hits.length > 0) ? (
        <ExploreGrid
          cards={exploreCards}
          deltas={deltas}
          money={money}
          onOpenCard={(preview) => {
            keepSearch()
            writeExploreScroll(window.scrollY)
            onOpenCard(preview)
          }}
        />
      ) : null}
    </section>
  )
}

function catalogKey(exploreLang: ExploreLanguage, cardLang: CardLanguage, query: string): string {
  return `${exploreLang}:${cardLang}:${query.trim().toLowerCase()}`
}

function boundToMxn(raw: string, currency: DisplayCurrency, fx: FxRates): number | null {
  const parsed = Number(raw.replace(',', '.'))
  if (!raw.trim() || !Number.isFinite(parsed) || parsed < 0) return null
  return currencyToMxn(parsed, currency, fx)
}
