import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDefaultCopy,
  changeCardQuantity,
  stackForCard,
  useActiveBinder,
} from '../../context/activeBinder'
import { useAuthDialog } from '../../context/authDialog'
import { usePreferences } from '../../context/PreferencesContext'
import type { PriceDelta } from '../../services/priceHistory'
import { cardImageFromTcgcsv, loadSetCardImages } from '../../services/sets'
import { resolveCardImageCandidates } from '../../lib/cardImages'
import { QuantityStepper } from '../binders/BinderBody'
import { CardImage } from './CardImage'
import type { CardPreview } from './cardPreview'

const PAGE_SIZE = 24

export type ExploreCard = {
  id: string
  name: string
  nameEn?: string
  localId?: string
  numberLabel: string
  setId?: string
  setName: string
  setNameEn?: string | null
  imageUrl: string | null
  imageFallbackUrl: string | null
  imageEs?: string | null
  imageEn?: string | null
  rarity: string | null
  priceMxn: number | null
  pricePending?: boolean
}

export function ExploreGrid({
  cards,
  deltas,
  money,
  onOpenCard,
}: {
  cards: ExploreCard[]
  deltas: Map<string, PriceDelta>
  money: (mxn: number | null | undefined) => string
  onOpenCard: (preview: CardPreview) => void
}) {
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [marketImages, setMarketImages] = useState<Map<string, string>>(new Map())
  const sentinel = useRef<HTMLDivElement>(null)
  const cardsRef = useRef(cards)
  cardsRef.current = cards
  const binder = useActiveBinder()
  const { cardLang } = usePreferences()
  const listKey = useMemo(() => cards.map((card) => card.id).join(','), [cards])
  const shown = cards.slice(0, visible)
  const more = visible < cards.length

  useEffect(() => {
    setVisible(PAGE_SIZE)
  }, [listKey])

  useEffect(() => {
    const missing = cardsRef.current.filter((card) => card.setId || card.id.includes('-'))
    if (missing.length === 0) return
    let active = true
    const bySet = new Map<string, ExploreCard[]>()
    for (const card of missing) {
      const setId = card.setId || card.id.slice(0, card.id.lastIndexOf('-'))
      if (!setId) continue
      const list = bySet.get(setId) ?? []
      list.push(card)
      bySet.set(setId, list)
    }
    void Promise.all(
      [...bySet.entries()].map(async ([setId, setCards]) => {
        const maps = await loadSetCardImages(setId, setCards[0]?.setNameEn || setCards[0]?.setName || '')
        const found = new Map<string, string>()
        for (const card of setCards) {
          const url = cardImageFromTcgcsv(
            {
              id: card.id,
              localId: card.localId || card.numberLabel.split('/')[0] || card.id,
              name: card.name,
              nameEn: card.nameEn || card.name,
              numberLabel: card.numberLabel,
              imageEs: null,
              imageEn: null,
              imageMarket: null,
              imageFromApi: false,
            },
            maps,
          )
          if (url) found.set(card.id, url)
        }
        return found
      }),
    ).then((groups) => {
      if (!active) return
      setMarketImages((current) => {
        const next = new Map(current)
        for (const group of groups) {
          for (const [id, url] of group) next.set(id, url)
        }
        return next
      })
    })
    return () => {
      active = false
    }
  }, [listKey])

  useEffect(() => {
    const node = sentinel.current
    if (!node || !more) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((count) => Math.min(cards.length, count + PAGE_SIZE))
        }
      },
      { rootMargin: '480px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [cards.length, more])

  if (cards.length === 0) return null

  return (
    <>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {shown.map((card) => {
          const delta = deltas.get(card.id)
          const marketUrl = marketImages.get(card.id) ?? null
          const sources = resolveCardImageCandidates(
            {
              imageUrl: card.imageUrl,
              imageFallbackUrl: card.imageFallbackUrl,
              imageEs: card.imageEs,
              imageEn: card.imageEn,
              imageMarket: marketUrl,
            },
            cardLang,
          )
          const imageUrl = sources[0] ?? card.imageUrl ?? marketUrl
          const fallback = sources[1] ?? card.imageFallbackUrl
          return (
            <li
              key={card.id}
              className="group relative overflow-hidden rounded-xl border border-line bg-surface transition-colors duration-300 hover:border-accent-text"
            >
              <button
                type="button"
                onClick={() =>
                  onOpenCard({
                    id: card.id,
                    name: card.name,
                    imageUrl,
                    imageFallbackUrl: fallback,
                    setName: card.setName,
                    numberLabel: card.numberLabel,
                    rarity: card.rarity,
                    priceMxn: card.priceMxn,
                  })
                }
                className="block w-full text-left"
              >
                <span className="block overflow-hidden">
                  <CardImage
                    key={`${card.id}-${cardLang}`}
                    src={imageUrl}
                    fallbackSrc={fallback}
                    sources={sources}
                    lang={cardLang}
                    imageMarket={marketUrl}
                    name={card.name}
                    number={card.numberLabel}
                    className="aspect-[2.5/3.5] w-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                  />
                </span>
                <div className="p-3">
                  <p className="line-clamp-1 font-display text-[15px] leading-tight tracking-wide uppercase sm:text-base">{card.name}</p>
                  <p className="mt-1.5 font-mono text-[12px] text-accent-text tabular-nums">{card.numberLabel || '—'}</p>
                  <p className="line-clamp-1 text-[13px] text-muted">{card.setName}</p>
                  <p className="mt-1.5 text-base font-bold text-paper tabular-nums sm:text-lg">
                    {card.pricePending ? '…' : money(card.priceMxn)}
                  </p>
                  {delta ? <PriceDeltaLine delta={delta} money={money} /> : null}
                </div>
              </button>
              <QuickCopy
                cardId={card.id}
                signedIn={Boolean(binder.session)}
                stack={stackForCard(binder.cards, card.id)}
              />
            </li>
          )
        })}
      </ul>
      {more ? (
        <>
          <div ref={sentinel} className="h-8" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setVisible((count) => Math.min(cards.length, count + PAGE_SIZE))}
            className="mt-1 min-h-10 w-full rounded-full border border-line bg-subtle py-2 text-sm text-paper hover:bg-subtle-hover"
          >
            Cargar más
          </button>
        </>
      ) : null}
    </>
  )
}

