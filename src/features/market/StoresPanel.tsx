import { useEffect, useMemo, useState } from 'react'
import { FilterSelect } from '../../components/FilterSelect'
import { listStores, type StoreSummary } from '../../services/stores'
import { FilterGroup } from './FilterGroup'
import { FilterToggle } from './FilterToggle'
import { activeFilterCount } from './listingFilters'
import { StoreCard } from './StoreCard'
import { hasStoreFilter, NO_STORE_FILTER, storeStateOptions, visibleStores, type StoreDelivery, type StoreSort } from './storeFilters'

const DELIVERY_OPTIONS: [StoreDelivery, string][] = [
  ['all', 'Todas las entregas'],
  ['personal', 'Entrega personal'],
  ['shipping', 'Envío nacional'],
]
const SORT_OPTIONS: [StoreSort, string][] = [
  ['listings', 'Más publicaciones'],
  ['recent', 'Recientes'],
  ['name', 'A–Z'],
]

/** Tiendas con página pública. `revision` cambia cuando se guarda una publicación, para volver a cargar. */
export function StoresPanel({ revision }: { revision: number }) {
  const [filter, setFilter] = useState(NO_STORE_FILTER)
  const [sort, setSort] = useState<StoreSort>('listings')
  const [rows, setRows] = useState<StoreSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setError(null)
    void listStores()
      .then((next) => {
        if (live) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar las tiendas.')
      })
    return () => {
      live = false
    }
  }, [revision])

  const states = useMemo(() => storeStateOptions(rows ?? []), [rows])
  // Si al recargar ya no hay tiendas en el estado elegido, se vuelve a mostrar todo.
  const active = useMemo(
    () => (states.some(([id]) => id === filter.state) ? filter : { ...filter, state: 'all' }),
    [states, filter],
  )
  const visible = useMemo(() => visibleStores(rows ?? [], active, sort), [rows, active, sort])

  return (
    <>
      <p className="text-sm text-muted">Tiendas de vendedores verificados. Entra a su página para ver su catálogo, reseñas y contacto.</p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filter.query}
          onChange={(event) => setFilter({ ...active, query: event.target.value })}
          placeholder="Buscar tienda, ciudad o estado..."
          aria-label="Buscar tienda, ciudad o estado"
          className="h-10 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm text-paper placeholder:text-muted sm:w-80 sm:flex-none"
        />
        <FilterGroup count={activeFilterCount([active.state, active.delivery], [active.active])}>
          <FilterSelect label="Estado" value={active.state} options={states} onChange={(state) => setFilter({ ...active, state })} />
          <FilterSelect
            label="Tipo de entrega"
            value={active.delivery}
            options={DELIVERY_OPTIONS}
            onChange={(delivery) => setFilter({ ...active, delivery })}
          />
          <FilterSelect label="Ordenar por" value={sort} options={SORT_OPTIONS} onChange={setSort} />
          <FilterToggle
            label="Con publicaciones activas"
            checked={active.active}
            onChange={(only) => setFilter({ ...active, active: only })}
          />
          {hasStoreFilter(active) ? (
            <button
              type="button"
              onClick={() => setFilter(NO_STORE_FILTER)}
              className="h-10 rounded-full border border-line px-4 text-sm text-paper transition-colors hover:border-accent-text hover:text-accent-text"
            >
              Limpiar filtros
            </button>
          ) : null}
        </FilterGroup>
      </div>

      {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
      {rows == null ? <p className="py-4 text-sm text-muted">Cargando tiendas…</p> : null}
      {rows && visible.length === 0 && !error ? (
        <p className="py-4 text-sm text-muted">{rows.length === 0 ? 'Todavía no hay tiendas publicadas.' : 'No hay tiendas con esos filtros.'}</p>
      ) : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((store) => (
          <li key={store.sellerId} className="min-w-0">
            <StoreCard store={store} />
          </li>
        ))}
      </ul>
    </>
  )
}
