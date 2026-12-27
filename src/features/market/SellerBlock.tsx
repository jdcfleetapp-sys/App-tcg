import { useState } from 'react'
import { storePath } from '../../lib/storePath'
import type { MarketListing } from '../../services/market'
import { DeliveryChips } from './DeliveryChips'
import { placeLabel } from './listingFilters'
import { RatingSummary, StoreReviews, type ReputationState } from './StoreReviews'

/** Tienda, entregas y reseñas dentro de la ficha de una publicación. */
export function SellerBlock({ listing, onLeave }: { listing: MarketListing; onLeave: () => void }) {
  const [reputation, setReputation] = useState<ReputationState>('loading')
  const place = placeLabel(listing)
  const trades = typeof reputation === 'object' ? reputation.trades : 0
  const facts = [place, trades > 0 ? `${trades} ${trades === 1 ? 'intercambio' : 'intercambios'}` : null].filter(Boolean)

  return (
    <section aria-label="Tienda" className="mt-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 gap-3">
          {listing.storePhotoUrl ? (
            <img
              src={listing.storePhotoUrl}
              alt=""
              className="h-10 w-10 shrink-0 rounded-full border border-line bg-subtle object-cover"
            />
          ) : null}
          <div className="min-w-0">
            <p className="text-sm font-semibold break-words text-paper">
              {listing.storeSlug ? (
                <a href={storePath(listing.storeSlug)} className="hover:text-accent-text hover:underline">
                  {listing.storeName}
                </a>
              ) : (
                listing.storeName
              )}{' '}
              <span className="text-xs font-normal whitespace-nowrap text-accent-text">✓ Verificada</span>
            </p>
            {facts.length > 0 ? <p className="mt-0.5 text-xs text-muted">{facts.join(' · ')}</p> : null}
            <DeliveryChips listing={listing} className="mt-2" />
            {listing.storeSlug ? (
              <a href={storePath(listing.storeSlug)} className="mt-1 inline-block text-xs text-accent-text hover:underline">
                Ver todo su catálogo
              </a>
            ) : null}
          </div>
        </div>
        {typeof reputation === 'object' && reputation.total > 0 ? <RatingSummary state={reputation} /> : null}
      </div>
      <div hidden={!(typeof reputation === 'object' && reputation.total > 0)}>
        <StoreReviews sellerId={listing.userId} onReputation={setReputation} onLeave={onLeave} />
      </div>
    </section>
  )
}