function PriceDeltaLine({
  delta,
  money,
}: {
  delta: PriceDelta
  money: (mxn: number | null | undefined) => string
}) {
  const up = delta.deltaMxn >= 0
  const sign = up ? '+' : '−'
  return (
    <p className={`font-mono text-[11px] tabular-nums ${up ? 'text-up' : 'text-down'}`}>
      {sign}
      {money(Math.abs(delta.deltaMxn))} / {sign}
      {Math.abs(delta.deltaPct).toFixed(1)}%
    </p>
  )
}

function QuickCopy({
  cardId,
  signedIn,
  stack,
}: {
  cardId: string
  signedIn: boolean
  stack: { id: string; quantity: number } | null
}) {
  const { openAuth } = useAuthDialog()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(task: () => Promise<unknown>) {
    setPending(true)
    setError(null)
    try {
      await task()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la carpeta.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="absolute top-1 right-1 z-10">
      {signedIn && stack ? (
        <QuantityStepper
          className="inline-flex items-center border border-line bg-surface"
          quantity={stack.quantity}
          pending={pending}
          onChange={(quantity) => void run(() => changeCardQuantity(stack.id, quantity))}
        />
      ) : (
        <button
          type="button"
          disabled={pending}
          aria-label={signedIn ? 'Agregar a la carpeta activa' : 'Iniciar sesión'}
          onClick={() => {
            if (!signedIn) {
              openAuth()
              return
            }
            void run(() => addDefaultCopy(cardId))
          }}
          className="grid h-9 w-9 place-items-center bg-lime font-display text-xl leading-none text-accent-fg"
        >
          +
        </button>
      )}
      {error ? <p className="mt-1 max-w-32 bg-surface px-1 font-mono text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}
