import { useCallback, useEffect, useMemo, useState } from 'react'
import { CopyLinkButton } from '../../components/CopyLinkButton'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { storeUrl } from '../../lib/storePath'
import { whatsappHref } from '../../lib/whatsapp'
import { listStoreListings, MARKET_AVAILABILITY, type ListingCategory, type MarketListing } from '../../services/market'
import { getStore, type PublicStore } from '../../services/stores'
import { ListingCard } from '../market/ListingCard'
import { listingMatches } from '../market/listingContact'
import { activePlaceFilter, matchesPlaceFilter, NO_PLACE_FILTER } from '../market/listingFilters'
import { PlaceFilters } from '../market/PlaceFilters'
import { ListingDetailModal } from '../market/ListingDetailModal'
import { fromListing, SealedCard } from '../market/SealedCard'
import { RatingSummary, StoreReviews, type ReputationState } from '../market/StoreReviews'
import { sellerTypeLabel } from '../profile/sellerForm'

/** Página pública de una tienda verificada, visible sin iniciar sesión. */
export function StorePage({ slug }: { slug: string }) {
  const [store, setStore] = useState<PublicStore | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setStore(null)
    setStatus('loading')
    setError(null)
    void getStore(slug)
      .then((next) => {
        if (!live) return
        setStore(next)
        setStatus(next ? 'ready' : 'missing')
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : 'No pude abrir la tienda.')
      })
    return () => {
      live = false
    }
  }, [slug, attempt])

  useEffect(() => {
    if (!store) return
    const previous = document.title
    document.title = `${store.name} — Kardexia`
    return () => {
      document.title = previous
    }
  }, [store])

  if (error) {
    return (
      <section className="py-16 text-center">
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)} className={`mt-5 ${SECONDARY_BUTTON}`}>
          Reintentar
        </button>
      </section>
    )
  }
  if (status === 'loading') return <p className="py-10 text-center text-sm text-muted">Abriendo tienda…</p>
  if (!store) {
    return (
      <section className="py-16 text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-paper">Esta tienda no está disponible</h1>
        <p className="mt-2 text-sm text-muted">El enlace puede estar mal escrito o la tienda ya no está activa.</p>
        <a href="/mercado" className={`mt-5 inline-flex items-center ${PRIMARY_BUTTON}`}>
          Ir a Mercado
        </a>
      </section>
    )
  }
  return <StoreView key={store.sellerId} store={store} />
}

