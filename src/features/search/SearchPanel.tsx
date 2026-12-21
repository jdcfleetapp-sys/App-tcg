import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { getFxRates, peekFxRates } from '../../services/fx'
import { loadPriceDeltas, type CachedQuote, type PriceDelta } from '../../services/priceHistory'
import type { CardLanguage } from '../../engine/priceEngine'
import { getJapaneseSetCards, listJapaneseSetSeries, loadFeaturedCards, loadSetQuotes, quoteForCard, type FeaturedCard } from '../../services/sets'
import { getBilingualSets, searchCards, searchJapaneseCards, type BilingualSet, type CardHit } from '../../services/tcgdex'
import { calculateCardPrices } from '../../engine/priceEngine'
import { CompactFolderSelect } from '../binders/ActiveBinderBar'
import { CardGridSkeleton } from './CardGridSkeleton'
import { ExploreGrid, type ExploreCard } from './ExploreGrid'
import type { CardPreview } from './cardPreview'
import { loadSearchQuotes } from './searchQuotes'

const RECENT_KEY = 'app-tcg.recentSearches.v1'
const EXPLORE_SEED_KEY = 'app-tcg.exploreSeed.v1'
const EXPLORE_SCROLL_KEY = 'app-tcg.exploreScroll.v1'
type SortKey = 'destacadas' | 'precio-desc' | 'precio-asc' | 'nombre'
type ExploreLanguage = 'western' | 'jp'

