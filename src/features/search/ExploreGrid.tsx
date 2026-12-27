import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addDefaultCopy,
  changeCardQuantity,
  stackForCard,
  useActiveBinder,
} from '../../context/activeBinder'
import { useAuthDialog } from '../../context/authDialog'
import { usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { exploreLanguageBadge } from '@kardexia/shared/catalog/exploreLanguage'
import type { PriceDelta } from '../../services/priceHistory'
import { variantLabel } from '../../services/cardVariants'
import { cardImageFromTcgcsv, hasSpanishCard, loadSetCardImages, setIdFromCard } from '../../services/sets'
import { resolveCardImageCandidates } from '../../lib/cardImages'
import { collectorLabel } from '../../lib/collectorNumber'
import { QuantityStepper } from '../binders/BinderBody'
import { CardImage } from './CardImage'
import type { CardPreview } from './cardPreview'
import { PriceDeltaPill } from './PriceDeltaPill'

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
  imageMarket?: string | null
  rarity: string | null
  priceMxn: number | null
  pricePending?: boolean
  language?: CardLanguage
  /** Variante del precio de referencia. */
  variantId?: string | null
}

export function ExploreGrid({
  cards,
  deltas,
  money,
  onOpenCard,
  onShown,
}: {
  cards: ExploreCard[]
  deltas: Map<string, PriceDelta>
  money: (mxn: number | null | undefined) => string
  onOpenCard: (preview: CardPreview) => void
  /** Ids en pantalla, separados por comas; cambia al bajar o al ordenar. */
  onShown?: (ids: string) => void
}) {
  const [visible, setVisible] = useState(PAGE_SIZE)
  const [marketImages, setMarketImages] = useState<Map<string, string>>(new Map())
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set())
  const [settledIds, setSettledIds] = useState<Set<string>>(new Set())
  const [spanishById, setSpanishById] = useState<Map<string, boolean>>(new Map())
  const sentinel = useRef<HTMLDivElement>(null)
  const previousIds = useRef<string[]>([])
  const binder = useActiveBinder()
  const { cardLang } = usePreferences()
  const uniqueCards = useMemo(() => {
    const seen = new Set<string>()
    return cards.filter((card) => {
      if (seen.has(card.id) || failedImages.has(card.id)) return false
      seen.add(card.id)
      return true
    })
  }, [cards, failedImages])
  const sourceKey = useMemo(() => cards.map((card) => card.id).join(','), [cards])
  const shown = uniqueCards.slice(0, visible)
  const shownRef = useRef(shown)
  shownRef.current = shown
  const shownKey = shown.map((card) => card.id).join(',')
  const more = visible < uniqueCards.length

  useEffect(() => {
    onShown?.(shownKey)
  }, [onShown, shownKey])

  useEffect(() => {
    if (cardLang !== 'ES-LATAM') return
    const pending = shownRef.current.filter((card) => !spanishById.has(card.id) && !isJapaneseCardId(card.id))
    if (pending.length === 0) return
    let live = true
    void Promise.all(pending.map(async (card) => [card.id, await hasSpanishCard(card.id)] as const)).then((rows) => {
      if (!live) return
      setSpanishById((current) => {
        const next = new Map(current)
        for (const [id, ok] of rows) next.set(id, ok)
        return next
      })
    })
    return () => {
      live = false
    }
  }, [cardLang, shownKey, spanishById])

  useEffect(() => {
    const ids = sourceKey ? sourceKey.split(',') : []
    const before = previousIds.current
    previousIds.current = ids
    // Si solo se agregaron cartas al final, la lista sigue donde estaba.
    if (before.length > 0 && before.length <= ids.length && before.every((id, index) => ids[index] === id)) return
    setVisible(PAGE_SIZE)
    setFailedImages(new Set())
    setSettledIds(new Set())
  }, [sourceKey])

  // Solo busca fotos de respaldo para las cartas en pantalla, no para todo el lote.
  useEffect(() => {
    const pending = shownRef.current.filter((card) => !settledIds.has(card.id))
    if (pending.length === 0) return
    const settle = () =>
      setSettledIds((current) => {
        const next = new Set(current)
        for (const card of pending) next.add(card.id)
        return next
      })
    const missing = pending.filter((card) => card.setId || card.id.includes('-'))
    if (missing.length === 0) {
      settle()
      return
    }
    let active = true
    const bySet = new Map<string, ExploreCard[]>()
    for (const card of missing) {
      const setId = card.setId || setIdFromCard(card.id)
      if (!setId) continue
      const key = `${isJapaneseCardId(card.id) ? 'jp' : 'western'}:${setId}`
      const list = bySet.get(key) ?? []
      list.push(card)
      bySet.set(key, list)
    }
    void Promise.all(
      [...bySet.entries()].map(async ([key, setCards]) => {
        const japanese = key.startsWith('jp:')
        const setId = key.slice(key.indexOf(':') + 1)
        const maps = await loadSetCardImages(setId, setCards[0]?.setNameEn || setCards[0]?.setName || '', japanese ? 'jp' : 'western')
        const found = new Map<string, string>()
        for (const card of setCards) {
          const url = cardImageFromTcgcsv(
            {
              localId: card.localId || card.numberLabel.split('/')[0] || card.id,
              name: card.name,
              nameEn: card.nameEn || card.name,
              numberLabel: card.numberLabel,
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
      settle()
    })
    return () => {
      active = false
    }
  }, [shownKey, settledIds])

  useEffect(() => {
    const node = sentinel.current
    if (!node || !more) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((count) => Math.min(uniqueCards.length, count + PAGE_SIZE))
        }
      },
      { rootMargin: '480px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [uniqueCards.length, more])

  if (uniqueCards.length === 0) return null

  return (
    <>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 md:gap-4 lg:grid-cols-5 xl:grid-cols-6">
        {shown.map((card, index) => {
          const delta = deltas.get(card.id)
          const marketUrl = marketImages.get(card.id) ?? card.imageMarket ?? card.imageFallbackUrl ?? null
          const imageLang = card.language ?? (isJapaneseCardId(card.id) ? 'JP' : cardLang)
          const langBadge = exploreLanguageBadge({
            cardId: card.id,
            userLang: cardLang,
            cardLang: imageLang,
            imageEs: card.imageEs,
            imageEn: card.imageEn,
            spanishAvailable: spanishById.get(card.id) ?? null,
          })
          const sources = resolveCardImageCandidates(
            {
              imageUrl: card.imageUrl,
              imageFallbackUrl: card.imageFallbackUrl,
              imageEs: card.imageEs,
              imageEn: card.imageEn,
              imageMarket: marketUrl,
            },
            imageLang,
          )
          const imageUrl = sources[0] ?? card.imageUrl ?? marketUrl
          const fallback = sources[1] ?? card.imageFallbackUrl
          const number = collectorLabel(card.numberLabel)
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
                    numberLabel: number,
                    rarity: card.rarity,
                    priceMxn: card.priceMxn,
                    variantId: card.variantId,
                  })
                }
                className="block w-full text-left"
              >
                <span className="block overflow-hidden">
                  <CardImage
                    key={`${card.id}-${imageLang}`}
                    priority={index < 6}
                    src={imageUrl}
                    fallbackSrc={fallback}
                    sources={sources}
                    lang={imageLang}
                    imageMarket={marketUrl}
                    name={card.name}
                    number={number}
                    className="aspect-[2.5/3.5] w-full object-contain transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                    onExhausted={
                      settledIds.has(card.id) ? () => setFailedImages((current) => new Set(current).add(card.id)) : undefined
                    }
                  />
                </span>
                <div className="p-3">
                  <p className="line-clamp-1 font-display text-[15px] leading-tight tracking-wide uppercase sm:text-base">{card.name}</p>
                  {number ? <p className="mt-1.5 font-sans text-[12px] text-accent-text tabular-nums">{number}</p> : null}
                  <p className={`line-clamp-1 text-[13px] text-muted ${number ? '' : 'mt-1.5'}`}>
                    {card.setName}
                    <span className="ml-1.5 rounded-full border border-line px-1.5 py-0.5 font-sans text-[10px] text-muted">{langBadge}</span>
                  </p>
                  <p className="mt-1.5 text-base font-bold text-paper tabular-nums sm:text-lg">
                    {card.pricePending ? '…' : money(card.priceMxn)}
                    {card.priceMxn != null && card.variantId && card.variantId !== 'normal' ? (
                      <span className="ml-1.5 text-[11px] font-normal text-muted">{variantLabel(card.variantId)}</span>
                    ) : null}
                  </p>
                  {delta ? <PriceDeltaPill delta={delta} money={money} /> : null}
                </div>
              </button>
              <QuickCopy
                cardId={card.id}
                name={card.name}
                language={imageLang}
                signedIn={Boolean(binder.session)}
                stack={stackForCard(binder.cards, card.id, card.variantId)}
                variantId={card.variantId ?? 'normal'}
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
            onClick={() => setVisible((count) => Math.min(uniqueCards.length, count + PAGE_SIZE))}
            className="mt-1 min-h-10 w-full rounded-full border border-line bg-subtle py-2 text-sm text-paper hover:bg-subtle-hover"
          >
            Cargar más
          </button>
        </>
      ) : null}
    </>
  )
}

function QuickCopy({
  cardId,
  name,
  variantId,
  language,
  signedIn,
  stack,
}: {
  cardId: string
  name: string
  variantId: string
  language: CardLanguage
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
    <div className="absolute top-2 right-2 z-10 flex flex-col items-end">
      {signedIn && stack ? (
        <QuantityStepper
          overlay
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
            void run(() => addDefaultCopy(cardId, language, variantId, name))
          }}
          className="relative grid h-8 w-8 touch-manipulation place-items-center rounded-full bg-lime text-accent-fg shadow-sm ring-2 ring-white transition before:absolute before:-inset-2 hover:scale-105 active:scale-95 dark:ring-raised/80 disabled:opacity-60 motion-reduce:transform-none"
        >
          <Plus size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
      )}
      {error ? <p className="mt-1 max-w-32 rounded-lg bg-surface px-1.5 py-0.5 font-sans text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}
