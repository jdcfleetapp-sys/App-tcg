import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { FilterSelect } from '../../components/FilterSelect'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { listMarketListings, type MarketListing } from '../../services/market'
import { listingGrade } from './listingContact'
import { ListingDetailModal } from './ListingDetailModal'
import { SealedRadarPanel } from './SealedRadarPanel'
import { useMarketIntent } from './marketIntent'

type ConditionFilter = CardCondition | 'graded' | 'all'

const CONDITION_OPTIONS: [ConditionFilter, string][] = [
  ['all', 'Todas las condiciones'],
  ...CONDITIONS.map((item): [ConditionFilter, string] => [item, item]),
  ['graded', 'Gradeadas'],
]
const LANGUAGE_OPTIONS: [CardLanguage | 'all', string][] = [
  ['all', 'Todos los idiomas'],
  ['ES-LATAM', 'ES-LATAM'],
  ['EN', 'EN'],
  ['JP', 'JP'],
]

/** `onSeller` lleva a Mi perfil → Vendedor: registro o panel, según la cuenta. */
export function MarketPanel({ session, onSeller }: { session: Session | null; onSeller: () => void }) {
  const { filter, revision, published } = useMarketIntent()
  const { country } = usePreferences()
  const [section, setSection] = useState<'p2p' | 'sealed'>(filter ? 'p2p' : 'sealed')

  // Llegar desde una carta o recién publicarla lleva a las cartas, no al producto cerrado.
  useEffect(() => {
    if (filter) setSection('p2p')
  }, [filter])
  useEffect(() => {
    if (published) setSection(published === 'card' ? 'p2p' : 'sealed')
  }, [published, revision])

  return (
    <section aria-label="Mercado" className="py-3">
      <div className="inline-flex rounded-full border border-line p-0.5" role="tablist" aria-label="Sección del mercado">
        {(
          [
            ['sealed', 'Producto Cerrado'],
            ['p2p', 'Cartas'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            onClick={() => setSection(id)}
            className={`min-h-10 touch-manipulation rounded-full px-4 py-1.5 text-sm ${
              section === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3">
        {section === 'sealed' ? (
          <SealedRadarPanel session={session} country={country} revision={revision} />
        ) : (
          <CardMarket country={country} onSeller={onSeller} />
        )}
      </div>
    </section>
  )
}

function CardMarket({ country, onSeller }: { country: string; onSeller: () => void }) {
  const { filter, clearFilter, revision, canPublish } = useMarketIntent()
  const [draft, setDraft] = useState('')
  const [text, setText] = useState('')
  const [condition, setCondition] = useState<ConditionFilter>('all')
  const [language, setLanguage] = useState<CardLanguage | 'all'>('all')
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<MarketListing | null>(null)

  useEffect(() => {
    let live = true
    setError(null)
    void listMarketListings({ category: 'card', cardId: filter?.cardId ?? null, text, condition, language, countryCode: country })
      .then((next) => {
        if (live) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar el mercado.')
      })
    return () => {
      live = false
    }
  }, [filter, text, condition, language, revision, country])

  return (
    <>
      <p className="text-sm text-muted">
        Cartas de vendedores verificados. El precio oficial de Kardexia no se mezcla con estos precios.{' '}
        <button type="button" onClick={onSeller} className="min-h-8 text-accent-text hover:underline">
          {canPublish ? 'Administrar mis publicaciones' : 'Registrarme como vendedor'}
        </button>
      </p>

      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          setText(draft.trim())
        }}
      >
        <input
          type="search"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            if (!event.target.value) setText('')
          }}
          placeholder="Buscar carta"
          aria-label="Buscar en el mercado"
          className="h-10 min-w-48 flex-1 rounded-full border border-line bg-surface px-4 text-sm text-paper placeholder:text-muted"
        />
        <button
          type="submit"
          className="h-10 rounded-full border border-line px-4 text-sm font-semibold text-paper transition-colors hover:border-accent-text hover:text-accent-text"
        >
          Buscar
        </button>
        <FilterSelect label="Condición" value={condition} options={CONDITION_OPTIONS} onChange={setCondition} />
        <FilterSelect label="Idioma" value={language} options={LANGUAGE_OPTIONS} onChange={setLanguage} />
      </form>

      {filter ? (
        <button
          type="button"
          onClick={clearFilter}
          className="mt-3 min-h-9 rounded-full border border-line px-3 py-1 text-xs text-paper hover:bg-subtle"
        >
          Solo {filter.name} ×
        </button>
      ) : null}

      {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
      {rows == null ? <p className="py-4 text-sm text-muted">Cargando mercado…</p> : null}
      {rows && rows.length === 0 && !error ? <p className="py-4 text-sm text-muted">No hay publicaciones con esos filtros.</p> : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(rows ?? []).map((listing) => (
          <li key={listing.id} className="min-w-0">
            <ListingCard listing={listing} onOpen={() => setSelected(listing)} />
          </li>
        ))}
      </ul>
      {selected ? <ListingDetailModal listing={selected} onClose={() => setSelected(null)} /> : null}
    </>
  )
}

function ListingCard({ listing, onOpen }: { listing: MarketListing; onOpen: () => void }) {
  const money = useFormatMoney()
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl
  const place = [listing.city, listing.state].filter(Boolean).join(', ')
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex h-full w-full gap-3 rounded-xl border border-line bg-surface p-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-text hover:shadow-sm motion-reduce:transform-none"
    >
      {thumb ? (
        <img src={thumb} alt="" loading="lazy" className="h-24 w-[4.3rem] shrink-0 rounded-lg bg-subtle object-cover" />
      ) : (
        <span className="grid h-24 w-[4.3rem] shrink-0 place-items-center rounded-lg border border-line text-[11px] text-muted">Sin foto</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-display text-base leading-tight font-semibold tracking-tight text-paper">{listing.title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          {[listing.setName, listing.language, listingGrade(listing)].filter(Boolean).join(' · ')}
        </span>
        <span className="mt-1.5 block font-display text-xl leading-none font-semibold text-paper tabular-nums">
          {listing.priceMxn == null ? 'Sin precio' : money(listing.priceMxn)}
        </span>
        <span className="mt-1.5 block truncate text-xs text-muted">
          {listing.storeName}
          {place ? ` · ${place}` : ''}
        </span>
      </span>
    </button>
  )
}
