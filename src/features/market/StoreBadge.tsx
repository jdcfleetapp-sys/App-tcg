import { storePath } from '../../lib/storePath'
import type { MarketListing } from '../../services/market'

/** Nombre de la tienda verificada. Lleva a su página, por encima del área que abre la ficha. */
export function StoreBadge({ listing }: { listing: MarketListing }) {
  const style = 'max-w-full truncate rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-paper'
  const content = (
    <>
      <span aria-hidden="true" className="text-accent-text">
        ✓{' '}
      </span>
      {listing.storeName}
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
