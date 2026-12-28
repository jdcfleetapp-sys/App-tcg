import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { LoadError } from '../../components/LoadError'
import { useEffect, useMemo, useState } from 'react'
import { plural } from '../../lib/plural'
import { useActiveBinder } from '../../context/activeBinder'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardLanguage } from '../../engine/priceEngine'
import { useBinderQuotes } from '../binders/useBinderQuotes'
import {
  ERA_FILTERS,
  collectionTarget,
  listJapaneseSetSeries,
  listSetSeries,
  subscribeSetCatalog,
  type SetSerie,
} from '../../services/sets'
import { expansionCatalog, expansionListPath, expansionSetId, expansionSetPath, type ExpansionCatalog } from './expansionRoute'
import type { CardPreview } from '../search/cardPreview'
import { SetDetailView } from './SetDetailView'
import { SetLogo } from './SetLogo'
import { PageTitle } from '../../components/PageTitle'
import { matchesSearchQuery } from '../../services/tcgdex'
import { setOwnership, setProgress } from '@kardexia/shared/catalog/setOwnership'

export function SetExplorer({ onOpenCard }: { onOpenCard: (preview: CardPreview) => void }) {
  const { cardLang } = usePreferences()
  const money = useFormatMoney()
  const binder = useActiveBinder()
  const quotes = useBinderQuotes(binder.cards)
  const [series, setSeries] = useState<SetSerie[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [era, setEra] = useState('todas')
  const [catalog, setCatalog] = useState<ExpansionCatalog>(() => expansionCatalog())
  const [setId, setSetId] = useState<string | null>(() => expansionSetId())
  const viewLang: CardLanguage = catalog === 'jp' ? 'JP' : cardLang

  useEffect(() => {
    const id = expansionSetId()
    setSetId(id)
    setCatalog(expansionCatalog())
    if (!id || history.state?.kardexia === 'set') return
    const url = `${window.location.pathname}${window.location.search}`
    history.replaceState({ kardexia: 'sets' }, '', expansionListPath(expansionCatalog()))
    history.pushState({ kardexia: 'set', setId: id }, '', url)
  }, [])

  useEffect(() => {
    function onPop() {
      setSetId(expansionSetId())
      setCatalog(expansionCatalog())
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    let active = true
    setStatus('loading')
    const load = catalog === 'jp' ? listJapaneseSetSeries() : listSetSeries()
    void load
      .then((rows) => {
        if (!active) return
        setSeries(rows)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setStatus('error')
        setError(friendlyError(reason, 'No pude abrir las expansiones.'))
      })
    const stop =
      catalog === 'western'
        ? subscribeSetCatalog((rows) => {
            if (!active) return
            setSeries(rows)
            setStatus('ready')
          })
        : () => undefined
    return () => {
      active = false
      stop()
    }
  }, [catalog, attempt])

  const selected = useMemo(() => series.flatMap((serie) => serie.sets).find((set) => set.id === setId) ?? null, [series, setId])
  const allowed = ERA_FILTERS.find((item) => item.id === era)?.series ?? []

  const visible = series
    .map((serie) => ({
      ...serie,
      sets: serie.sets.filter((set) => {
        if (catalog === 'western' && allowed.length > 0 && !allowed.includes(serie.id)) return false
        if (!query.trim()) return true
        return matchesSearchQuery(query, [...set.searchTerms, set.nameSpain, set.nameEn, set.nameLatam, set.id])
      }),
    }))
    .filter((serie) => serie.sets.length > 0)
  const firstSets = new Set(visible.flatMap((serie) => serie.sets.map((set) => set.id)).slice(0, 8))

  function chooseCatalog(next: ExpansionCatalog) {
    setCatalog(next)
    setSetId(null)
    setEra('todas')
    setQuery('')
    const path = expansionListPath(next)
    if (window.location.pathname !== path) {
      history.pushState({ kardexia: 'sets' }, '', path)
    }
  }

  function choose(next: string | null) {
    setSetId(next)
    if (!next) return
    if (!window.location.pathname.startsWith('/expansiones')) {
      history.pushState({ kardexia: 'sets' }, '', expansionListPath(catalog))
    }
    history.pushState({ kardexia: 'set', setId: next }, '', expansionSetPath(next, catalog))
  }

  function goBack() {
    history.back()
  }

  if (selected) {
    return <SetDetailView set={selected} catalog={catalog} onBack={goBack} onOpenCard={onOpenCard} />
  }

  return (
    <section aria-label="Explorador de expansiones">
      <header className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <PageTitle>Expansiones Pokémon</PageTitle>
          <div className="inline-flex rounded-full border border-line bg-subtle p-0.5" role="group" aria-label="Catálogo">
            {(
              [
                ['western', 'Occidental'],
                ['jp', 'Japonés (JP)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={catalog === id}
                onClick={() => chooseCatalog(id)}
                className={`rounded-full px-3 py-1 text-[11px] ${
                  catalog === id ? 'bg-lime font-semibold text-accent-fg' : 'text-paper hover:bg-subtle-hover'
                }`}
              >
                {label}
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
          className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-paper outline-none placeholder:text-muted sm:max-w-xs"
        />
      </header>
      {catalog === 'western' ? (
        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto">
          {ERA_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setEra(item.id)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] ${era === item.id ? 'border-lime bg-lime font-semibold text-accent-fg' : 'border-line bg-subtle text-paper hover:bg-subtle-hover'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {status === 'loading' ? <SetSkeleton /> : null}
      {status === 'error' ? <LoadError message={error ?? 'No pude abrir las expansiones.'} onRetry={() => setAttempt((value) => value + 1)} /> : null}
      {status === 'ready' && visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">Ninguna expansión coincide con esa búsqueda.</p>
      ) : null}

      {visible.map((serie) => (
        <section key={serie.id} className="mt-5">
          <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">
            {catalog === 'jp' ? serie.nameLatam : cardLang === 'EN' ? serie.nameEn : serie.nameLatam}
          </h2>
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {serie.sets.map((set) => {
              const owned = setOwnership(binder.cards, quotes.lines, set.id, viewLang, catalog)
              const target = collectionTarget(set)
              const percent = setProgress(owned.unique, target)
              const title = catalog === 'jp' ? set.nameLatam : cardLang === 'EN' ? set.nameEn : set.nameLatam
              const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)
              return (
                <li key={set.id}>
                  <button
                    type="button"
                    onClick={() => choose(set.id)}
                    className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-line bg-surface p-2.5 text-left transition hover:border-lime"
                  >
                    <span className="mb-1.5 flex min-h-4 w-full items-center justify-end px-1 text-xs leading-4 text-muted tabular-nums">
                      {set.releaseDate ? formatRelease(set.releaseDate, viewLang) : null}
                    </span>
                    <span className="flex h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-line/70 bg-[#181E1A] p-4 [[data-theme=light]_&]:bg-neutral-100/90 sm:h-32">
                      <span className="flex h-full w-full items-center justify-center transition-transform duration-300 ease-out group-hover:scale-105">
                        <SetLogo set={set} lang={viewLang} name={title} priority={firstSets.has(set.id)} />
                      </span>
                    </span>
                    <span className="mt-2.5 flex w-full flex-1 flex-col gap-1 px-1 pb-0.5">
                      <span className="line-clamp-2 text-sm leading-snug font-semibold text-paper" title={title}>
                        {title}
                      </span>
                      <span className="mt-auto flex items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
                        <span>{target ? `${owned.unique}/${plural(target, 'carta')}` : plural(owned.unique, 'carta')}</span>
                        {owned.unique > 0 ? <span className="font-medium text-paper">{value}</span> : null}
                      </span>
                      {target ? (
                        <span aria-hidden="true" className="mt-0.5 block h-1 w-full overflow-hidden rounded-full bg-line">
                          <span className="block h-full rounded-full bg-lime transition-all" style={{ width: `${percent}%`, minWidth: owned.unique > 0 ? 4 : 0 }} />
                        </span>
                      ) : null}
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
    <ul className="mt-5 grid min-h-dvh grid-cols-2 content-start gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6" aria-hidden>
      {Array.from({ length: 12 }, (_, index) => (
        <li key={index} className="h-52 animate-pulse rounded-xl border border-line bg-subtle" />
      ))}
    </ul>
  )
}

function formatRelease(value: string, language: CardLanguage): string {
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(language === 'EN' ? 'en-US' : 'es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}
