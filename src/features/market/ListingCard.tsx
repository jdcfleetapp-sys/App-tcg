import { useFormatMoney } from '../../context/PreferencesContext'
import { trackListingEvent } from '../../services/listingStats'
import type { MarketListing } from '../../services/market'
import { variantLabel } from '../../services/cardVariants'
import { ActionLink } from './ActionLink'
import { DeliveryChips } from './DeliveryChips'
import { listingAction, listingGrade } from './listingContact'
import { placeLabel } from './listingFilters'
import { StoreBadge } from './StoreBadge'

/** Tarjeta de una carta en venta. El título abre la ficha y su área cubre la tarjeta. */
export function ListingCard({
  listing,
  onOpen,
  hideStore = false,
}: {
  listing: MarketListing
  onOpen: () => void
  hideStore?: boolean
}) {
  const money = useFormatMoney()
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl
  const action = listingAction(listing)
  const place = placeLabel(listing)
  return (
    <article className="relative flex h-full flex-col rounded-xl border border-line bg-surface p-3 transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-text hover:shadow-sm motion-reduce:transform-none">
      <div className="flex gap-3">
        {thumb ? (
          <img src={thumb} alt={listing.title} loading="lazy" className="h-24 w-[4.3rem] shrink-0 rounded-lg bg-subtle object-cover" />
        ) : (
          <span className="grid h-24 w-[4.3rem] shrink-0 place-items-center rounded-lg border border-line text-[11px] text-muted">Sin foto</span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-display text-base leading-tight font-semibold tracking-tight text-paper">
            <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-xl">
              {listing.title}
            </button>
          </h3>
          <p className="mt-0.5 truncate text-xs text-muted">
            {[
              listing.variant === 'normal' ? null : variantLabel(listing.variant),
              listing.setName,
              listing.language,
              listingGrade(listing),
            ].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-1.5 font-display text-xl leading-none font-semibold text-paper tabular-nums">
            {listing.priceMxn == null ? 'Sin precio' : money(listing.priceMxn)}
          </p>
          {hideStore && !place ? null : (
            <div className="mt-2 flex min-w-0 items-center gap-2">
              {hideStore ? null : <StoreBadge listing={listing} />}
              {place ? <span className="min-w-0 truncate text-xs text-muted">{place}</span> : null}
            </div>
          )}
        </div>
      </div>
      <DeliveryChips listing={listing} className="mt-3" />
      {action ? <ActionLink action={action} onFollow={() => trackListingEvent(listing.id, action.event)} /> : null}
    </article>
  )
}
