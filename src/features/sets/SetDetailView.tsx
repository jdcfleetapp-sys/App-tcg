import { useEffect, useMemo, useState } from 'react'
import {
  addToActiveBinder,
  changeCardQuantity,
  signInWithGoogle,
  useActiveBinder,
} from '../../context/activeBinder'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import type { BinderCardRow } from '../../services/binders'
import { cardImageSources, collectionTarget, getSetCards, setIdFromCard, type CatalogSet, type SetCard } from '../../services/sets'
import { QuantityStepper } from '../binders/BinderBody'
import { useBinderQuotes } from '../binders/useBinderQuotes'
import { CardImage } from '../search/CardImage'
import { SetLogo } from './SetLogo'

type OwnFilter = 'todas' | 'tengo' | 'faltan'

export function SetDetailView({
  set,
  onBack,
  onOpenCard,
}: {
  set: CatalogSet
  onBack: () => void
  onOpenCard: (cardId: string) => void
}) {
  const { cardLang } = usePreferences()
  const money = useFormatMoney()
  const binder = useActiveBinder()
  const quotes = useBinderQuotes(binder.cards)
  const [cards, setCards] = useState<SetCard[]>([])
  const [releaseDate, setReleaseDate] = useState<string | null>(set.releaseDate)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [own, setOwn] = useState<OwnFilter>('todas')
  const ownedIds = useMemo(() => ownedSet(binder.cards, set.id, cardLang), [binder.cards, cardLang, set.id])
  const title = cardLang === 'EN' ? set.nameEn : set.nameLatam
  const target = collectionTarget(set)
  const owned = useMemo(() => ownedValue(binder.cards, quotes.lines, set.id, cardLang), [binder.cards, cardLang, quotes.lines, set.id])
  const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)

  useEffect(() => {
    let active = true
    setStatus('loading')
    void getSetCards(set.id)
      .then((checklist) => {
        if (!active) return
        setCards(checklist.cards)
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
  }, [set.id])

  const shown = cards.filter((card) => {
    const has = ownedIds.has(card.id)
    if (own === 'tengo') return has
    if (own === 'faltan') return !has
    return true
  })

  return (
    <section aria-label={title}>
      <button type="button" onClick={onBack} className="mt-3 text-xs font-semibold text-lime-400">
        ← Expansiones
      </button>
      <header className="mt-3 flex items-center gap-3">
        <span className="grid h-16 w-24 shrink-0 place-items-center">
          <SetLogo urls={set.logoUrls} code={set.id.toUpperCase()} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate font-display text-2xl leading-none tracking-wide text-white uppercase">{title}</h2>
          <p className="mt-1 text-[11px] text-zinc-500">
            {[releaseDate ? formatRelease(releaseDate, cardLang) : null, set.id.toUpperCase()].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1 text-xs text-zinc-300">
            {owned.unique} / {target ?? '—'}
            <span className="ml-2 text-lime-400">{value}</span>
          </p>
        </div>
      </header>
      <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
        {(['todas', 'tengo', 'faltan'] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setOwn(item)}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] ${own === item ? 'bg-zinc-100 font-semibold text-zinc-950' : 'text-zinc-500'}`}
          >
            {item === 'todas' ? 'Todas' : item === 'tengo' ? 'Tengo' : 'Faltan'}
          </button>
        ))}
      </div>
      {status === 'loading' ? <CardSkeleton /> : null}
      {status === 'error' ? <p className="py-4 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && shown.length === 0 ? <p className="py-4 text-sm text-zinc-500">No hay cartas en este filtro.</p> : null}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {shown.map((card) => {
          const has = ownedIds.has(card.id)
          const stack = stackFor(binder.cards, card.id, cardLang)
          const displayName = cardLang === 'EN' ? card.nameEn || card.name : card.name
          const sources = cardImageSources(card, cardLang)
          return (
            <li key={card.id} className={`flex flex-col overflow-hidden rounded-xl border bg-zinc-900/70 ${has ? 'border-lime-400/50' : 'border-zinc-800'}`}>
              <button type="button" onClick={() => onOpenCard(card.id)} className="block w-full text-left">
                <CardImage
                  src={sources[0] ?? null}
                  fallbackSrc={null}
                  sources={sources}
                  name={displayName}
                  number={card.numberLabel}
                  className="aspect-[2.5/3.5] w-full object-contain"
                />
              </button>
              <div className="flex items-end justify-between gap-2 px-2 py-2">
                <button type="button" onClick={() => onOpenCard(card.id)} className="min-w-0 text-left">
                  <p className="truncate text-xs font-semibold text-zinc-100">{displayName}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-lime-400">{card.numberLabel}</p>
                  <p className="text-[10px] tracking-wide text-zinc-500 uppercase">{has ? 'Tengo' : 'Falta'}</p>
                </button>
                <CopyStepper
                  cardId={card.id}
                  signedIn={Boolean(binder.session)}
                  language={cardLang}
                  quantity={stack?.quantity ?? 0}
                  rowId={stack?.id ?? null}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function CardSkeleton() {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5" aria-hidden>
      {Array.from({ length: 10 }, (_, index) => (
        <li key={index} className="aspect-[2.5/3.5] animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/70" />
      ))}
    </ul>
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
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(next: number) {
    setPending(true)
    setError(null)
    try {
      if (!signedIn) {
        await signInWithGoogle()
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
      <QuantityStepper
        className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-950"
        quantity={quantity}
        pending={pending}
        onChange={(next) => void change(next)}
      />
      {error ? <p className="mt-1 max-w-24 font-mono text-[10px] text-alert">{error}</p> : null}
    </div>
  )
}

function ownedSet(cards: BinderCardRow[], setId: string, language: CardLanguage): Set<string> {
  const ids = new Set<string>()
  for (const card of cards) {
    if (setIdFromCard(card.card_id) !== setId) continue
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
) {
  const unique = ownedSet(cards, setId, language).size
  let valueMxn = 0
  for (const line of lines) {
    if (setIdFromCard(line.cardId) !== setId) continue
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
  return new Intl.DateTimeFormat(language === 'EN' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' }).format(date)
}
