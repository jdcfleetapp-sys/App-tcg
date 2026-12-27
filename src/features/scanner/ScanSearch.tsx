import { ChevronLeft, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { type CardLanguage, type DisplayCurrency } from '../../engine/priceEngine'
import { formatPortfolioAmount } from '../../lib/currency'
import { collectorLabel } from '../../lib/collectorNumber'
import { CONTROL, SECONDARY_BUTTON } from '../../lib/formStyles'
import type { FxRates } from '../../services/fx'
import { getBilingualSets, type CardHit } from '../../services/tcgdex'
import { CardImage } from '../search/CardImage'
import { exactNameFirst, findPrintedCards } from '../search/catalogSearch'
import { loadSearchQuotes } from '../search/searchQuotes'
import { hydrateMatch } from './matchScan'

const PAGE_SIZE = 20
const SEARCH_DELAY_MS = 280

/** Busca en el catálogo sin salir del escáner. Elegir una carta reemplaza la de esa ranura del lote. */
export function ScanSearch({
  initialQuery,
  language,
  previewUrl,
  currency,
  fx,
  onBack,
  onClose,
  onPick,
}: {
  initialQuery: string
  language: CardLanguage
  previewUrl: string
  currency: DisplayCurrency
  fx: FxRates
  onBack: () => void
  onClose: () => void
  onPick: (hit: CardHit) => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const [japanese, setJapanese] = useState(language === 'JP')
  const [found, setFound] = useState<CardHit[] | null>(null)
  const [hits, setHits] = useState<CardHit[]>([])
  const [shown, setShown] = useState(PAGE_SIZE)
  const [prices, setPrices] = useState<Map<string, number | null>>(new Map())
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const searchLanguage: CardLanguage = japanese ? 'JP' : language === 'JP' ? 'ES-LATAM' : language

  useEffect(() => {
    // Con el nombre ya escrito no se abre el teclado: los resultados se ven completos.
    if (!initialQuery) inputRef.current?.focus()
  }, [initialQuery])

  useEffect(() => {
    let active = true
    const text = query.trim()
    setError('')
    if (text.length < 2) {
      setFound(null)
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = window.setTimeout(() => {
      void getBilingualSets()
        .catch(() => [])
        .then(async (sets) => exactNameFirst(await findPrintedCards(text, sets, searchLanguage), text, sets))
        .then((next) => {
          if (!active) return
          setShown(PAGE_SIZE)
          setFound(next)
        })
        .catch(() => {
          if (!active) return
          setFound(null)
          setError('No pude buscar en el catálogo. Intenta otra vez.')
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, SEARCH_DELAY_MS)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [query, searchLanguage])

  useEffect(() => {
    let active = true
    const visible = (found ?? []).slice(0, shown)
    setHits(visible)
    if (visible.length === 0) return
    void hydrateMatch({ selected: null, confidence: 'review', candidates: visible })
      .then((match) => {
        if (active) setHits(match.candidates)
      })
      .catch(() => undefined)
    void loadSearchQuotes(visible, searchLanguage, (quotes) => {
      if (active) setPrices(new Map([...quotes].map(([id, quote]) => [id, quote.priceMxn])))
    }).catch(() => undefined)
    return () => {
      active = false
    }
  }, [found, shown, searchLanguage])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className="-ml-1 flex h-10 items-center gap-0.5 pr-2 text-sm text-paper">
          <ChevronLeft className="h-5 w-5" aria-hidden />
          Volver
        </button>
        <h2 className="min-w-0 flex-1 truncate text-right font-display text-lg font-bold">Buscar carta</h2>
        <button type="button" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center text-xl" aria-label="Cerrar">
          ×
        </button>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {previewUrl ? <img src={previewUrl} alt="Tu foto" className="h-20 w-14 shrink-0 rounded-md object-cover" /> : null}
        <div className="min-w-0 flex-1">
          <div className="relative">
            {/* 16 px: con menos, iOS acerca la página al enfocar. */}
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
              placeholder="Nombre, número o set"
              aria-label="Nombre, número o set"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className={`${CONTROL} mt-0! h-11 pr-10 text-base!`}
            />
            {query ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  inputRef.current?.focus()
                }}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <div role="group" aria-label="Catálogo" className="mt-2 flex gap-1.5 text-xs">
            {[false, true].map((option) => (
              <button
                key={String(option)}
                type="button"
                onClick={() => setJapanese(option)}
                aria-pressed={japanese === option}
                className={`rounded-full border px-3 py-1 ${japanese === option ? 'border-lime bg-lime text-accent-fg' : 'border-line text-muted'}`}
              >
                {option ? 'JP' : 'ES / EN'}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="-mr-3 mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-3" aria-busy={searching}>
        {error ? (
          <p className="py-3 text-sm text-alert" role="alert">
            {error}
          </p>
        ) : searching && hits.length === 0 ? (
          <p className="flex items-center gap-2 py-3 text-sm text-muted">
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
            Buscando…
          </p>
        ) : found?.length === 0 ? (
          <p className="py-3 text-sm text-muted">No encontré cartas con esa búsqueda.</p>
        ) : null}
        <ul className={searching ? 'opacity-60' : ''}>
          {hits.map((hit) => (
            <li key={hit.id} className="border-b border-line last:border-b-0">
              <button type="button" onClick={() => onPick(hit)} className="flex w-full items-center gap-3 py-2 text-left">
                <CardImage
                  src={hit.imageUrl}
                  fallbackSrc={hit.imageFallbackUrl}
                  imageMarket={hit.imageMarket}
                  lang={searchLanguage}
                  name={hit.name}
                  number={hit.numberLabel}
                  compact
                  placeholder
                  className="h-16 w-11 shrink-0 rounded-md object-cover"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{hit.name}</span>
                  <span className="block truncate text-xs text-muted">{hit.setName}</span>
                  <span className="block text-xs text-muted tabular-nums">{collectorLabel(hit.numberLabel) || hit.numberLabel}</span>
                </span>
                <span className="shrink-0 text-sm font-medium whitespace-nowrap tabular-nums">
                  {formatPortfolioAmount(prices.get(hit.id) ?? null, currency, fx)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {found && found.length > shown ? (
          <button type="button" onClick={() => setShown((count) => count + PAGE_SIZE)} className={`${SECONDARY_BUTTON} my-3 w-full`}>
            Ver más
          </button>
        ) : null}
      </div>
    </div>
  )
}
