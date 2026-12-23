import { useState } from 'react'
import { storePath } from '../../lib/storePath'
import type { MarketListing } from '../../services/market'
import { RatingSummary, StoreReviews, type ReputationState } from './StoreReviews'

/** Tienda, entregas y reseñas dentro de la ficha de una publicación. */
export function SellerBlock({ listing, onLeave }: { listing: MarketListing; onLeave: () => void }) {
  const [reputation, setReputation] = useState<ReputationState>('loading')
  const place = [listing.city, listing.state].filter(Boolean).join(', ')
  const trades = typeof reputation === 'object' ? reputation.trades : 0
  const facts = [
    listing.ships ? 'Hace envíos' : null,
    listing.meetsInPerson ? 'Entrega en persona' : null,
    trades > 0 ? `${trades} ${trades === 1 ? 'intercambio' : 'intercambios'}` : null,
  ].filter(Boolean)

  return (
    <section aria-label="Tienda" className="mt-4 border-t border-line pt-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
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
          {place ? <p className="mt-0.5 text-xs text-muted">{place}</p> : null}
          {facts.length > 0 ? <p className="mt-0.5 text-xs text-muted">{facts.join(' · ')}</p> : null}
          {listing.storeSlug ? (
            <a href={storePath(listing.storeSlug)} className="mt-1 inline-block text-xs text-accent-text hover:underline">
              Ver todo su catálogo
            </a>
          ) : null}
        </div>
        <RatingSummary state={reputation} />
      </div>
      <StoreReviews sellerId={listing.userId} onReputation={setReputation} onLeave={onLeave} />
    </section>
  )
}
