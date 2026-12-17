import { useEffect, useMemo, useState } from 'react'
import {
  addToActiveBinder,
  changeCardQuantity,
  signInWithGoogle,
  useActiveBinder,
} from '../../context/activeBinder'
import { usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import type { BinderCardRow } from '../../services/binders'
import { getSetCards, setIdFromCard, type CatalogSet, type SetCard } from '../../services/sets'
import { QuantityStepper } from '../binders/BinderBody'
import { CardImage } from '../search/CardImage'
import type { ProgressLanguage } from './SetExplorer'

type OwnFilter = 'todas' | 'tengo' | 'faltan'

export function SetDetailView({
  set,
  progress,
  onProgress,
  onBack,
  onOpenCard,
}: {
  set: CatalogSet
  progress: ProgressLanguage
  onProgress: (progress: ProgressLanguage) => void
  onBack: () => void
  onOpenCard: (cardId: string) => void
}) {
  const { cardLang } = usePreferences()
  const binder = useActiveBinder()
  const [cards, setCards] = useState<SetCard[]>([])
  const [releaseDate, setReleaseDate] = useState<string | null>(set.releaseDate)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [own, setOwn] = useState<OwnFilter>('todas')
  const copyLanguage: CardLanguage = progress === 'all' ? cardLang : progress
  const ownedIds = useMemo(() => ownedSet(binder.cards, set.id, progress), [binder.cards, progress, set.id])
  const names = cardLang === 'EN' ? { title: set.nameEn, subtitle: set.nameLatam } : { title: set.nameLatam, subtitle: set.nameEn }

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
    const owned = ownedIds.has(card.id)
    if (own === 'tengo') return owned
    if (own === 'faltan') return !owned
    return true
  })

  return (
    <section aria-label={names.title}>
      <button type="button" onClick={onBack} className="mt-3 font-mono text-xs text-lime">
        ← Expansiones
      </button>
      <h2 className="mt-2 font-display text-3xl leading-none tracking-wide uppercase">{names.title}</h2>
      {fold(names.subtitle) !== fold(names.title) ? <p className="mt-1 text-sm text-muted">{names.subtitle}</p> : null}
      <p className="mt-1 font-mono text-[10px] tracking-wide text-muted uppercase">
        {[releaseDate ? formatRelease(releaseDate) : null, set.id].filter(Boolean).join(' · ')}
      </p>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {(['all', 'ES-LATAM', 'EN'] as const).map((item) => (
          <Chip key={item} active={progress === item} onClick={() => onProgress(item)}>
            {item === 'all' ? 'Todos' : item}
          </Chip>
        ))}
      </div>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
        {(['todas', 'tengo', 'faltan'] as const).map((item) => (
          <Chip key={item} active={own === item} onClick={() => setOwn(item)}>
            {item === 'todas' ? 'Todas' : item === 'tengo' ? 'Tengo' : 'Faltan'}
          </Chip>
        ))}
      </div>
      {status === 'loading' ? <p className="py-4 font-mono text-xs text-muted">Cargando cartas…</p> : null}
      {status === 'error' ? <p className="py-4 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && shown.length === 0 ? <p className="py-4 text-sm text-muted">No hay cartas en este filtro.</p> : null}
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
        {shown.map((card) => {
          const owned = ownedIds.has(card.id)
          const stack = stackFor(binder.cards, card.id, copyLanguage)
          const displayName = cardLang === 'EN' ? card.nameEn || card.name : card.name
          return (
            <li key={card.id} className={`flex flex-col overflow-hidden rounded-xl border bg-zinc-900/70 ${owned ? 'border-lime-400/60' : 'border-zinc-800'}`}>
              <button type="button" onClick={() => onOpenCard(card.id)} className="block w-full text-left">
                <CardImage
                  src={card.imageUrl}
                  fallbackSrc={card.imageFallbackUrl}
                  name={displayName}
                  number={card.numberLabel}
                  className="aspect-[2.5/3.5] w-full object-contain"
                />
              </button>
              <div className="flex items-end justify-between gap-2 px-2 py-2">
                <button type="button" onClick={() => onOpenCard(card.id)} className="min-w-0 text-left">
                  <p className="truncate text-sm font-semibold text-white">{displayName}</p>
                  <p className="mt-0.5 font-mono text-[12px] text-lime-400">{card.numberLabel}</p>
                  <p className="font-mono text-[10px] tracking-wide text-zinc-400 uppercase">{owned ? 'Tengo' : 'Falta'}</p>
                </button>
                <CopyStepper
                  cardId={card.id}
                  signedIn={Boolean(binder.session)}
                  language={copyLanguage}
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

function ownedSet(cards: BinderCardRow[], setId: string, progress: ProgressLanguage): Set<string> {
  const ids = new Set<string>()
  for (const card of cards) {
    if (setIdFromCard(card.card_id) !== setId) continue
    if (progress !== 'all' && card.language !== progress) continue
    ids.add(card.card_id)
  }
  return ids
}

function stackFor(cards: BinderCardRow[], cardId: string, language: CardLanguage): BinderCardRow | null {
  return (
    cards.find((card) => card.card_id === cardId && card.language === language && card.variant === 'normal' && card.condition === 'NM') ??
    cards.find((card) => card.card_id === cardId && card.language === language) ??
    null
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${active ? 'border-lime-400 bg-lime-400 font-semibold text-zinc-950' : 'border-zinc-700 text-zinc-300'}`}
    >
      {children}
    </button>
  )
}

function formatRelease(value: string): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}