function StoreView({ store }: { store: PublicStore }) {
  const [reputation, setReputation] = useState<ReputationState>('loading')
  const chat = whatsappHref(store.whatsapp, `Hola ${store.name}, vi tu catálogo en Kardexia.`)
  const links = [
    ['Instagram', store.instagramUrl],
    ['Facebook', store.facebookUrl],
    ['Página web', store.websiteUrl],
  ].filter(([, url]) => /^https?:\/\//i.test(url ?? '')) as [string, string][]
  const facts = [
    [store.city, store.state].filter(Boolean).join(', '),
    sellerTypeLabel(store.type),
    store.ships ? 'Envíos' : null,
    store.meetsInPerson ? 'Entrega en persona' : null,
  ].filter(Boolean)

  return (
    <div className="space-y-6 py-4">
      <header className="overflow-hidden rounded-2xl border border-line bg-surface">
        {store.bannerUrl ? (
          <div className="relative h-32 bg-subtle sm:h-52 lg:h-64">
            <img src={store.bannerUrl} alt="" className="h-full w-full object-cover" />
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-surface to-transparent" />
          </div>
        ) : (
          <div aria-hidden="true" className="h-14 border-b border-line bg-subtle sm:h-20" />
        )}
        <div className="p-4 sm:p-5">
          <div className="flex items-start gap-4">
            <span className="relative -mt-10 grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full border-4 border-surface bg-subtle font-display text-2xl text-accent-text sm:-mt-14 sm:h-28 sm:w-28">
              {store.photoUrl ? (
                <img src={store.photoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                store.name.replace(/^@/, '').slice(0, 1).toUpperCase()
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-2xl leading-tight font-bold tracking-tight break-words text-paper sm:text-3xl">
                {store.name}{' '}
                <span className="align-middle font-sans text-xs font-normal tracking-normal whitespace-nowrap text-accent-text">
                  ✓ Verificada
                </span>
              </h1>
              <p className="mt-1 text-sm text-muted">{facts.join(' · ')}</p>
              <a href="#resenas" className="mt-1 inline-block hover:underline">
                <RatingSummary state={reputation} />
              </a>
            </div>
          </div>
          {store.about ? <p className="mt-4 max-w-3xl text-sm break-words whitespace-pre-line text-paper">{store.about}</p> : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {chat ? (
              <a href={chat} target="_blank" rel="noopener noreferrer nofollow" className={`inline-flex items-center ${PRIMARY_BUTTON}`}>
                WhatsApp
              </a>
            ) : null}
            {links.map(([label, url]) => (
              <a
                key={label}
                href={url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className={`inline-flex items-center ${SECONDARY_BUTTON}`}
              >
                {label} ↗
              </a>
            ))}
            <CopyLinkButton url={storeUrl(store.slug)} label="Compartir tienda" className={SECONDARY_BUTTON} />
          </div>
        </div>
      </header>

      <Catalog slug={store.slug} />

      <section id="resenas" aria-labelledby="store-reviews-title" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="store-reviews-title" className="font-display text-lg font-semibold tracking-tight text-paper">
            Reseñas
          </h2>
          <RatingSummary state={reputation} />
        </div>
        <StoreReviews sellerId={store.sellerId} first={5} onReputation={setReputation} />
      </section>
      <p className="text-center text-xs text-muted">{MARKET_AVAILABILITY}</p>
    </div>
  )
}

type Tab = 'all' | ListingCategory

const TABS: [Tab, string][] = [
  ['all', 'Todo'],
  ['card', 'Cartas'],
  ['sealed', 'Producto sellado'],
]

function Catalog({ slug }: { slug: string }) {
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [placeFilter, setPlaceFilter] = useState(NO_PLACE_FILTER)
  const [selected, setSelected] = useState<MarketListing | null>(null)
  const close = useCallback(() => setSelected(null), [])

  useEffect(() => {
    let live = true
    void listStoreListings(slug)
      .then((next) => {
        if (live) setRows(next)
      })
      .catch(() => {
        if (live) setError('No pude cargar el catálogo. Intenta otra vez.')
      })
    return () => {
      live = false
    }
  }, [slug])

  const total = (id: Tab) => (rows ?? []).filter((row) => id === 'all' || row.category === id).length

  const place = useMemo(() => activePlaceFilter(rows ?? [], placeFilter), [rows, placeFilter])

  const visible = useMemo(() => {
    return (rows ?? []).filter((row) => {
      if (tab !== 'all' && row.category !== tab) return false
      return matchesPlaceFilter(row, place) && listingMatches(row, query)
    })
  }, [rows, tab, place, query])

  return (
    <section aria-label="Catálogo">
      <div className="flex flex-wrap items-center gap-2">
        <div className="no-scrollbar max-w-full overflow-x-auto">
          <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Categoría">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`min-h-10 rounded-full px-3 py-1.5 text-sm whitespace-nowrap tabular-nums sm:px-4 ${
                  tab === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
                }`}
              >
                {rows ? `${label} (${total(id)})` : label}
              </button>
            ))}
          </div>
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar en esta tienda"
          aria-label="Buscar en esta tienda"
          className="h-10 min-w-48 flex-1 rounded-full border border-line bg-surface px-4 text-sm text-paper placeholder:text-muted"
        />
        <PlaceFilters places={rows ?? []} value={place} onChange={setPlaceFilter} hideSingleState />
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-alert">
          {error}
        </p>
      ) : null}
      {rows == null && !error ? <p className="py-4 text-sm text-muted">Cargando catálogo…</p> : null}
      {rows && visible.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
          {rows.length === 0 ? 'Esta tienda no tiene publicaciones activas por ahora.' : 'No hay publicaciones con esos filtros.'}
        </div>
      ) : null}
      <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visible.map((row) => (
          <li key={row.id} className="min-w-0">
            {row.category === 'sealed' ? (
              <SealedCard product={fromListing(row)} onOpen={setSelected} />
            ) : (
              <ListingCard listing={row} onOpen={() => setSelected(row)} />
            )}
          </li>
        ))}
      </ul>
      {selected ? <ListingDetailModal listing={selected} onClose={close} /> : null}
    </section>
  )
}
