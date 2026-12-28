import { useEffect, useState } from 'react'
import { plural } from '../../lib/plural'
import { PhotoLightbox } from '../../components/PhotoLightbox'
import { useFormatMoney } from '../../context/PreferencesContext'
import { calculateCardPrices } from '../../engine/priceEngine'
import { loadPriceCache } from '../../services/binders'
import { resolveVariant, variantLabel } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import { trackListingEvent } from '../../services/listingStats'
import type { MarketListing } from '../../services/market'
import { getCardVariantPrices } from '../../services/tcgdex'
import { listingAction, listingGrade } from './listingContact'
import { SealedTypeArt } from './SealedTypeArt'
import { SellerBlock } from './SellerBlock'

/** Ficha pública de una publicación: carta o producto sellado. */
export function ListingDetailModal({ listing, onClose }: { listing: MarketListing; onClose: () => void }) {
  const money = useFormatMoney()
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const [official, setOfficial] = useState<number | null>(null)
  const photos = listing.photos.map((photo) => photo.fullUrl)
  const hero = photos[index] ?? listing.officialImageUrl
  const sealed = listing.category === 'sealed'
  const facts = [
    ...(sealed
      ? [listing.packCount ? plural(listing.packCount, 'sobre') : null]
      : [listing.variant === 'normal' ? null : variantLabel(listing.variant)]),
    `${listing.stock} ${listing.stock === 1 ? 'disponible' : 'disponibles'}`,
  ].filter(Boolean)
  const action = listingAction(listing)

  useEffect(() => trackListingEvent(listing.id, 'view'), [listing.id])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !zoom) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom, onClose])

  useEffect(() => {
    let live = true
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
        const variant = resolveVariant(listing.variant, variants)
        const loose = variants.length === 0 && listing.variant === 'normal' ? row : undefined
        const quote = calculateCardPrices({
          tcgUsd: variant?.tcgUsd ?? loose?.tcg_usd ?? null,
          cmEur: variant?.cmEur ?? loose?.cm_eur ?? null,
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
        className="relative z-10 flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl border border-line bg-surface sm:mx-4 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <h2 id="listing-detail-title" className="font-display text-xl font-bold tracking-tight text-paper">
              {listing.title}
            </h2>
            {sealed ? null : (
              <p className="mt-0.5 text-sm text-muted">{[listing.localId, listing.setName].filter(Boolean).join(' · ')}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="tap relative grid h-9 w-9 shrink-0 place-items-center rounded-full text-lg text-muted hover:bg-subtle hover:text-paper"
          >
            ×
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {hero ? (
            <button
              type="button"
              aria-label="Ampliar foto"
              disabled={photos.length === 0}
              onClick={() => setZoom(true)}
              className="block w-full rounded-xl bg-subtle"
            >
              <img src={hero} alt={listing.title} className="mx-auto h-72 max-w-full object-contain" />
            </button>
          ) : sealed ? (
            <SealedTypeArt type={listing.sealedType} className="h-48 w-full rounded-xl" />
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

          <ul className="mt-4 flex flex-wrap gap-1.5">
            {[listing.language, sealed ? listing.sealedType : listingGrade(listing)].filter(Boolean).map((badge) => (
              <li key={badge} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">
                {badge}
              </li>
            ))}
          </ul>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3 text-paper tabular-nums">
            <span className="font-display text-3xl leading-none font-bold tracking-tight">
              {listing.priceMxn == null ? 'Sin precio' : money(listing.priceMxn)}
            </span>
            {listing.packCount && listing.priceMxn != null ? (
              <span className="text-sm text-muted">{money(listing.priceMxn / listing.packCount)} / sobre</span>
            ) : null}
          </p>
          <p className="mt-2 text-sm text-muted tabular-nums">{facts.join(' · ')}</p>
          {official != null ? (
            <p className="mt-1 text-xs text-muted tabular-nums">Referencia Kardexia · Intercambio {money(official)}</p>
          ) : null}

          {listing.description ? (
            <div className="mt-4 border-t border-line pt-4">
              <h3 className="text-xs text-muted">Descripción</h3>
              <p className="mt-1 text-sm break-words whitespace-pre-line text-paper">{listing.description}</p>
            </div>
          ) : null}

          <SellerBlock listing={listing} onLeave={onClose} />
        </div>

        {action ? (
          <div className="border-t border-line px-4 py-3">
            <a
              href={action.href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={() => trackListingEvent(listing.id, action.event)}
              className="flex min-h-11 w-full items-center justify-center rounded-full bg-lime px-4 text-sm font-semibold text-accent-fg"
            >
              {action.label}
            </a>
          </div>
        ) : null}
      </div>
      {zoom ? <PhotoLightbox urls={photos} index={index} onIndex={setIndex} onClose={() => setZoom(false)} /> : null}
    </div>
  )
}
