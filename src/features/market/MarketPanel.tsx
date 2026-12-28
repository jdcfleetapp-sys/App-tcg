import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { LoadError } from '../../components/LoadError'
import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FilterSelect } from '../../components/FilterSelect'
import { usePreferences } from '../../context/PreferencesContext'
import type { CardCondition, CardLanguage } from '../../engine/priceEngine'
import { CONDITIONS } from '../../lib/conditions'
import { listMarketListings, MARKET_AVAILABILITY, type MarketListing } from '../../services/market'
import { FilterBar } from './FilterBar'
import { ListingCard } from './ListingCard'
import { listingMatches } from './listingContact'
import { activeFilterCount, activePlaceFilter, matchesPlaceFilter, NO_PLACE_FILTER } from './listingFilters'
import { ListingDetailModal } from './ListingDetailModal'
import { PlaceFilters } from './PlaceFilters'
import { SealedRadarPanel } from './SealedRadarPanel'
import { StoresPanel } from './StoresPanel'
import { useMarketIntent } from './marketIntent'
import { searchForSection, sectionFromSearch, type MarketSection } from './marketSection'
import { storeOptions } from './storeOptions'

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

const SECTIONS: [MarketSection, string][] = [
  ['sealed', 'Producto Cerrado'],
  ['p2p', 'Cartas'],
  ['stores', 'Tiendas'],
]

/** Deja la pestaña en la dirección, sin sumar pasos al historial, para volver a ella con Atrás. */
function writeSection(section: MarketSection) {
  const { pathname, search, hash } = window.location
  if (pathname.replace(/\/+$/, '') !== '/mercado') return
  const next = searchForSection(search, section)
  if (next !== search) history.replaceState(history.state, '', `${pathname}${next}${hash}`)
}

