import { useEffect, useState } from 'react'
import { useFormatMoney } from '../../context/PreferencesContext'
import { calculateCardPrices } from '../../engine/priceEngine'
import { CONDITION_TONE } from '../../lib/conditions'
import { loadPriceCache } from '../../services/binders'
import { variantLabel } from '../../services/cardVariants'
import { getFxRates } from '../../services/fx'
import {
  getSellerSnippet,
  markListingAsSold,
  pauseListing,
  renewListing,
  type MarketListing,
  type SellerSnippet,
} from '../../services/market'
import { getCardVariantPrices } from '../../services/tcgdex'

const TYPE_LABEL = { sale: 'Venta', trade: 'Cambio', both: 'Venta o cambio' } as const

export function ListingDetailModal({
  listing,
  mine,
  onClose,
  onChanged,
}: {
  listing: MarketListing
  mine: boolean
  onClose: () => void
  onChanged: () => void
}) {
  const money = useFormatMoney()
  const [index, setIndex] = useState(0)
  const [seller, setSeller] = useState<SellerSnippet | null>(null)
  const [official, setOfficial] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmSold, setConfirmSold] = useState(false)
  const photos = listing.photos.filter((photo) => photo.fullUrl || photo.thumbUrl)
  const active = photos[index] ?? photos[0]
  const hero = active?.fullUrl || listing.officialImageUrl || ''
  const place = [listing.city, listing.state].filter(Boolean).join(', ')
  const whatsapp = whatsappHref(listing.contactWhatsapp, listing.cardName)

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
      try {
        const [cache, variants, fx] = await Promise.all([
          loadPriceCache([listing.cardId]),
          getCardVariantPrices(listing.cardId).catch(() => []),
          getFxRates(),
        ])
        const row = cache.get(listing.cardId)
        const variant =
          variants.find((item) => item.id === listing.variant) ??
          variants.find((item) => item.id === 'normal') ??
          variants[0]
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

  async function run(task: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await task()
      onChanged()
      onClose()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la publicación.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="presentation">
      <button type="button" aria-label="Cerrar detalle" className="absolute inset-0 bg-black/70" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-detail-title"
        className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto border border-line bg-ink px-4 py-4 sm:mx-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="listing-detail-title" className="font-display text-2xl tracking-wide uppercase">
            {listing.cardName}
          </h2>
          <button type="button" onClick={onClose} className="font-display text-sm text-muted uppercase">
            Cerrar
          </button>
        </div>
        {hero ? (
          <img src={hero} alt={listing.cardName} className="mx-auto mt-3 aspect-[2.5/3.5] w-full max-w-[280px] object-contain" />
        ) : null}
        {photos.length > 1 ? (
          <div className="mt-2 flex justify-center gap-2">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo.fullPath || photo.thumbUrl || photoIndex}
                type="button"
                aria-label={`Foto ${photoIndex + 1}`}
                onClick={() => setIndex(photoIndex)}
                className={`border ${photoIndex === index ? 'border-lime' : 'border-line'}`}
              >
                <img src={photo.thumbUrl || photo.fullUrl} alt="" className="h-14 w-10 object-cover" />
              </button>
            ))}
          </div>
        ) : null}
        {photos.length === 0 ? (
          <p className="mt-2 text-center font-mono text-[11px] text-muted">
            Foto oficial de respaldo. Las fotos físicas ya no están en el anuncio.
          </p>
        ) : (
          <p className="mt-2 text-center font-mono text-[11px] text-muted">La carta que ves es la que llega.</p>
        )}

        <p className="mt-4 font-display text-4xl leading-none tracking-wide">
          {listing.priceMxn == null ? 'Solo cambio' : money(listing.priceMxn)}
        </p>
        <p className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[12px]">
          <span style={{ color: CONDITION_TONE[listing.condition] }}>{listing.condition}</span>
          <span className="text-muted">
            {listing.language} · {variantLabel(listing.variant)} · {TYPE_LABEL[listing.listingType]}
          </span>
        </p>
        {place ? <p className="mt-1 text-sm text-muted">{place}</p> : null}
        {listing.notes ? <p className="mt-2 text-sm">{listing.notes}</p> : null}
        {official != null ? (
          <p className="mt-3 font-mono text-[11px] text-muted">Referencia Kardexia · Intercambio {money(official)}</p>
        ) : null}

        <div className="mt-4 border-t border-line pt-3">
          <p className="font-display text-xl tracking-wide uppercase">{seller?.username || 'Coleccionista'}</p>
          <p className="font-mono text-[11px] text-muted">
            {seller ? `${seller.tradeCount} intercambios cerrados` : 'Cargando reputación…'}
          </p>
        </div>

        {whatsapp ? (
          <a
            href={whatsapp}
            target="_blank"
            rel="noreferrer"
            className="mt-3 block w-full rounded-lg bg-lime! py-2.5 text-center font-display font-bold tracking-wide text-accent-fg uppercase"
          >
            Contactar por WhatsApp
          </a>
        ) : (
          <p className="mt-3 text-sm text-muted">Este anuncio no trae WhatsApp.</p>
        )}

        {mine ? (
          <div className="mt-3 grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => pauseListing(listing.id))}
              className="border border-line py-2 font-display text-sm uppercase"
            >
              Pausar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => renewListing(listing.id))}
              className="border border-line py-2 font-display text-sm uppercase"
            >
              Renovar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmSold(true)}
              className="border border-line py-2 font-display text-sm uppercase"
            >
              Vendida
            </button>
          </div>
        ) : null}
        {confirmSold ? (
          <div className="mt-3 border border-line p-3">
            <p className="text-sm">Se borran las fotos físicas y se conserva el registro con la imagen oficial.</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => markListingAsSold(listing.id))}
                className="rounded-lg bg-lime! px-3 py-2 font-display text-sm font-bold text-accent-fg uppercase"
              >
                Confirmar
              </button>
              <button type="button" onClick={() => setConfirmSold(false)} className="border border-line px-3 py-2 font-display text-sm uppercase">
                Cancelar
              </button>
            </div>
          </div>
        ) : null}
        {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
      </div>
    </div>
  )
}

function whatsappHref(phone: string | null, cardName: string): string | null {
  if (!phone) return null
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 10) return null
  const text = encodeURIComponent(`Hola, vi tu ${cardName} en Kardexia.`)
  return `https://wa.me/${digits}?text=${text}`
}
