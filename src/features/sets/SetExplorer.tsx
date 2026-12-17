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
  type CatalogSet,
  type SetSerie,
} from '../../services/sets'
import { SetDetailView } from './SetDetailView'

export type ProgressLanguage = 'all' | CardLanguage

let openSetId: string | null = null

export function SetExplorer({ onOpenCard }: { onOpenCard: (cardId: string) => void }) {
  const { cardLang } = usePreferences()
  const money = useFormatMoney()
  const binder = useActiveBinder()
  const quotes = useBinderQuotes(binder.cards)
  const [series, setSeries] = useState<SetSerie[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [era, setEra] = useState('todas')
  const [progress, setProgress] = useState<ProgressLanguage>(cardLang)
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
    return (
      <SetDetailView
        set={selected}
        progress={progress}
        onProgress={setProgress}
        onBack={() => choose(null)}
        onOpenCard={onOpenCard}
      />
    )
  }

  return (
    <section aria-label="Explorador de expansiones">
      <label className="mt-4 block text-xs font-medium tracking-wide text-zinc-400" htmlFor="set-query">
        Buscar expansión
      </label>
      <input
        id="set-query"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Evoluciones Prismáticas, sv08.5"
        className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-base text-white outline-none placeholder:text-zinc-500"
      />
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {(['all', 'ES-LATAM', 'EN'] as const).map((item) => (
          <FilterChip key={item} active={progress === item} onClick={() => setProgress(item)}>
            {item === 'all' ? 'Todos' : item}
          </FilterChip>
        ))}
      </div>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
        {ERA_FILTERS.map((item) => (
          <FilterChip key={item.id} active={era === item.id} onClick={() => setEra(item.id)}>
            {item.label}
          </FilterChip>
        ))}
      </div>

      {status === 'loading' ? <p className="py-4 font-mono text-xs text-muted">Cargando expansiones…</p> : null}
      {status === 'error' ? <p className="py-4 font-mono text-xs text-alert">{error}</p> : null}
      {status === 'ready' && visible.length === 0 ? (
        <p className="py-4 text-sm text-muted">Ninguna expansión coincide con esa búsqueda.</p>
      ) : null}

      {visible.map((serie) => (
        <section key={serie.id} className="mt-4">
          <h2 className="font-display text-2xl tracking-wide text-white uppercase">{cardLang === 'EN' ? serie.nameEn : serie.nameLatam}</h2>
          <ul className="mt-3 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {serie.sets.map((set) => {
              const owned = ownership(binder.cards, quotes.lines, set.id, progress)
              const target = collectionTarget(set)
              const percent = target ? Math.min(100, Math.round((owned.unique / target) * 100)) : 0
              const names = titles(set, cardLang)
              const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)
              const meta = [set.releaseDate ? formatRelease(set.releaseDate) : null, set.id.toUpperCase()].filter(Boolean).join(' · ')
              return (
                <li key={set.id} className="h-full">
                  <button
                    type="button"
                    onClick={() => choose(set.id)}
                    className="flex h-full w-full flex-col rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 text-left shadow-sm shadow-black/40 transition hover:border-lime-400/50"
                  >
                    <div className="flex h-16 items-center justify-between gap-3">
                      <SetLogo set={set} />
                      <SetSymbol url={set.symbolUrl} />
                    </div>
                    <p className="mt-3 truncate text-sm font-semibold text-white">{names.title}</p>
                    <p className="mt-0.5 h-4 truncate text-xs text-zinc-400">{names.subtitle ?? ''}</p>
                    <p className="mt-2 inline-flex w-fit rounded-full bg-zinc-800 px-2 py-0.5 font-mono text-[10px] tracking-wide text-zinc-400 uppercase">
                      {meta}
                    </p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-800">
                      <div className="h-full rounded-full bg-lime-400" style={{ width: `${percent}%` }} />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <p className="font-mono text-xs text-zinc-200">
                        {owned.unique} / {target ?? '—'} · {target ? `${percent}%` : '—'}
                      </p>
                      <p className="font-mono text-xs font-semibold text-lime-400">{value}</p>
                    </div>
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

function ownership(
  cards: { card_id: string; language: CardLanguage | null }[],
  lines: { cardId: string; language: CardLanguage; intercambio: number | null; quantity: number }[],
  setId: string,
  progress: ProgressLanguage,
) {
  const ids = new Set<string>()
  for (const card of cards) {
    if (setIdFromCard(card.card_id) !== setId) continue
    if (progress !== 'all' && card.language !== progress) continue
    ids.add(card.card_id)
  }
  let valueMxn = 0
  for (const line of lines) {
    if (setIdFromCard(line.cardId) !== setId) continue
    if (progress !== 'all' && line.language !== progress) continue
    valueMxn += (line.intercambio ?? 0) * line.quantity
  }
  return { unique: ids.size, valueMxn }
}

function titles(set: CatalogSet, language: CardLanguage): { title: string; subtitle: string | null } {
  if (language === 'EN') {
    return { title: set.nameEn, subtitle: sameName(set.nameEn, set.nameLatam) ? null : set.nameLatam }
  }
  return { title: set.nameLatam, subtitle: sameName(set.nameLatam, set.nameEn) ? null : set.nameEn }
}

function SetSymbol({ url }: { url: string | null }) {
  const sources = assetCandidates(url)
  const [step, setStep] = useState(0)
  const current = sources[step]
  if (!current) return <span className="h-6 w-6 shrink-0" />
  return <img src={current} alt="" className="h-6 w-6 shrink-0 object-contain" onError={() => setStep((value) => value + 1)} />
}

function SetLogo({ set }: { set: CatalogSet }) {
  const sources = [...assetCandidates(set.logoUrl), ...assetCandidates(set.logoFallbackUrl)]
  const unique = [...new Set(sources)]
  const [step, setStep] = useState(0)
  const current = unique[step]
  if (!current) return <SetCodeBadge id={set.id} />
  return (
    <img
      src={current}
      alt=""
      className="max-h-14 max-w-[75%] object-contain object-left"
      onError={() => setStep((value) => value + 1)}
    />
  )
}

function SetCodeBadge({ id }: { id: string }) {
  return (
    <span className="grid h-14 min-w-16 place-items-center rounded-lg bg-gradient-to-br from-zinc-600/80 to-zinc-900 px-3 ring-1 ring-white/10">
      <span className="font-display text-lg tracking-wider text-white">{id.toUpperCase()}</span>
    </span>
  )
}

function assetCandidates(base: string | null): string[] {
  if (!base) return []
  if (/\.(webp|png|jpe?g)$/i.test(base)) return [base]
  return [`${base}.webp`, `${base}.png`]
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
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

function sameName(left: string, right: string): boolean {
  return fold(left) === fold(right)
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
}
