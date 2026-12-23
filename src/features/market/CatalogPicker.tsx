import { useEffect, useRef, useState } from 'react'
import type { CardLanguage } from '../../engine/priceEngine'
import { CONTROL } from '../../lib/formStyles'
import { searchCards, searchJapaneseCards, type CardHit } from '../../services/tcgdex'
import { CardImage } from '../search/CardImage'
import { attachTradeSearchImages, pickTradeImages } from '../trade/tradeImages'
import type { DraftCard } from './listingDraft'

/** Busca en el catálogo de Kardexia y entrega nombre, expansión e imagen de referencia. */
export function CatalogPicker({ language, onPick }: { language: CardLanguage; onPick: (card: DraftCard) => void }) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    const text = query.trim()
    const turn = ++seq.current
    setError(null)
    if (text.length < 2) {
      setHits(null)
      setSearching(false)
      return
    }
    const timer = window.setTimeout(() => {
      setSearching(true)
      void (language === 'JP' ? searchJapaneseCards(text) : searchCards(text, null, language))
        .then((found) => attachTradeSearchImages(found.slice(0, 30), language))
        .then((found) => {
          if (turn === seq.current) setHits(found)
        })
        .catch(() => {
          if (turn === seq.current) setError('No pude buscar en el catálogo. Intenta otra vez.')
        })
        .finally(() => {
          if (turn === seq.current) setSearching(false)
        })
    }, 280)
    return () => window.clearTimeout(timer)
  }, [query, language])

  // Al desmontar, ninguna respuesta pendiente debe escribir estado.
  useEffect(
    () => () => {
      seq.current += 1
    },
    [],
  )

  return (
    <div>
      <label className="block text-xs text-muted">
        Carta
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault()
          }}
          placeholder="Nombre, expansión o número"
          autoComplete="off"
          className={`${CONTROL} h-11`}
        />
      </label>
      {searching ? <p className="mt-2 text-xs text-muted">Buscando…</p> : null}
      {error ? <p className="mt-2 text-xs text-alert">{error}</p> : null}
      {hits?.length === 0 && !searching ? <p className="mt-2 text-xs text-muted">No encontré cartas con esa búsqueda.</p> : null}
      {hits && hits.length > 0 ? (
        <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-line">
          {hits.map((hit) => (
            <li key={hit.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                onClick={() =>
                  onPick({
                    cardId: hit.id,
                    name: hit.name,
                    setName: hit.setName || null,
                    localId: hit.numberLabel || hit.localId || null,
                    imageUrl: pickTradeImages(hit.imageMarket, hit.imageUrl, hit.imageFallbackUrl, hit.imageEn, hit.imageEs).imageUrl,
                    variant: 'normal',
                    binderCardId: null,
                  })
                }
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-subtle"
              >
                <CardImage
                  src={hit.imageUrl}
                  fallbackSrc={hit.imageMarket || hit.imageFallbackUrl}
                  imageMarket={hit.imageMarket}
                  lang={language}
                  name={hit.name}
                  number={hit.numberLabel || hit.localId}
                  compact
                  className="h-12 w-9 shrink-0 rounded object-cover"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-paper">{hit.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {[hit.numberLabel || hit.localId, hit.setName].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
