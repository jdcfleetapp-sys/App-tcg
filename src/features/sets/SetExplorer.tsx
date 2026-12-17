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
      <label className="mt-3 block font-mono text-[10px] tracking-[0.16em] text-muted uppercase" htmlFor="set-query">
        Buscar expansión
      </label>
      <input
        id="set-query"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Evoluciones Prismáticas, sv08.5"
        className="mt-2 w-full border border-line bg-ink px-3 py-2 text-base text-paper outline-none"
      />
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {(['all', 'ES-LATAM', 'EN'] as const).map((item) => (
          <FilterChip key={item} active={progress === item} onClick={() => setProgress(item)}>
            {item === 'all' ? 'Todos' : item}
          </FilterChip>
        ))}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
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
          <h2 className="font-display text-2xl tracking-wide uppercase">{cardLang === 'EN' ? serie.nameEn : serie.nameLatam}</h2>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            {serie.sets.map((set) => {
              const owned = ownership(binder.cards, quotes.lines, set.id, progress)
              const target = collectionTarget(set)
              const percent = target ? Math.min(100, Math.round((owned.unique / target) * 100)) : 0
              const names = titles(set, cardLang)
              const value = quotes.loading && owned.unique > 0 ? '…' : money(owned.valueMxn)
              return (
                <li key={set.id}>
                  <button type="button" onClick={() => choose(set.id)} className="block w-full border border-line p-3 text-left">
                    <div className="flex items-start justify-between gap-3">
                      <SetLogo set={set} />
                      <SetSymbol url={set.symbolUrl} />
                    </div>
                    <p className="mt-2 font-display text-xl leading-none tracking-wide uppercase">{names.title}</p>
                    {names.subtitle ? <p className="mt-1 truncate text-xs text-muted">{names.subtitle}</p> : null}
                    <p className="mt-1 font-mono text-[10px] tracking-wide text-muted uppercase">
                      {[set.releaseDate ? formatRelease(set.releaseDate) : null, set.id].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-3 h-1.5 bg-line">
                      <div className="h-full bg-lime" style={{ width: `${percent}%` }} />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <p className="font-mono text-xs text-paper">
                        {owned.unique} / {target ?? '—'} · {target ? `${percent}%` : '—'}
                      </p>
                      <p className="font-mono text-xs text-lime">{value}</p>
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
  if (!current) return null
  return <img src={current} alt="" className="h-6 w-6 shrink-0 object-contain" onError={() => setStep((value) => value + 1)} />
}

function SetLogo({ set }: { set: CatalogSet }) {
  const sources = assetCandidates(set.logoUrl)
  const [step, setStep] = useState(0)
  const current = sources[step]
  if (!current) return null
  return (
    <img
      src={current}
      alt=""
      className="h-14 max-w-full object-contain object-left"
      onError={() => setStep((value) => value + 1)}
    />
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
      className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[11px] tracking-wide ${active ? 'border-lime bg-lime text-ink' : 'border-line text-paper'}`}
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
