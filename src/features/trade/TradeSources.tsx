import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { plural } from '../../lib/plural'
import { useTrade, type TradeSide } from '../../context/TradeContext'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { calculateCardPrices, type CardLanguage } from '../../engine/priceEngine'
import { pillStyle } from '../../lib/pillStyle'
import { listBinderCards, listMyBinders, type BinderCardRow, type BinderRow } from '../../services/binders'
import { preferredVariant, variantLabel } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import { getCardDetail, matchesSearchQuery, searchCards, searchJapaneseCards, type CardHit } from '../../services/tcgdex'
import { useBinderQuotes, type PricedBinderLine } from '../binders/useBinderQuotes'
import { CardImage } from '../search/CardImage'
import { attachTradeSearchImages, pickTradeImages } from './tradeImages'
import { loadSearchQuotes } from '../search/searchQuotes'
import type { CachedQuote } from '../../services/priceHistory'

export function TradeSources({
  side,
  onSide,
  searchRef,
  clearToken = 0,
}: {
  side: TradeSide
  onSide: (side: TradeSide) => void
  searchRef: RefObject<HTMLInputElement | null>
  clearToken?: number
}) {
  const { add, give, receive } = useTrade()
  const { cardLang } = usePreferences()
  const [sourceLang, setSourceLang] = useState<CardLanguage>(cardLang)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[]>([])
  const [resultsOpen, setResultsOpen] = useState(false)
  const [binderFilter, setBinderFilter] = useState('')
  const [searching, setSearching] = useState(false)
  const [pricingId, setPricingId] = useState<string | null>(null)
  const [binderOpen, setBinderOpen] = useState(false)
  const [binders, setBinders] = useState<BinderRow[]>([])
  const [binderId, setBinderId] = useState('')
  const [cards, setCards] = useState<BinderCardRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hitQuotes, setHitQuotes] = useState<Map<string, CachedQuote>>(new Map())
  const { lines } = useBinderQuotes(cards)
  const searchSeq = useRef(0)
  const sideLabel = side === 'give' ? 'Yo doy' : 'Yo recibo'
  const sideLines = side === 'give' ? give : receive
  const money = useFormatMoney()
  const filteredLines = useMemo(() => {
    if (!binderFilter.trim()) return lines
    return lines.filter((line) => matchesSearchQuery(binderFilter, [line.name, line.numberLabel, line.setName]))
  }, [binderFilter, lines])

  function closeResults() {
    setResultsOpen(false)
  }

  function clearSearch() {
    setQuery('')
    setHits([])
    setHitQuotes(new Map())
    setResultsOpen(false)
    setError(null)
  }

  useEffect(() => {
    if (clearToken === 0) return
    clearSearch()
  }, [clearToken])

  async function search(nextQuery = query) {
    const trimmed = nextQuery.trim()
    if (!trimmed) return
    const seq = searchSeq.current + 1
    searchSeq.current = seq
    setSearching(true)
    setError(null)
    try {
      const next = sourceLang === 'JP' ? await searchJapaneseCards(trimmed) : await searchCards(trimmed, null, sourceLang)
      if (seq !== searchSeq.current) return
      const pictured = await attachTradeSearchImages(next.slice(0, 40), sourceLang)
      if (seq !== searchSeq.current) return
      setHits(pictured)
      void loadSearchQuotes(pictured, sourceLang, (quotes) => {
        if (seq === searchSeq.current) setHitQuotes(quotes)
      }, { sheetPrices: true })
      if (seq !== searchSeq.current) return
      setResultsOpen(true)
      if (next.length === 0) setError('No encontré cartas con esa búsqueda.')
    } catch (reason: unknown) {
      if (seq !== searchSeq.current) return
      setHits([])
      setResultsOpen(false)
      setError(friendlyError(reason, 'No pude buscar en el catálogo.'))
    } finally {
      if (seq === searchSeq.current) setSearching(false)
    }
  }

  useEffect(() => {
    if (!binderOpen) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setBinderOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [binderOpen])

  useEffect(() => {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      if (!trimmed) {
        setHits([])
        setResultsOpen(false)
      }
      return
    }
    const handle = window.setTimeout(() => {
      void search(trimmed)
    }, 280)
    return () => window.clearTimeout(handle)
  }, [query, sourceLang])

  async function addHit(hit: CardHit) {
    setPricingId(hit.id)
    setError(null)
    try {
      const [detail, fx] = await Promise.all([getCardDetail(hit.id), getFxRates()])
      const quoted = hitQuotes.get(hit.id)?.variantId
      const variant = (quoted ? detail.variants.find((item) => item.id === quoted) : null) ?? preferredVariant(detail.variants)
      const quote = calculateCardPrices({
        tcgUsd: variant?.tcgUsd ?? detail.tcgUsd,
        marketUsd: detail.priceSource === 'tcgcsv' ? (variant?.tcgUsd ?? detail.tcgUsd) : null,
        cmEur: variant?.cmEur ?? detail.cmEur,
        usdToMxn: fx.usdToMxn,
        eurToMxn: fx.eurToMxn,
        rarity: detail.rarity,
        condition: 'NM',
        language: sourceLang,
      })
      const name = sourceLang === 'JP' ? hit.name : sourceLang === 'EN' ? detail.nameEn : detail.nameEs || detail.nameEn
      const pictured =
        hit.imageMarket || hit.imageUrl
          ? hit
          : ((await attachTradeSearchImages([hit], sourceLang))[0] ?? hit)
      add(side, {
        cardId: detail.id,
        name,
        setName: detail.setName,
        numberLabel: detail.numberLabel,
        localId: detail.localId,
        variantId: variant?.id ?? 'normal',
        variantLabel: variantLabel(variant?.id ?? 'normal'),
        language: sourceLang,
        condition: 'NM',
        intercambio: quote.intercambio,
        ...pickTradeImages(
          pictured.imageMarket,
          pictured.imageUrl,
          pictured.imageFallbackUrl,
          pictured.imageEn,
          pictured.imageEs,
          detail.imageUrl,
          detail.imageFallbackUrl,
        ),
      })
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude agregar la carta.'))
    } finally {
      setPricingId(null)
    }
  }

  function addBinderLine(line: PricedBinderLine) {
    add(side, {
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
      ...pickTradeImages(line.imageUrl),

      binderCardId: line.id,
      quantity: 1,
    })
  }

  function addedCount(cardId: string, binderCardId?: string | null): number {
    return sideLines
      .filter((line) => (binderCardId ? line.binderCardId === binderCardId : line.cardId === cardId))
      .reduce((sum, line) => sum + line.quantity, 0)
  }

  async function openBinder() {
    setBinderOpen(true)
    setError(null)
    try {
      const rows = await listMyBinders()
      setBinders(rows)
      const nextId = binderId || rows[0]?.id || ''
      setBinderId(nextId)
      if (nextId) setCards(await listBinderCards(nextId))
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude abrir Mi Carpeta.'))
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Agregar a</span>
        <div className="flex rounded-full border border-line bg-raised p-0.5" role="group" aria-label="Lado">
          {(
            [
              ['give', 'Yo doy'],
              ['receive', 'Yo recibo'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={side === id}
              onClick={() => onSide(id)}
              className="rounded-full px-2.5 py-1 text-xs font-semibold"
              style={pillStyle(side === id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-1" role="group" aria-label="Idioma de la carta">
        {(
          [
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
            ['JP', 'JP'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={sourceLang === id}
            onClick={() => {
              setSourceLang(id)
              setHits([])
              setResultsOpen(false)
            }}
            className={`rounded-full px-2.5 py-1 font-mono text-[11px] ${
              sourceLang === id ? 'bg-lime font-semibold text-accent-fg' : 'border border-line text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        className="flex w-full gap-2 lg:order-first lg:w-auto lg:flex-1"
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                closeResults()
              }
            }}
            placeholder="Buscar en el catálogo"
            aria-label="Buscar en el catálogo"
            className="h-10 w-full rounded-lg border border-line bg-subtle py-2 pr-9 pl-3 text-base text-paper outline-none"
          />
          {query || resultsOpen ? (
            <button
              type="button"
              aria-label="Cerrar resultados"
              onClick={clearSearch}
              className="tap absolute top-1/2 right-1.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-paper"
            >
              ×
            </button>
          ) : null}
        </div>
        <button type="submit" className="rounded-full border border-line px-3 text-sm font-semibold text-paper">
          {searching ? '…' : 'Buscar'}
        </button>
      </form>
        <button
          type="button"
          onClick={() => void openBinder()}
          className="min-h-9 text-sm font-semibold whitespace-nowrap text-accent-text hover:underline"
        >
          Agregar desde Mi Carpeta
        </button>
      </div>
      {error ? <p className="mt-2 font-mono text-xs text-alert">{error}</p> : null}
      {resultsOpen && hits.length > 0 ? (
        <div className="mt-2 overflow-hidden rounded-xl border border-line">
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <p className="text-xs text-muted tabular-nums">{plural(hits.length, 'resultado')}</p>
            <button type="button" onClick={closeResults} className="text-xs font-semibold text-paper">
              Cerrar resultados
            </button>
          </div>
          <ul className="max-h-80 overflow-y-auto">
            {hits.map((hit) => {
              const added = addedCount(hit.id)
              return (
                <li key={hit.id} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    disabled={pricingId === hit.id}
                    onClick={() => void addHit(hit)}
                    className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-[#A3E635]/10 disabled:opacity-60"
                  >
                    <CardImage
                      src={hit.imageUrl}
                      fallbackSrc={hit.imageMarket || hit.imageFallbackUrl}
                      imageMarket={hit.imageMarket}
                      lang={sourceLang}
                      name={hit.name}
                      number={hit.numberLabel || hit.localId}
                      className="h-12 w-9 shrink-0 rounded object-cover"
                    />
                    <p className="min-w-0 flex-1">
                      <span className="line-clamp-1 text-sm font-semibold text-paper">{hit.name}</span>
                      <span className="mt-0.5 block line-clamp-1 text-xs text-muted">
                        {[
                          hit.numberLabel || hit.localId,
                          hit.setName,
                          hitQuotes.has(hit.id) ? variantLabel(hitQuotes.get(hit.id)?.variantId ?? 'normal') : null,
                          sourceLang,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </span>
                    </p>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-xs font-semibold text-paper tabular-nums">
                        {hitQuotes.get(hit.id)?.priceMxn == null ? '…' : money(hitQuotes.get(hit.id)?.priceMxn)}
                      </span>
                      {added > 0 ? (
                        <span className="rounded-full bg-lime/20 px-2 py-0.5 text-[11px] font-semibold text-accent-text tabular-nums">
                          ✓ ×{added}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-muted">{pricingId === hit.id ? '…' : '+ Agregar'}</span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
      {binderOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center" role="presentation">
          <button
            type="button"
            aria-label="Cerrar carpeta"
            className="absolute inset-0 bg-black/40"
            onClick={() => setBinderOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trade-binder-title"
            className="relative z-10 flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="trade-binder-title" className="font-display text-lg font-semibold tracking-tight text-paper">
                  Agregar desde Mi Carpeta
                </h2>
                <p className="mt-1 text-sm font-semibold text-accent-text">Agregando a {sideLabel}</p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setBinderOpen(false)}
                className="tap relative grid h-8 w-8 place-items-center rounded-full text-muted hover:text-paper"
              >
                ×
              </button>
            </div>
            <label className="mt-3 block text-xs text-muted">
              Carpeta
              <select
                value={binderId}
                onChange={(event) => {
                  const next = event.target.value
                  setBinderId(next)
                  setBinderFilter('')
                  void listBinderCards(next)
                    .then(setCards)
                    .catch((reason: unknown) => {
                      setError(friendlyError(reason, 'No pude leer la carpeta.'))
                    })
                }}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper"
              >
                {binders.map((binder) => (
                  <option key={binder.id} value={binder.id}>
                    {binder.name}
                  </option>
                ))}
              </select>
            </label>
            <input
              value={binderFilter}
              onChange={(event) => setBinderFilter(event.target.value)}
              placeholder="Buscar en esta carpeta..."
              aria-label="Buscar en esta carpeta"
              className="mt-3 h-10 w-full rounded-lg border border-line bg-subtle px-3 text-sm text-paper outline-none"
            />
            <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
              {lines.length === 0 ? <p className="py-2 text-sm text-muted">Esta carpeta no tiene cartas.</p> : null}
              {lines.length > 0 && filteredLines.length === 0 ? (
                <p className="py-2 text-sm text-muted">Ninguna carta coincide con ese filtro.</p>
              ) : null}
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {filteredLines.map((line) => {
                  const added = addedCount(line.cardId, line.id)
                  return (
                    <li key={line.id}>
                      <button
                        type="button"
                        onClick={() => addBinderLine(line)}
                        className={`relative w-full cursor-pointer rounded-xl border bg-subtle p-2 text-left transition-colors hover:bg-[#A3E635]/10 ${
                          added > 0 ? 'border-lime' : 'border-line'
                        }`}
                      >
                        {added > 0 ? (
                          <span className="absolute top-2 right-2 z-10 rounded-full bg-lime px-1.5 py-0.5 text-[10px] font-semibold text-accent-fg tabular-nums">
                            {added > 1 ? `×${added}` : '✓ Agregada'}
                          </span>
                        ) : null}
                        <CardImage
                          src={line.imageUrl}
                          fallbackSrc={line.imageUrl}
                          lang={line.language}
                          name={line.name}
                          number={line.numberLabel}
                          className="aspect-[2.5/3.5] w-full rounded-lg object-contain"
                        />
                        <p className="mt-2 line-clamp-1 text-sm font-semibold text-paper">{line.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {line.language} · {variantLabel(line.variant)} · x{line.quantity}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-paper tabular-nums">{money(line.intercambio)}</p>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
