import { formatPercent, formatPortfolioAmount, FX_FALLBACK } from '../../lib/currency'
import { plural } from '../../lib/plural'
import { sealedSetName, sealedTitle } from '../../lib/sealedTitle'
import { trackListingEvent } from '../../services/listingStats'
import type { MarketListing } from '../../services/market'
import type { SealedProduct } from '../../services/sealed'
import { DeliveryChips } from './DeliveryChips'
import { listingAction } from './listingContact'
import { placeLabel } from './listingFilters'
import { SealedTypeArt } from './SealedTypeArt'
import { ActionLink } from './ActionLink'
import { StoreBadge } from './StoreBadge'

/** Oferta del radar o, con `listing`, producto de una tienda verificada. */
export type SealedOffer = SealedProduct & { listing?: MarketListing }

/** Cuándo una oferta merece el badge HOT. Precios en MXN por sobre. */
const HOT_RULE = {
  maxPerPack: 110,
  restockMaxPerPack: 125,
  restockHours: 48,
} as const

export function moneyMxn(value: number): string {
  return formatPortfolioAmount(value, 'MXN', FX_FALLBACK)
}

/** Fecha de salida legible si todavía no llega; null si ya se vende. */
export function presaleDate(releaseDate: string | null): string | null {
  if (!releaseDate) return null
  const date = new Date(`${releaseDate}T00:00:00`)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return null
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function pricePerPack(product: SealedProduct): number | null {
  if (product.packsCount == null || product.packsCount <= 0) return null
  if (product.bestPriceMxn == null || product.bestPriceMxn <= 0) return null
  return product.bestPriceMxn / product.packsCount
}

function isHotDeal(product: SealedOffer): boolean {
  // Los sobres los declara el propio vendedor, así que no alcanza para destacarlo.
  if (product.listing) return false
  const perPack = pricePerPack(product)
  if (perPack == null || !product.inStock) return false
  if (perPack <= HOT_RULE.maxPerPack) return true
  if (product.priority !== 'hot' || product.fulfillmentType !== 'amazon_mx' || !product.restockedAt) return false
  const age = Date.now() - Date.parse(product.restockedAt)
  return age < HOT_RULE.restockHours * 60 * 60 * 1000 && perPack <= HOT_RULE.restockMaxPerPack
}

/** Producto de un vendedor verificado con la misma forma que una oferta del radar. */
export function fromListing(listing: MarketListing): SealedOffer {
  return {
    id: listing.id,
    setName: '',
    productName: listing.title,
    productType: listing.sealedType ?? 'Otro',
    language: listing.language,
    packsCount: listing.packCount,
    msrpMxn: null,
    bestPriceMxn: listing.priceMxn,
    storeName: null,
    affiliateUrl: null,
    imageUrl: listing.photos[0]?.thumbUrl ?? null,
    countryCode: '',
    priority: 'normal',
    inStock: true,
    updatedAt: listing.createdAt,
    sellerBadge: null,
    fulfillmentType: null,
    releaseDate: null,
    restockedAt: null,
    listing,
  }
}

/** Las de tiendas verificadas abren su ficha; las de Amazon solo llevan al enlace. */
export function SealedCard({
  product,
  onOpen,
  hideStore = false,
}: {
  product: SealedOffer
  onOpen: (listing: MarketListing) => void
  hideStore?: boolean
}) {
  const { listing } = product
  const contact = listing ? listingAction(listing) : null
  const action = listing
    ? contact
    : product.affiliateUrl && product.inStock
      ? { label: /amazon\./i.test(product.affiliateUrl) ? 'Ver en Amazon ↗' : 'Ir al enlace ↗', href: product.affiliateUrl }
      : null
  const packs = product.packsCount != null && product.packsCount > 0 ? product.packsCount : null
  const perPack = pricePerPack(product)
  const presale = presaleDate(product.releaseDate)
  const setName = sealedSetName(product.setName)
  const title = sealedTitle(product.productName, setName)
  const vsMsrp =
    product.bestPriceMxn != null && product.msrpMxn != null && product.msrpMxn > 0
      ? Math.round(((product.bestPriceMxn - product.msrpMxn) / product.msrpMxn) * 100)
      : null

  return (
    <article className="relative flex h-full flex-col rounded-xl border border-line bg-surface px-3 py-2.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-text hover:shadow-sm motion-reduce:transform-none">
      <div className="flex flex-1 flex-col">
        <div className="flex gap-3">
          {listing && !product.imageUrl ? (
            <SealedTypeArt type={product.productType} className="h-24 w-[4.5rem] shrink-0 rounded-lg" />
          ) : product.imageUrl ? (
            <img src={product.imageUrl} alt={title} className="h-24 w-[4.5rem] shrink-0 rounded-lg object-contain bg-subtle" />
          ) : (
            <span className="grid h-24 w-[4.5rem] shrink-0 place-items-center rounded-lg border border-line text-[11px] text-muted">
              Sin foto
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-line px-2 py-0.5 font-sans text-[10px] text-muted">
                {product.language}
              </span>
              {isHotDeal(product) ? (
                <span className="rounded-full bg-lime px-2 py-0.5 font-sans text-[10px] font-semibold text-accent-fg">Hot</span>
              ) : null}
              {listing && !hideStore ? <StoreBadge listing={listing} /> : null}
              {product.sellerBadge ? (
                <span className="rounded-full border border-line px-2 py-0.5 font-sans text-[10px] text-muted">
                  {product.sellerBadge}
                </span>
              ) : null}
              {!product.inStock ? (
                <span className="rounded-full border border-line px-2 py-0.5 font-sans text-[10px] text-alert">Agotado</span>
              ) : null}
            </div>
            <h3
              title={title}
              className="mt-1 line-clamp-2 font-display text-base leading-tight tracking-tight text-paper"
            >
              {listing ? (
                // El área del botón cubre la tarjeta; el enlace del pie queda por encima.
                <button type="button" onClick={() => onOpen(listing)} className="text-left after:absolute after:inset-0 after:rounded-xl">
                  {title}
                </button>
              ) : (
                title
              )}
            </h3>
            {setName && !title.includes(setName) ? <p className="mt-0.5 truncate text-xs text-muted">{setName}</p> : null}
            {presale ? <p className="mt-0.5 text-xs text-muted">Preventa · {presale}</p> : null}
            {packs != null ? (
              <p className="mt-0.5 text-xs text-muted tabular-nums">
                {plural(packs, 'sobre')}
              </p>
            ) : null}
            <p className="mt-1.5 font-display text-xl leading-none text-paper tabular-nums">
              {product.bestPriceMxn == null ? 'Sin precio' : moneyMxn(product.bestPriceMxn)}
            </p>
            {product.msrpMxn != null ? (
              <p className="mt-1 text-xs text-muted tabular-nums">MSRP {moneyMxn(product.msrpMxn)}</p>
            ) : null}
            {vsMsrp != null ? (
              <p className={`mt-0.5 font-sans text-[11px] tabular-nums ${vsMsrp <= 0 ? 'text-up' : 'text-down'}`}>
                {formatPercent(vsMsrp)}
              </p>
            ) : null}
            {perPack != null ? (
              <p className="mt-0.5 text-sm text-paper tabular-nums">{moneyMxn(perPack)} / sobre</p>
            ) : null}
            {listing ? (
              <p className="mt-0.5 truncate text-xs text-muted">
                {[listing.stock > 1 ? `${listing.stock} disponibles` : null, placeLabel(listing)].filter(Boolean).join(' · ')}
              </p>
            ) : null}
            {product.storeName && product.storeName !== product.sellerBadge ? (
              <p className="mt-0.5 truncate text-xs text-muted">{product.storeName}</p>
            ) : null}
          </div>
        </div>
        {listing ? <DeliveryChips listing={listing} className="mt-3" /> : null}
        {action ? (
          <ActionLink
            action={action}
            onFollow={listing && contact ? () => trackListingEvent(listing.id, contact.event) : undefined}
          />
        ) : null}
      </div>
    </article>
  )
}