/** `onSeller` lleva a Mi perfil → Vendedor: registro o panel, según la cuenta. */
export function MarketPanel({ session, onSeller }: { session: Session | null; onSeller: () => void }) {
  const { filter, revision, published } = useMarketIntent()
  const { country } = usePreferences()
  const [section, setSection] = useState<MarketSection>(
    () => sectionFromSearch(window.location.search) ?? (filter || published === 'card' ? 'p2p' : 'sealed'),
  )
  /** Lo ya atendido: al volver de una tienda no se repite y manda la pestaña de la dirección. */
  const handled = useRef({ filter, published, revision })

  // Llegar desde una carta o recién publicarla lleva a las cartas, no al producto cerrado.
  useEffect(() => {
    if (handled.current.filter === filter) return
    handled.current.filter = filter
    if (filter) setSection('p2p')
  }, [filter])
  useEffect(() => {
    if (handled.current.published === published && handled.current.revision === revision) return
    handled.current = { ...handled.current, published, revision }
    if (published) setSection(published === 'card' ? 'p2p' : 'sealed')
  }, [published, revision])

  useEffect(() => {
    writeSection(section)
    // Al volver a Mercado desde otra sección la dirección llega sin pestaña: se conserva la que estaba abierta.
    const onRoute = () => {
      if (window.location.pathname.replace(/\/+$/, '') !== '/mercado') return
      const next = sectionFromSearch(window.location.search)
      if (next) setSection(next)
      else writeSection(section)
    }
    window.addEventListener('popstate', onRoute)
    return () => window.removeEventListener('popstate', onRoute)
  }, [section])

  return (
    <section aria-label="Mercado" className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-raised p-0.5 no-scrollbar" role="tablist" aria-label="Sección del mercado">
          {SECTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={`min-h-10 touch-manipulation rounded-full px-3 py-1.5 text-sm whitespace-nowrap min-[375px]:px-4 ${
                section === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{MARKET_AVAILABILITY}</p>
      </div>
      <div className="mt-3">
        {section === 'sealed' ? (
          <SealedRadarPanel session={session} country={country} revision={revision} />
        ) : section === 'p2p' ? (
          <CardMarket country={country} onSeller={onSeller} />
        ) : (
          <StoresPanel revision={revision} />
        )}
      </div>
    </section>
  )
}

function CardMarket({ country, onSeller }: { country: string; onSeller: () => void }) {
  const { filter, clearFilter, revision, canPublish } = useMarketIntent()
  const [query, setQuery] = useState('')
  const [storeFilter, setStoreFilter] = useState('all')
  const [condition, setCondition] = useState<ConditionFilter>('all')
  const [language, setLanguage] = useState<CardLanguage | 'all'>('all')
  const [placeFilter, setPlaceFilter] = useState(NO_PLACE_FILTER)
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<MarketListing | null>(null)

  // Llegar por una carta concreta muestra todas sus publicaciones, no las que dejaba un filtro anterior.
  useEffect(() => {
    if (!filter) return
    setQuery('')
    setStoreFilter('all')
    setCondition('all')
    setLanguage('all')
    setPlaceFilter(NO_PLACE_FILTER)
  }, [filter])

  useEffect(() => {
    let live = true
    setError(null)
    void listMarketListings({ category: 'card', cardId: filter?.cardId ?? null, countryCode: country })
      .then((next) => {
        if (live) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(friendlyError(reason, 'No pude cargar el mercado.'))
      })
    return () => {
      live = false
    }
  }, [filter, revision, country, attempt])

  const stores = useMemo(() => storeOptions((rows ?? []).map((row) => ({ id: row.userId, name: row.storeName }))), [rows])
  // Si la tienda elegida se queda sin cartas al recargar, se vuelve a mostrar todo.
  const activeStore = stores.some(([id]) => id === storeFilter) ? storeFilter : 'all'

  const place = useMemo(() => activePlaceFilter(rows ?? [], placeFilter), [rows, placeFilter])

  const visible = useMemo(
    () =>
      (rows ?? []).filter((row) => {
        if (activeStore !== 'all' && row.userId !== activeStore) return false
        if (condition === 'graded' ? !row.isGraded : condition !== 'all' && row.condition !== condition) return false
        if (language !== 'all' && row.language !== language) return false
        if (!matchesPlaceFilter(row, place)) return false
        return listingMatches(row, query, row.storeName)
      }),
    [rows, activeStore, condition, language, place, query],
  )

  return (
    <>
      <p className="text-sm text-muted">
        Cartas de vendedores verificados. El precio oficial de Kardexia no se mezcla con estos precios.{' '}
        <button type="button" onClick={onSeller} className="min-h-8 text-accent-text hover:underline">
          {canPublish ? 'Administrar mis publicaciones' : 'Registrarme como vendedor'}
        </button>
      </p>

      <div className="mt-3">
        <FilterBar
          query={query}
          onQuery={setQuery}
          placeholder="Buscar carta"
          label="Buscar carta"
          count={activeFilterCount([condition, language, place.state, place.city, place.delivery])}
          primary={stores.length > 2 ? <FilterSelect label="Tienda" value={activeStore} options={stores} onChange={setStoreFilter} /> : null}
        >
          <FilterSelect label="Condición" value={condition} options={CONDITION_OPTIONS} onChange={setCondition} />
          <FilterSelect label="Idioma" value={language} options={LANGUAGE_OPTIONS} onChange={setLanguage} />
          <PlaceFilters places={rows ?? []} value={place} onChange={setPlaceFilter} />
        </FilterBar>
      </div>

      {filter ? (
        <button
          type="button"
          onClick={clearFilter}
          className="mt-3 min-h-9 rounded-full border border-line px-3 py-1 text-xs text-paper hover:bg-subtle"
        >
          Solo {filter.name} ×
        </button>
      ) : null}

      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            setRows(null)
            setAttempt((value) => value + 1)
          }}
        />
      ) : null}
      {rows == null ? <p className="py-4 text-sm text-muted">Cargando mercado…</p> : null}
      {rows && visible.length === 0 && !error ? (
        <p className="py-4 text-sm text-muted">
          {rows.length === 0 && !filter && !query.trim() && condition === 'all' && language === 'all' && activeStore === 'all'
            ? 'Todavía no hay cartas publicadas.'
            : 'No hay publicaciones con esos filtros.'}
        </p>
      ) : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((listing) => (
          <li key={listing.id} className="min-w-0">
            <ListingCard listing={listing} onOpen={() => setSelected(listing)} />
          </li>
        ))}
      </ul>
      {selected ? <ListingDetailModal listing={selected} onClose={() => setSelected(null)} /> : null}
    </>
  )
}
