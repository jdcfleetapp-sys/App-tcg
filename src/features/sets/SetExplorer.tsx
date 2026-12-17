import { useEffect, useMemo, useState } from 'react'
import { useActiveBinder } from '../../context/activeBinder'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import { useBinderQuotes } from '../binders/useBinderQuotes'
import {
  ERA_FILTERS,
  collectionTarget,
  listSetSeries,
  setIdFromCard,
  type SetSerie,
} from '../../services/sets'
import { SetDetailView } from './SetDetailView'
import { SetLogo } from './SetLogo'

let openSetId: string | null = null

export function SetExplorer({ onOpenCard }: { onOpenCard: (cardId: string) => void }) {
  const { cardLang, setCardLang } = usePreferences()
  const money = useFormatMoney()
  const binder = useActiveBinder()
  const quotes = useBinderQuotes(binder.cards)
  const [series, setSeries] = useState<SetSerie[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [era, setEra] = useState('todas')
  const [setId, setSetId] = useState<string | null>(openSetId)

  useEffect(() => {
    let active = true
    void listSetSeries()
      .then((rows) => {
        if (!active) return
        setSeries(rows)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setStatus('error')
        setError(reason instanceof Error ? reason.message : 'No pude abrir las expansiones.')
      })
    return () => {
      active = false
    }
  }, [])

  const selected = useMemo(() => series.flatMap((serie) => serie.sets).find((set) => set.id === setId) ?? null, [series, setId])
  const needle = fold(query)
  const allowed = ERA_FILTERS.find((item) => item.id === era)?.series ?? []

  const visible = series
    .map((serie) => ({
      ...serie,
      sets: serie.sets.filter((set) => {
        if (allowed.length > 0 && !allowed.includes(serie.id)) return false
        if (!needle) return true
        return set.searchTerms.some((term) => fold(term).includes(needle)) || fold(set.nameSpain).includes(needle)
      }),
    }))
    .filter((serie) => serie.sets.length > 0)

  function choose(next: string | null) {
    openSetId = next
    setSetId(next)
  }

  if (selected) {
    return <SetDetailView set={selected} onBack={() => choose(null)} onOpenCard={onOpenCard} />
  }

  return (
    <section aria-label="Explorador de expansiones">
      <header className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl tracking-wide text-white uppercase">Expansiones Pokémon</h1>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-800 bg-zinc-900 p-1" role="group" aria-label="Idioma de las expansiones">
            {(['ES-LATAM', 'EN'] as const).map((language) => (
              <button
                key={language}
                type="button"
                aria-pressed={cardLang === language}
                onClick={() => setCardLang(language)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${cardLang === language ? 'bg-lime-400 text-zinc-950' : 'text-zinc-400'}`}
              >
                {language}
              </button>
            ))}
          </div>
        </div>
        <input
          id="set-query"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar expansión..."
          aria-label="Buscar expansión"
          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white outline-none placeholder:text-zinc-500 sm:max-w-xs"
        />
      </header>
      <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
        {ERA_FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setEra(item.id)}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] ${era === item.id ? 'bg-zinc-100 font-semibold text-zinc-950' : 'text-zinc-500'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {status === 'loading' ? <SetSkeleton /> : null}
      {status === 'error' ? <p className="py-4 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">Ninguna expansión coincide con esa búsqueda.</p>
      ) : null}

      {visible.map((serie) => (
        <section key={serie.id} className="mt-5">
          <h2 className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
            {cardLang === 'EN' ? serie.nameEn : serie.nameLatam}
          </h2>
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {serie.sets.map((set) => {
              const owned = ownership(binder.cards, quotes.lines, set.id, cardLang)
              const target = collectionTarget(set)
              const percent = target ? Math.min(100, Math.round((owned.unique / target) * 100)) : 0
              const title = cardLang === 'EN' ? set.nameEn : set.nameLatam
              const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)
              return (
                <li key={set.id}>
                  <button
                    type="button"
                    onClick={() => choose(set.id)}
                    className="relative flex h-full w-full flex-col items-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 pb-4 text-center transition hover:border-lime-400/60"
                  >
                    {set.releaseDate ? (
                      <span className="absolute top-2 right-2 text-[10px] text-zinc-500">{formatRelease(set.releaseDate, cardLang)}</span>
                    ) : null}
                    <span className="my-1 flex h-16 w-full items-center justify-center">
                      <SetLogo urls={set.logoUrls} code={set.id.toUpperCase()} />
                    </span>
                    <p className="line-clamp-2 min-h-8 text-xs font-semibold text-zinc-100">{title}</p>
                    <p className="mt-1 text-[10px] text-zinc-500">{target ? `${target} cartas` : 'Cartas'}</p>
                    {owned.unique > 0 ? (
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {owned.unique}/{target ?? '—'} · {value}
                      </p>
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 h-1 bg-zinc-800">
                      <span className="block h-full bg-lime-400" style={{ width: `${percent}%` }} />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}

function SetSkeleton() {
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6" aria-hidden>
      {Array.from({ length: 12 }, (_, index) => (
        <li key={index} className="h-36 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/70" />
      ))}
    </ul>
  )
}

function ownership(
  cards: { card_id: string; language: CardLanguage | null }[],
  lines: { cardId: string; language: CardLanguage; intercambio: number | null; quantity: number }[],
  setId: string,
  language: CardLanguage,
) {
  const ids = new Set<string>()
  for (const card of cards) {
    if (setIdFromCard(card.card_id) !== setId) continue
    if (card.language !== language) continue
    ids.add(card.card_id)
  }
  let valueMxn = 0
  for (const line of lines) {
    if (setIdFromCard(line.cardId) !== setId) continue
    if (line.language !== language) continue
    valueMxn += (line.intercambio ?? 0) * line.quantity
  }
  return { unique: ids.size, valueMxn }
}

function formatRelease(value: string, language: CardLanguage): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language === 'EN' ? 'en-US' : 'es-MX', { month: 'short', year: 'numeric' }).format(date)
}

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}