function readExploreSeed(): string {
  try {
    const saved = sessionStorage.getItem(EXPLORE_SEED_KEY)
    if (saved) return saved
    const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    sessionStorage.setItem(EXPLORE_SEED_KEY, next)
    return next
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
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
    const raw = localStorage.getItem(RECENT_KEY)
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

function rememberSearch(term: string): string[] {
  const next = term.trim()
  if (next.length < 2) return readRecent()
  const saved = [next, ...readRecent().filter((item) => item.toLowerCase() !== next.toLowerCase())].slice(0, 5)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(saved))
  } catch {
    // El navegador puede bloquear localStorage.
  }
  return saved
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function resolveSearch(query: string, sets: BilingualSet[]): { name: string; setId: string | null } {
  const trimmed = query.trim()
  const folded = fold(trimmed)
  if (folded.length < 2) return { name: trimmed, setId: null }
  let best: { set: BilingualSet; key: string } | null = null
  for (const set of sets) {
    for (const label of [set.nameEs, set.nameEn, set.id]) {
      const key = fold(label)
      if (key.length < 3) continue
      if (folded === key) return { name: '', setId: set.id }
      const contained = folded.endsWith(` ${key}`) || folded.startsWith(`${key} `)
      if (contained && (!best || key.length > best.key.length)) best = { set, key }
    }
  }
  if (!best) return { name: trimmed, setId: null }
  const name = trimmed
    .replace(new RegExp(best.set.nameEs.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
    .replace(new RegExp(best.set.nameEn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')
    .replace(new RegExp(`\\b${best.set.id}\\b`, 'i'), '')
    .trim()
  return { name, setId: best.set.id }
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
  const [recent, setRecent] = useState<string[]>(readRecent)
  const [featured, setFeatured] = useState<FeaturedCard[]>([])
  const [featuredStatus, setFeaturedStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [exploreSeed, setExploreSeed] = useState(readExploreSeed)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sort, setSort] = useState<SortKey>('destacadas')
  const [rarity, setRarity] = useState('todas')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [exploreLang, setExploreLang] = useState<ExploreLanguage>('western')
  const [quotes, setQuotes] = useState<Map<string, CachedQuote>>(new Map())
  const [quotesPending, setQuotesPending] = useState(false)
  const [deltas, setDeltas] = useState<Map<string, PriceDelta>>(new Map())
  const [usdToMxn, setUsdToMxn] = useState(() => peekFxRates().usdToMxn)
  const [recentOpen, setRecentOpen] = useState(false)
  const instantRef = useRef(false)
  const searchBox = useRef<HTMLDivElement>(null)
  const { cardLang, currency } = usePreferences()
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
    setFeaturedStatus('loading')
    const load =
      exploreLang === 'jp'
        ? loadJapaneseFeatured()
        : loadFeaturedCards(cardLang, exploreSeed)
    void load
      .then((rows) => {
        if (!active) return
        setFeatured(rows)
        setFeaturedStatus('ready')
      })
      .catch(() => {
        if (!active) return
        setFeatured([])
        setFeaturedStatus('error')
      })
    return () => {
      active = false
    }
  }, [cardLang, exploreLang, exploreSeed])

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
      if (active) setUsdToMxn(rates.usdToMxn)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const instant = instantRef.current
    instantRef.current = false
    const handle = window.setTimeout(() => {
      const next = query.trim()
      const resolved = resolveSearch(next, sets)
      if (!active) return
      if (resolved.name.length < 2 && !resolved.setId) {
        setHits([])
        setStatus('idle')
        setError(null)
        return
      }
      if (next.length >= 2) setRecent(rememberSearch(next))

      setStatus('loading')
      setError(null)
      const request = exploreLang === 'jp' ? searchJapaneseCards(resolved.name || query.trim(), resolved.setId) : searchCards(resolved.name, resolved.setId, cardLang)
      void request
        .then((rows) => {
          if (!active) return
          setHits(rows)
          setStatus('ready')
        })
        .catch((reason: unknown) => {
          if (!active) return
          setHits([])
          setStatus('error')
          setError(reason instanceof Error ? reason.message : 'No pude buscar cartas.')
        })
    }, instant ? 0 : 350)

    return () => {
      active = false
      window.clearTimeout(handle)
    }
  }, [query, sets, cardLang, exploreLang])

  useEffect(() => {
    if (!recentOpen) return
    function onPointer(event: PointerEvent) {
      if (!searchBox.current?.contains(event.target as Node)) setRecentOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [recentOpen])

  const inputsEmpty = query.trim() === ''
  const filterCount =
    Number(sort !== 'destacadas') +
    Number(rarity !== 'todas') +
    Number(minPrice.trim() !== '') +
    Number(maxPrice.trim() !== '') +
    Number(exploreLang !== 'western')
  const exploreCards = useMemo(() => {
    const source: (ExploreCard & { rank: number })[] = inputsEmpty
      ? featured.map((card, index) => ({
          id: card.id,
          name: card.name,
          localId: card.localId,
          numberLabel: card.numberLabel,
          setId: card.id.startsWith('ja:')
            ? card.id.slice(3, Math.max(3, card.id.lastIndexOf('-'))) || undefined
            : card.id.slice(0, Math.max(0, card.id.lastIndexOf('-'))) || undefined,
          setName: card.setName,
          imageUrl: card.imageUrl,
          imageFallbackUrl: card.imageFallbackUrl,
          rarity: card.rarity,
          priceMxn: card.priceMxn,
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
            pricePending: quotesPending && quote?.priceMxn == null,
            language: exploreLang === 'jp' ? 'JP' : cardLang,
            rank: index,
          }
        })
    const minMxn = boundToMxn(minPrice, currency, usdToMxn)
    const maxMxn = boundToMxn(maxPrice, currency, usdToMxn)
    const wanted = fold(rarity)
    const filtered = source.filter((card) => {
      if (wanted !== 'todas' && fold(card.rarity ?? '') !== wanted) return false
      if (minMxn != null && (card.priceMxn == null || card.priceMxn < minMxn)) return false
      if (maxMxn != null && (card.priceMxn == null || card.priceMxn > maxMxn)) return false
      return true
    })
    const sorted = [...filtered]
    if (sort === 'precio-desc') sorted.sort((left, right) => (right.priceMxn ?? -1) - (left.priceMxn ?? -1))
    else if (sort === 'precio-asc') {
      sorted.sort((left, right) => (left.priceMxn ?? Number.POSITIVE_INFINITY) - (right.priceMxn ?? Number.POSITIVE_INFINITY))
    } else if (sort === 'nombre') sorted.sort((left, right) => left.name.localeCompare(right.name, 'es'))
    else sorted.sort((left, right) => left.rank - right.rank)
    return sorted
  }, [cardLang, currency, exploreLang, featured, hits, inputsEmpty, maxPrice, minPrice, quotes, quotesPending, rarity, sort, usdToMxn])
  const rarities = useMemo(() => {
    const names = new Set<string>()
    for (const card of inputsEmpty ? featured : hits) {
      const label = inputsEmpty ? (card as FeaturedCard).rarity : quotes.get(card.id)?.rarity
      if (label?.trim()) names.add(label.trim())
    }
    return [...names].sort((left, right) => left.localeCompare(right, 'es'))
  }, [featured, hits, inputsEmpty, quotes])

  useEffect(() => {
    const ids = (inputsEmpty ? featured : hits).map((card) => card.id)
    if (ids.length === 0) return
    let active = true
    void loadPriceDeltas(ids, quoteLang).then((next) => {
      if (active) setDeltas(next)
    })
    return () => {
      active = false
    }
  }, [quoteLang, featured, hits, inputsEmpty])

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
    })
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
    instantRef.current = true
    setRecentOpen(false)
    setQuery(term)
  }

  function clearQuery() {
    setQuery('')
    setRecentOpen(false)
  }

  const resultLabel = `${exploreCards.length} ${exploreCards.length === 1 ? 'resultado' : 'resultados'} para "${query.trim()}"`

  return (
    <section aria-label="Buscar cartas" hidden={!visible}>
      <div className="mt-3 flex items-center gap-2">
        <div ref={searchBox} className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" size={16} aria-hidden="true" />
          <input
            id="card-query"
            type="search"
            enterKeyHint="search"
            autoCapitalize="none"
            autoCorrect="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => {
              if (query.trim() === '' && recent.length > 0) setRecentOpen(true)
            }}
            placeholder="Nombre, número o expansión"
            aria-label="Buscar por nombre, número o expansión"
            className="h-10 w-full rounded-full border border-line bg-surface py-2 pr-10 pl-9 text-sm text-paper outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={clearQuery}
              aria-label="Limpiar búsqueda"
              className="absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-paper"
            >
              <X size={15} />
            </button>
          ) : null}
          {recentOpen && inputsEmpty && recent.length > 0 ? (
            <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-2xl border border-line bg-surface py-1 shadow-lg">
              {recent.map((term) => (
                <li key={term}>
                  <button
                    type="button"
                    onClick={() => runSearch(term)}
                    className="block w-full px-3 py-2 text-left text-sm text-paper hover:bg-subtle"
                  >
                    {term}
                  </button>
                </li>
              ))}
            </ul>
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
              <option value="precio-desc">Precio: mayor a menor</option>
              <option value="precio-asc">Precio: menor a mayor</option>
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
              {rarities.map((item) => (
                <option key={item} value={item}>
                  {item}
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
        {inputsEmpty ? (
          <>
            <p className="text-sm font-medium text-paper">Destacadas</p>
            <button
              type="button"
              onClick={() => {
                const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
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

      {inputsEmpty ? (
        <div className="pb-4">
          {featuredStatus === 'loading' ? <CardGridSkeleton /> : null}
          {featuredStatus === 'error' ? <p className="py-3 text-sm text-muted">No pude cargar las destacadas.</p> : null}
          {featuredStatus === 'ready' && exploreCards.length === 0 ? (
            <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
          ) : null}
          <ExploreGrid
            cards={exploreCards}
            deltas={deltas}
            money={money}
            onOpenCard={(preview) => {
              writeExploreScroll(window.scrollY)
              onOpenCard(preview)
            }}
          />
        </div>
      ) : null}

      {status === 'loading' && hits.length === 0 ? <CardGridSkeleton /> : null}
      {status === 'error' ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && hits.length === 0 ? (
        <p className="py-3 text-sm text-muted">
          Sin resultados en {exploreLang === 'jp' ? 'japonés' : cardLang === 'EN' ? 'inglés' : 'español'}.
        </p>
      ) : null}
      {status === 'ready' && hits.length > 0 && exploreCards.length === 0 ? (
        <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
      ) : null}

      {!inputsEmpty && (status === 'ready' || hits.length > 0) ? (
        <ExploreGrid
          cards={exploreCards}
          deltas={deltas}
          money={money}
          onOpenCard={(preview) => {
            writeExploreScroll(window.scrollY)
            onOpenCard(preview)
          }}
        />
      ) : null}
    </section>
  )
}

function boundToMxn(raw: string, currency: 'MXN' | 'USD', usdToMxn: number): number | null {
  const parsed = Number(raw.replace(',', '.'))
  if (!raw.trim() || !Number.isFinite(parsed) || parsed < 0) return null
  return currency === 'USD' ? parsed * usdToMxn : parsed
}

async function loadJapaneseFeatured(): Promise<FeaturedCard[]> {
  const series = await listJapaneseSetSeries()
  const set = series[0]?.sets[0]
  if (!set) return []
  const [{ cards }, quotes, fx] = await Promise.all([
    getJapaneseSetCards(set.id),
    loadSetQuotes(set.id, set.nameEn, 'jp'),
    getFxRates().catch(() => ({ usdToMxn: 20, eurToMxn: 21.5, source: 'fallback' as const })),
  ])
  return cards.slice(0, 24).map((card) => {
    const quote = quoteForCard(card, quotes)
    const priceMxn =
      quote?.marketUsd != null
        ? calculateCardPrices({
            tcgUsd: quote.marketUsd,
            marketUsd: quote.marketUsd,
            cmEur: null,
            usdToMxn: fx.usdToMxn,
            eurToMxn: fx.eurToMxn,
            rarity: quote.rarity,
            condition: 'NM',
            language: 'JP',
          }).intercambio
        : null
    return {
      id: card.id,
      name: card.name,
      localId: card.localId,
      numberLabel: card.numberLabel,
      setName: set.nameLatam,
      imageUrl: card.imageEn || card.imageEs,
      imageFallbackUrl: card.imageMarket,
      priceMxn,
      rarity: quote?.rarity ?? null,
    }
  })
}
