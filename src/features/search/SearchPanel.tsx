import { RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { getFxRates } from '../../services/fx'
import { loadCachedQuotes, loadPriceDeltas, type CachedQuote, type PriceDelta } from '../../services/priceHistory'
import { loadFeaturedCards, type FeaturedCard } from '../../services/sets'
import { getBilingualSets, searchCards, type BilingualSet, type CardHit } from '../../services/tcgdex'
import { ActiveBinderBar } from '../binders/ActiveBinderBar'
import { ExploreGrid, type ExploreCard } from './ExploreGrid'
import type { CardPreview } from './cardPreview'

const RECENT_KEY = 'app-tcg.recentSearches.v1'
const EXPLORE_SEED_KEY = 'app-tcg.exploreSeed.v1'
const EXPLORE_SCROLL_KEY = 'app-tcg.exploreScroll.v1'
type SortKey = 'destacadas' | 'precio-desc' | 'precio-asc' | 'nombre'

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
}: {
  onOpenCard: (preview: CardPreview) => void
  hint: string | null
  initialQuery?: string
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
  const [quotes, setQuotes] = useState<Map<string, CachedQuote>>(new Map())
  const [deltas, setDeltas] = useState<Map<string, PriceDelta>>(new Map())
  const [usdToMxn, setUsdToMxn] = useState(20)
  const instantRef = useRef(false)
  const { cardLang, currency } = usePreferences()
  const money = useFormatMoney()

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
    void loadFeaturedCards(cardLang, exploreSeed)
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
  }, [cardLang, exploreSeed])

  useEffect(() => {
    const saved = readExploreScroll()
    if (saved <= 0) return
    const frame = window.requestAnimationFrame(() => window.scrollTo(0, saved))
    return () => window.cancelAnimationFrame(frame)
  }, [featuredStatus])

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
      void searchCards(resolved.name, resolved.setId)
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
  }, [query, sets])

  const inputsEmpty = query.trim() === ''
  const exploreCards = useMemo(() => {
    const source: (ExploreCard & { rank: number })[] = inputsEmpty
      ? featured.map((card, index) => ({
          id: card.id,
          name: card.name,
          numberLabel: card.numberLabel,
          setName: card.setName,
          imageUrl: card.imageUrl,
          imageFallbackUrl: card.imageFallbackUrl,
          rarity: card.rarity,
          priceMxn: card.priceMxn,
          rank: index,
        }))
      : hits.map((hit, index) => {
          const quote = quotes.get(hit.id)
          return {
            id: hit.id,
            name: hit.name,
            numberLabel: hit.numberLabel,
            setName: hit.setName,
            imageUrl: hit.imageUrl,
            imageFallbackUrl: hit.imageFallbackUrl,
            rarity: quote?.rarity ?? null,
            priceMxn: quote?.priceMxn ?? null,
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
  }, [currency, featured, hits, inputsEmpty, maxPrice, minPrice, quotes, rarity, sort, usdToMxn])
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
    void loadPriceDeltas(ids, cardLang).then((next) => {
      if (active) setDeltas(next)
    })
    return () => {
      active = false
    }
  }, [cardLang, featured, hits, inputsEmpty])

  useEffect(() => {
    setRarity('todas')
  }, [query, cardLang])

  useEffect(() => {
    if (hits.length === 0) return
    let active = true
    void loadCachedQuotes(hits.map((hit) => hit.id), cardLang).then((next) => {
      if (active) setQuotes(next)
    })
    return () => {
      active = false
    }
  }, [cardLang, hits])

  function runSearch(term: string) {
    instantRef.current = true
    setQuery(term)
  }

  function clearRecent() {
    try {
      localStorage.removeItem(RECENT_KEY)
    } catch {
      // El navegador puede bloquear localStorage.
    }
    setRecent([])
  }

  return (
    <section aria-label="Buscar cartas">
      <ActiveBinderBar />
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" size={18} aria-hidden="true" />
        <input
          id="card-query"
          type="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nombre, número o expansión"
          aria-label="Buscar por nombre, número o expansión"
          className="w-full rounded-xl border border-line bg-ink py-3 pr-11 pl-10 text-base text-paper outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Limpiar búsqueda"
            className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 place-items-center text-muted"
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((open) => !open)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-subtle px-3 py-1.5 text-sm text-paper hover:bg-subtle-hover"
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          Filtros
        </button>
      </div>
      {filtersOpen ? (
        <div className="mt-2 grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-4">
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
      {inputsEmpty ? (
        <div className="py-4">
          {recent.length > 0 ? (
            <div className="mb-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Búsquedas recientes</p>
                <button
                  type="button"
                  onClick={clearRecent}
                  className="font-mono text-[10px] tracking-[0.14em] text-muted uppercase"
                >
                  Limpiar
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {recent.map((term) => (
                  <SearchChip key={term} label={term} onClick={() => runSearch(term)} />
                ))}
              </div>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">Destacadas</p>
            <button
              type="button"
              onClick={() => {
                const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
                writeExploreSeed(next)
                writeExploreScroll(0)
                setExploreSeed(next)
              }}
              className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs text-muted hover:text-paper"
            >
              <RefreshCw size={13} aria-hidden="true" />
              Mezclar
            </button>
          </div>
          {featuredStatus === 'loading' ? <p className="py-3 font-mono text-xs text-muted">Cargando cartas…</p> : null}
          {featuredStatus === 'error' ? <p className="py-3 text-sm text-muted">No pude cargar las destacadas.</p> : null}
          {featuredStatus === 'ready' && exploreCards.length === 0 ? (
            <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
          ) : null}
          <ExploreGrid cards={exploreCards} deltas={deltas} money={money} onOpenCard={onOpenCard} />
        </div>
      ) : null}
      {hint ? <p className="border-b border-line py-2 font-mono text-[11px] text-lime">{hint}</p> : null}

      {status === 'loading' ? <p className="py-3 font-mono text-xs text-muted">Buscando…</p> : null}
      {status === 'error' ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && hits.length === 0 ? (
        <p className="py-3 text-sm text-muted">Sin resultados en español ni en inglés.</p>
      ) : null}
      {status === 'ready' && hits.length > 0 && exploreCards.length === 0 ? (
        <p className="py-3 text-sm text-muted">Ninguna carta coincide con estos filtros.</p>
      ) : null}

      {!inputsEmpty && status === 'ready' ? (
        <ExploreGrid cards={exploreCards} deltas={deltas} money={money} onOpenCard={onOpenCard} />
      ) : null}
    </section>
  )
}

function SearchChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-line bg-subtle px-3 py-1 text-sm text-paper hover:bg-subtle-hover"
    >
      {label}
    </button>
  )
}

function boundToMxn(raw: string, currency: 'MXN' | 'USD', usdToMxn: number): number | null {
  const parsed = Number(raw.replace(',', '.'))
  if (!raw.trim() || !Number.isFinite(parsed) || parsed < 0) return null
  return currency === 'USD' ? parsed * usdToMxn : parsed
}

