import { storePath } from '../../lib/storePath'
import { plural } from '../../lib/plural'
import type { StoreSummary } from '../../services/stores'
import { DeliveryChips } from './DeliveryChips'

/** Tarjeta de una tienda. El botón abre su página y su área cubre la tarjeta. */
export function StoreCard({ store }: { store: StoreSummary }) {
  const place = [store.city, store.state].filter(Boolean).join(', ')
  return (
    <article className="relative flex h-full flex-col rounded-xl border border-line bg-surface p-3 transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-text hover:shadow-sm motion-reduce:transform-none">
      <div className="flex items-center gap-3">
        <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-subtle font-display text-2xl text-accent-text">
          {store.photoUrl ? (
            <img src={store.photoUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            store.name.replace(/^@/, '').slice(0, 1).toUpperCase()
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-display text-base leading-tight font-semibold tracking-tight break-words text-paper">{store.name}</h3>
          <p className="mt-1 text-xs font-semibold text-paper tabular-nums">
            {store.listings === 0
              ? 'Tienda verificada · Sin publicaciones activas'
              : `Tienda verificada · ${plural(store.listings, 'publicación activa', 'publicaciones activas')}`}
          </p>
          {place ? <p className="mt-0.5 truncate text-xs text-muted">{place}</p> : null}
        </div>
      </div>
      <DeliveryChips
        listing={{ deliveryPersonal: store.meetsInPerson, deliveryShipping: store.ships, deliveryPickup: false }}
        className="mt-3"
      />
      <div className="mt-auto pt-3">
        <a
          href={storePath(store.slug)}
          aria-label={`Ver la tienda de ${store.name}`}
          className="flex min-h-10 w-full items-center justify-center rounded-full border border-line px-3 text-sm font-medium text-paper transition-colors after:absolute after:inset-0 after:rounded-xl hover:border-accent-text hover:text-accent-text"
        >
          Ver tienda
        </a>
      </div>
    </article>
  )
}
