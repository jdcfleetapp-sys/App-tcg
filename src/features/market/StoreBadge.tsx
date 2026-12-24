import { storePath } from '../../lib/storePath'
import type { MarketListing } from '../../services/market'

/** Nombre de la tienda verificada. Lleva a su página, por encima del área que abre la ficha. */
export function StoreBadge({ listing }: { listing: MarketListing }) {
  const style = `inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-line py-0.5 pr-2 text-[11px] font-semibold text-paper ${listing.storePhotoUrl ? 'pl-0.5' : 'pl-2'}`
  const content = (
    <>
      {listing.storePhotoUrl ? (
        <img src={listing.storePhotoUrl} alt="" loading="lazy" className="h-4 w-4 shrink-0 rounded-full bg-subtle object-cover" />
      ) : null}
      <span aria-hidden="true" className="text-accent-text">
        ✓
      </span>
      <span className="truncate">{listing.storeName}</span>
    </>
  )
  if (!listing.storeSlug) {
    return (
      <span title={`Vendedor verificado: ${listing.storeName}`} className={style}>
        {content}
      </span>
    )
  }
  return (
    <a
      href={storePath(listing.storeSlug)}
      title={`Ver la tienda de ${listing.storeName}`}
      className={`relative z-10 transition-colors hover:border-accent-text hover:text-accent-text ${style}`}
    >
      {content}
    </a>
  )
}
