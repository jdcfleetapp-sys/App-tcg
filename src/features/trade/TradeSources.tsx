import type { Session } from '@supabase/supabase-js'
import { useState, type RefObject } from 'react'
import { useTrade, type TradeSide } from '../../context/TradeContext'
import { usePreferences } from '../../context/PreferencesContext'
import { calculateCardPrices, type CardLanguage } from '../../engine/priceEngine'
import { pillStyle } from '../../lib/pillStyle'
import { listBinderCards, listMyBinders, type BinderCardRow, type BinderRow } from '../../services/binders'
import { preferredVariant, variantLabel } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import { getCardDetail, searchCards, searchJapaneseCards, type CardHit } from '../../services/tcgdex'
import { useBinderQuotes, type PricedBinderLine } from '../binders/useBinderQuotes'

export function TradeSources({
  session,
  onSignIn,
  side,
  onSide,
  searchRef,
}: {
  session: Session | null
  onSignIn: () => void
  side: TradeSide
  onSide: (side: TradeSide) => void
  searchRef: RefObject<HTMLInputElement | null>
}) {
  const { add } = useTrade()
  const { cardLang } = usePreferences()
  const [sourceLang, setSourceLang] = useState<CardLanguage>(cardLang)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[]>([])
  const [searching, setSearching] = useState(false)
  const [pricingId, setPricingId] = useState<string | null>(null)
  const [binderOpen, setBinderOpen] = useState(false)
  const [binders, setBinders] = useState<BinderRow[]>([])
  const [binderId, setBinderId] = useState('')
  const [cards, setCards] = useState<BinderCardRow[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { lines } = useBinderQuotes(cards)

  async function search() {
    const trimmed = query.trim()
    if (!trimmed) return
    setSearching(true)
    setError(null)
    try {
      const next = sourceLang === 'JP' ? await searchJapaneseCards(trimmed) : await searchCards(trimmed, null, sourceLang)
      setHits(next.slice(0, 8))
      if (next.length === 0) setError('No encontré cartas con esa búsqueda.')
    } catch (reason: unknown) {
      setHits([])
      setError(reason instanceof Error ? reason.message : 'No pude buscar en el catálogo.')
    } finally {
      setSearching(false)
    }
  }

  async function addHit(hit: CardHit) {
    setPricingId(hit.id)
    setError(null)
    try {
      const [detail, fx] = await Promise.all([getCardDetail(hit.id), getFxRates()])
      const variant = preferredVariant(detail.variants)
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
        imageUrl: detail.imageUrl ?? detail.imageFallbackUrl,
      })
      setNotice(`Agregada a ${side === 'give' ? 'Yo doy' : 'Yo recibo'}.`)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude agregar la carta.')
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
      imageUrl: line.imageUrl,
      binderCardId: line.id,
      quantity: 1,
    })
    setNotice(`Agregada a ${side === 'give' ? 'Yo doy' : 'Yo recibo'}.`)
  }

  async function openBinder() {
    if (!session) {
      onSignIn()
      return
    }
    setBinderOpen(true)
    setError(null)
    try {
      const rows = await listMyBinders()
      setBinders(rows)
      const nextId = binderId || rows[0]?.id || ''
      setBinderId(nextId)
      if (nextId) setCards(await listBinderCards(nextId))
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude abrir Mi Carpeta.')
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-lime bg-surface px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-paper">Agregar carta a {side === 'give' ? 'Yo doy' : 'Yo recibo'}</p>
        <div className="flex rounded-full border border-line p-0.5" role="group" aria-label="Lado">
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
      <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Idioma de la carta">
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
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <input
          ref={searchRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar en el catálogo"
          aria-label="Buscar en el catálogo"
          className="min-w-0 flex-1 rounded-lg border border-line bg-subtle px-3 py-2 text-base text-paper outline-none"
        />
        <button type="submit" className="rounded-full border border-line px-3 text-sm font-semibold text-paper">
          {searching ? '…' : 'Buscar'}
        </button>
      </form>
      <button type="button" onClick={() => void openBinder()} className="mt-2 text-sm font-semibold text-accent-text">
        Agregar desde Mi Carpeta
      </button>
      {notice ? <p className="mt-2 font-mono text-xs text-lime">{notice}</p> : null}
      {error ? <p className="mt-2 font-mono text-xs text-alert">{error}</p> : null}
      {hits.length > 0 ? (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {hits.map((hit) => (
            <li key={hit.id} className="flex items-center justify-between gap-2 py-2">
              <p className="min-w-0 truncate text-sm">
                {hit.name}
                <span className="mt-0.5 block font-mono text-[11px] text-muted">
                  {hit.numberLabel || hit.localId} · {hit.setName}
                </span>
              </p>
              <button
                type="button"
                disabled={pricingId === hit.id}
                onClick={() => void addHit(hit)}
                className="shrink-0 border border-line px-2 py-1 font-display text-sm uppercase disabled:opacity-50"
              >
                {pricingId === hit.id ? '…' : 'Agregar'}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {binderOpen ? (
        <div className="mt-3 border border-line p-2">
          <label className="block text-[11px] tracking-wider text-zinc-400 uppercase">
            Carpeta
            <select
              value={binderId}
              onChange={(event) => {
                const next = event.target.value
                setBinderId(next)
                void listBinderCards(next)
                  .then(setCards)
                  .catch((reason: unknown) => {
                    setError(reason instanceof Error ? reason.message : 'No pude leer la carpeta.')
                  })
              }}
              className="mt-1 w-full border border-line bg-ink px-2 py-2 text-sm text-paper"
            >
              {binders.map((binder) => (
                <option key={binder.id} value={binder.id}>
                  {binder.name}
                </option>
              ))}
            </select>
          </label>
          {lines.length === 0 ? <p className="py-2 text-sm text-muted">Esta carpeta no tiene cartas.</p> : null}
          <ul className="max-h-56 divide-y divide-line overflow-y-auto">
            {lines.map((line) => (
              <li key={line.id} className="flex items-center justify-between gap-2 py-2">
                <p className="min-w-0 truncate text-sm">
                  {line.name}
                  <span className="mt-0.5 block font-mono text-[11px] text-muted">
                    {line.condition} · {line.language} · ×{line.quantity}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => addBinderLine(line)}
                  className="shrink-0 border border-line px-2 py-1 font-display text-sm uppercase"
                >
                  Agregar
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
