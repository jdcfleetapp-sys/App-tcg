import { DELIVERY_LABELS, offersDelivery, type ListingDelivery } from './listingFilters'

/** Modalidades de entrega habilitadas en una publicación. */
export function DeliveryChips({ listing, className = '' }: { listing: ListingDelivery; className?: string }) {
  return (
    <ul aria-label="Entregas" className={`flex flex-wrap gap-1.5 ${className}`}>
      {DELIVERY_LABELS.filter(([id]) => offersDelivery(listing, id)).map(([id, label]) => (
        <li key={id} className="rounded-full border border-line bg-subtle px-2 py-0.5 text-[11px] leading-4 whitespace-nowrap text-muted">
          {label}
        </li>
      ))}
    </ul>
  )
}
