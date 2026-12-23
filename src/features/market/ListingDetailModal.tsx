import { useEffect, useState } from 'react'
import { PhotoLightbox } from '../../components/PhotoLightbox'
import { useFormatMoney } from '../../context/PreferencesContext'
import { calculateCardPrices } from '../../engine/priceEngine'
import { loadPriceCache } from '../../services/binders'
import { variantLabel } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import { getSellerSnippet, type MarketListing, type SellerSnippet } from '../../services/market'
import { getCardVariantPrices } from '../../services/tcgdex'
import { listingAction, listingGrade } from './listingContact'

/** Ficha pública de una carta en venta. */
export function ListingDetailModal({ listing, onClose }: { listing: MarketListing; onClose: () => void }) {
  const money = useFormatMoney()
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const [seller, setSeller] = useState<SellerSnippet | null>(null)
  const [official, setOfficial] = useState<number | null>(null)
  const photos = listing.photos.map((photo) => photo.fullUrl)
  const hero = photos[index] ?? listing.officialImageUrl
  const place = [listing.city, listing.state].filter(Boolean).join(', ')
  const action = listingAction(listing)

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !zoom) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom, onClose])

  useEffect(() => {
    let live = true
    void getSellerSnippet(listing.userId)
      .then((next) => {
        if (live) setSeller(next)
      })
      .catch(() => {
        if (live) setSeller(null)
      })
    void (async () => {
      // El precio oficial es de cartas sin gradear: compararlo con una gradeada confundiría.
      if (!listing.cardId || !listing.condition) return
      try {
        const [cache, variants, fx] = await Promise.all([
          loadPriceCache([listing.cardId]),
          getCardVariantPrices(listing.cardId).catch(() => []),
          getFxRates(),
        ])
        const row = cache.get(listing.cardId)
        const variant =
          variants.find((item) => item.id === listing.variant) ?? variants.find((item) => item.id === 'normal') ?? variants[0]
        const quote = calculateCardPrices({
          tcgUsd: variant?.tcgUsd ?? row?.tcg_usd ?? null,
          cmEur: variant?.cmEur ?? row?.cm_eur ?? null,
          usdToMxn: fx.usdToMxn,
          eurToMxn: fx.eurToMxn,
          rarity: row?.rarity ?? '',
          condition: listing.condition,
          language: listing.language,
        })
        if (live) setOfficial(quote.intercambio)
      } catch {
        if (live) setOfficial(null)
      }
    })()
    return () => {
      live = false
    }
  }, [listing])

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar detalle" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-detail-title"
        className="relative z-10 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 sm:mx-4 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="listing-detail-title" className="font-display text-xl font-bold tracking-tight text-paper">
              {listing.title}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{[listing.localId, listing.setName].filter(Boolean).join(' · ')}</p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg text-muted hover:bg-subtle hover:text-paper"
          >
            ×
          </button>
        </div>

        {hero ? (
          <button
            type="button"
            aria-label="Ampliar foto"
            disabled={photos.length === 0}
            onClick={() => setZoom(true)}
            className="mt-3 block w-full rounded-xl bg-subtle"
          >
            <img src={hero} alt={listing.title} className="mx-auto h-72 max-w-full object-contain" />
          </button>
        ) : null}
        {photos.length > 1 ? (
          <div className="mt-2 flex justify-center gap-2">
            {listing.photos.map((photo, photoIndex) => (
              <button
                key={photo.fullPath}
                type="button"
                aria-label={`Foto ${photoIndex + 1}`}
                aria-pressed={photoIndex === index}
                onClick={() => setIndex(photoIndex)}
                className={`overflow-hidden rounded-lg border ${photoIndex === index ? 'border-accent-text' : 'border-line'}`}
              >
                <img src={photo.thumbUrl} alt="" className="h-14 w-11 object-cover" />
              </button>
            ))}
          </div>
        ) : null}

        <p className="mt-4 font-display text-3xl leading-none font-bold tracking-tight text-paper tabular-nums">
          {listing.priceMxn == null ? 'Sin precio' : money(listing.priceMxn)}
        </p>
        <p className="mt-2 text-sm text-muted">
          {[
            listing.language,
            listingGrade(listing),
            listing.variant === 'normal' ? null : variantLabel(listing.variant),
            listing.stock > 1 ? `${listing.stock} disponibles` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {official != null ? (
          <p className="mt-1 text-xs text-muted tabular-nums">Referencia Kardexia · Intercambio {money(official)}</p>
        ) : null}

        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm font-semibold text-paper">{listing.storeName}</p>
          <p className="mt-0.5 text-xs text-muted">
            {['Vendedor verificado', place, seller ? `${seller.tradeCount} intercambios` : null].filter(Boolean).join(' · ')}
          </p>
        </div>

        {action ? (
          <a
            href={action.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="mt-4 flex min-h-11 w-full items-center justify-center rounded-full bg-lime px-4 text-sm font-semibold text-accent-fg"
          >
            {action.label}
          </a>
        ) : null}
      </div>
      {zoom ? <PhotoLightbox urls={photos} index={index} onIndex={setIndex} onClose={() => setZoom(false)} /> : null}
    </div>
  )
}
