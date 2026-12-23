import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { isAdminEmail } from '../../lib/admin'
import { inferSealedMeta } from '../../lib/sealedMeta'
import { sealedSetName, sealedTitle } from '../../lib/sealedTitle'
import {
  createSealedWatchQuery,
  deleteSealedWatchQuery,
  listSealedProducts,
  listSealedWatchQueries,
  scanSealedDeals,
  setSealedWatchQueryActive,
  watchSealedProduct,
  type SealedPriority,
  type SealedProduct,
  type SealedSource,
  type SealedWatchQuery,
} from '../../services/sealed'

const TYPE_FILTERS = [
  ['all', 'Todos'],
  ['ETB', 'ETB'],
  ['Booster Box', 'Booster Box'],
  ['Booster Bundle', 'Booster Bundle'],
  ['UPC', 'UPC'],
  ['tin', 'Tin / Colección'],
  ['Blister', 'Blister'],
] as const

/** Cuándo una oferta merece el badge HOT. Precios en MXN por sobre. */
const HOT_RULE = {
  maxPerPack: 110,
  restockMaxPerPack: 125,
  restockHours: 48,
} as const

const SORT_OPTIONS = [
  ['per-pack', 'Mejor precio por sobre'],
  ['price-asc', 'Menor a mayor precio'],
  ['price-desc', 'Mayor a menor precio'],
  ['recent', 'Más recientes'],
] as const
type SortId = (typeof SORT_OPTIONS)[number][0]

const LANG_FILTERS = [
  ['all', 'Todos'],
  ['ES-LATAM', 'ES-LATAM'],
  ['EN', 'EN'],
  ['JP', 'JP'],
] as const

const TYPE_OPTIONS = ['ETB', 'Booster Box', 'Booster Bundle', 'UPC', 'Tin', 'Collection', 'Blister'] as const

function moneyMxn(value: number): string {
  return `MX$ ${Math.round(value).toLocaleString('es-MX')}`
}

function matchesType(productType: string, filter: string): boolean {
  if (filter === 'all') return true
  if (filter === 'tin') {
    const folded = productType.toLowerCase()
    return folded.includes('tin') || folded.includes('collection') || folded.includes('colección')
  }
  if (filter === 'Blister') return productType.toLowerCase().includes('blister')
  return productType === filter
}

function isTrustedOffer(product: SealedProduct): boolean {
  if (
    product.fulfillmentType === 'full' ||
    product.fulfillmentType === 'official_store' ||
    product.fulfillmentType === 'amazon_mx'
  ) {
    return true
  }
  const badge = (product.sellerBadge ?? '').trim()
  return badge === 'Amazon MX' || badge === 'Full' || badge === 'Tienda Oficial'
}

/** Fecha de salida legible si todavía no llega; null si ya se vende. */
function presaleDate(releaseDate: string | null): string | null {
  if (!releaseDate) return null
  const date = new Date(`${releaseDate}T00:00:00`)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return null
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

function pricePerPack(product: SealedProduct): number | null {
  if (product.packsCount == null || product.packsCount <= 0) return null
  if (product.bestPriceMxn == null || product.bestPriceMxn <= 0) return null
  return product.bestPriceMxn / product.packsCount
}

function isHotDeal(product: SealedProduct): boolean {
  const perPack = pricePerPack(product)
  if (perPack == null || !product.inStock) return false
  if (perPack <= HOT_RULE.maxPerPack) return true
  if (product.priority !== 'hot' || product.fulfillmentType !== 'amazon_mx' || !product.restockedAt) return false
  const age = Date.now() - Date.parse(product.restockedAt)
  return age < HOT_RULE.restockHours * 60 * 60 * 1000 && perPack <= HOT_RULE.restockMaxPerPack
}

/** Compara dejando los valores vacíos al final, sin importar la dirección. */
function compareValues(left: number | null, right: number | null, direction: 1 | -1 = 1): number {
  if (left == null || right == null) return Number(left == null) - Number(right == null)
  return (left - right) * direction
}

function compareProducts(left: SealedProduct, right: SealedProduct, sort: SortId): number {
  const newest = right.updatedAt.localeCompare(left.updatedAt)
  if (sort === 'recent') return newest
  // Los agotados que ve el admin nunca van antes que algo que sí se puede comprar.
  const stock = Number(!left.inStock) - Number(!right.inStock)
  if (stock !== 0) return stock
  if (sort === 'price-asc') return compareValues(left.bestPriceMxn, right.bestPriceMxn) || newest
  if (sort === 'price-desc') return compareValues(left.bestPriceMxn, right.bestPriceMxn, -1) || newest
  const presale = Number(presaleDate(left.releaseDate) != null) - Number(presaleDate(right.releaseDate) != null)
  return presale || compareValues(pricePerPack(left), pricePerPack(right)) || newest
}

export function SealedRadarPanel({
  session,
  country,
}: {
  session: Session | null
  country: string
}) {
  const admin = isAdminEmail(session?.user.email)
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number][0]>('all')
  const [langFilter, setLangFilter] = useState<(typeof LANG_FILTERS)[number][0]>('all')
  const [rows, setRows] = useState<SealedProduct[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [watchOpen, setWatchOpen] = useState(false)
  const [queriesOpen, setQueriesOpen] = useState(false)
  const [trustedOnly, setTrustedOnly] = useState(false)
  const [showSoldOut, setShowSoldOut] = useState(false)
  const [sort, setSort] = useState<SortId>('per-pack')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    const load = (silent: boolean) => {
      if (!silent) setError(null)
      void listSealedProducts(country)
        .then((next) => {
          if (live) setRows(next)
        })
        .catch((reason: unknown) => {
          if (!live) return
          if (silent) return
          setRows([])
          setError(reason instanceof Error ? reason.message : 'No pude cargar el producto cerrado.')
        })
    }
    load(false)
    const timer = window.setInterval(() => load(true), 60000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [country, reload])

  const visible = useMemo(() => {
    return (rows ?? [])
      .filter((row) => {
        if (!admin || !showSoldOut) {
          if (!row.inStock) return false
        }
        if (!matchesType(row.productType, typeFilter)) return false
        if (langFilter !== 'all' && row.language !== langFilter) return false
        if (trustedOnly && !isTrustedOffer(row)) return false
        return true
      })
      .slice()
      .sort((left, right) => compareProducts(left, right, sort))
  }, [rows, typeFilter, langFilter, trustedOnly, admin, showSoldOut, sort])

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Ofertas de producto cerrado en México. El costo por sobre usa el precio actual.</p>
        {admin ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQueriesOpen(true)}
              className="min-h-10 rounded-full border border-line px-4 py-1.5 text-sm text-paper"
            >
              Búsquedas automáticas
            </button>
            <button
              type="button"
              onClick={() => setWatchOpen(true)}
              className="min-h-10 rounded-full bg-lime px-4 py-1.5 text-sm font-semibold text-accent-fg"
            >
              + Vigilar producto
            </button>
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {TYPE_FILTERS.map(([id, label]) => (
          <FilterChip key={id} active={typeFilter === id} onClick={() => setTypeFilter(id)}>
            {label}
          </FilterChip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {LANG_FILTERS.map(([id, label]) => (
          <FilterChip key={id} active={langFilter === id} onClick={() => setLangFilter(id)}>
            {label}
          </FilterChip>
        ))}
        <FilterChip active={trustedOnly} onClick={() => setTrustedOnly((current) => !current)}>
          Solo Full / Oficiales
        </FilterChip>
        {admin ? (
          <FilterChip active={showSoldOut} onClick={() => setShowSoldOut((current) => !current)}>
            Ver agotados
          </FilterChip>
        ) : null}
        <label className="flex items-center gap-2 text-sm text-muted sm:ml-auto">
          Ordenar
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortId)}
            className="min-h-9 rounded-full border border-line bg-surface px-3 py-1 text-sm text-paper"
          >
            {SORT_OPTIONS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
      {rows == null ? <p className="py-4 font-mono text-xs text-muted">Cargando producto cerrado…</p> : null}
      {rows && visible.length === 0 && !error ? (
        <p className="py-4 text-sm text-muted">No hay productos con esos filtros.</p>
      ) : null}

      <ul className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visible.map((product) => (
          <li key={product.id} className="min-w-0">
            <SealedCard product={product} />
          </li>
        ))}
      </ul>

      {watchOpen ? (
        <WatchProductModal
          onClose={() => setWatchOpen(false)}
          onSaved={() => {
            setWatchOpen(false)
            setRows(null)
            setReload((current) => current + 1)
          }}
        />
      ) : null}
      {queriesOpen ? (
        <WatchQueriesModal
          onClose={() => setQueriesOpen(false)}
          onScanned={() => {
            setReload((current) => current + 1)
          }}
        />
      ) : null}
    </div>
  )
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-9 rounded-full border px-3 py-1 text-sm ${
        active ? 'border-lime bg-lime font-semibold text-accent-fg' : 'border-line text-muted'
      }`}
    >
      {children}
    </button>
  )
}

function SealedCard({ product }: { product: SealedProduct }) {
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
    <article className="flex h-full flex-col rounded-xl border border-line bg-surface px-3 py-2.5 transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-text hover:shadow-sm motion-reduce:transform-none">
      <div className="flex flex-1 flex-col">
        <div className="flex gap-3">
          {product.imageUrl ? (
            <img src={product.imageUrl} alt="" className="h-24 w-[4.5rem] shrink-0 rounded-lg object-contain bg-subtle" />
          ) : (
            <span className="grid h-24 w-[4.5rem] shrink-0 place-items-center rounded-lg border border-line text-[11px] text-muted">
              Sin foto
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">
                {product.language}
              </span>
              {isHotDeal(product) ? (
                <span className="rounded-full bg-lime px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-fg">Hot</span>
              ) : null}
              {product.sellerBadge ? (
                <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">
                  {product.sellerBadge}
                </span>
              ) : null}
              {presale ? (
                <span className="rounded-full border border-lime px-2 py-0.5 font-mono text-[10px] font-semibold text-paper">
                  Preventa · {presale}
                </span>
              ) : null}
              {!product.inStock ? (
                <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-alert">Agotado</span>
              ) : null}
            </div>
            <h3
              title={title}
              className="mt-1 line-clamp-2 font-display text-base leading-tight tracking-tight text-paper"
            >
              {title}
            </h3>
            {setName && !title.includes(setName) ? <p className="mt-0.5 truncate text-xs text-muted">{setName}</p> : null}
            {packs != null ? (
              <p className="mt-0.5 text-xs text-muted tabular-nums">
                {packs} {packs === 1 ? 'sobre' : 'sobres'}
              </p>
            ) : null}
            <p className="mt-1.5 font-display text-xl leading-none text-paper tabular-nums">
              {product.bestPriceMxn == null ? 'Sin precio' : moneyMxn(product.bestPriceMxn)}
            </p>
            {product.msrpMxn != null ? (
              <p className="mt-1 text-xs text-muted tabular-nums">MSRP {moneyMxn(product.msrpMxn)}</p>
            ) : null}
            {vsMsrp != null ? (
              <p className={`mt-0.5 font-mono text-[11px] tabular-nums ${vsMsrp <= 0 ? 'text-up' : 'text-down'}`}>
                {vsMsrp > 0 ? `+${vsMsrp}%` : `${vsMsrp}%`}
              </p>
            ) : null}
            {perPack != null ? (
              <p className="mt-0.5 text-sm text-paper tabular-nums">{moneyMxn(perPack)} / sobre</p>
            ) : null}
            {product.storeName ? <p className="mt-0.5 truncate text-xs text-muted">{product.storeName}</p> : null}
          </div>
        </div>
        {product.affiliateUrl && product.inStock ? (
          <div className="mt-auto pt-3">
            <a
              href={product.affiliateUrl}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-10 w-full items-center justify-center rounded-full border border-line px-3 text-sm font-medium text-paper transition-colors hover:border-accent-text hover:text-accent-text"
            >
              Ir al enlace ↗
            </a>
          </div>
        ) : null}
      </div>
    </article>
  )
}

function WatchProductModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [productName, setProductName] = useState('')
  const [setName, setSetName] = useState('')
  const [language, setLanguage] = useState('ES-LATAM')
  const [productType, setProductType] = useState('')
  const [packsCount, setPacksCount] = useState('')
  const [priority, setPriority] = useState<SealedPriority>('normal')
  const [msrpMxn, setMsrpMxn] = useState('')
  const [bestPriceMxn, setBestPriceMxn] = useState('')
  const [storeName, setStoreName] = useState('')
  const [affiliateUrl, setAffiliateUrl] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touchedMeta, setTouchedMeta] = useState(false)

  useEffect(() => {
    if (touchedMeta) return
    const inferred = inferSealedMeta(productName, language)
    setProductType(inferred.productType ?? '')
    setPacksCount(inferred.packsCount == null ? '' : String(inferred.packsCount))
  }, [productName, language, touchedMeta])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const packs = packsCount.trim() === '' ? null : Number(packsCount)
      await watchSealedProduct({
        productName: productName.trim(),
        setName: setName.trim(),
        productType: productType.trim(),
        language,
        packsCount: packs != null && Number.isFinite(packs) && packs > 0 ? packs : null,
        msrpMxn: msrpMxn.trim() === '' ? null : Number(msrpMxn),
        bestPriceMxn: bestPriceMxn.trim() === '' ? null : Number(bestPriceMxn),
        storeName: storeName.trim(),
        affiliateUrl: affiliateUrl.trim(),
        imageUrl: imageUrl.trim(),
        priority,
        notifyTelegram: false,
      })
      onSaved()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar el producto.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-end bg-black/50 p-3 sm:place-items-center" role="dialog" aria-modal="true" aria-label="Vigilar producto">
      <form onSubmit={onSubmit} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl tracking-tight">Vigilar producto</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted">
            Cerrar
          </button>
        </div>
        <label className="mt-3 block text-xs text-muted">
          Nombre
          <input
            required
            value={productName}
            onChange={(event) => setProductName(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
          />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-muted">
            Expansión
            <input
              required
              value={setName}
              onChange={(event) => setSetName(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            />
          </label>
          <label className="block text-xs text-muted">
            Idioma
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            >
              <option value="ES-LATAM">ES-LATAM</option>
              <option value="EN">EN</option>
              <option value="JP">JP</option>
            </select>
          </label>
          <label className="block text-xs text-muted">
            Tipo
            <select
              value={productType}
              onChange={(event) => {
                setTouchedMeta(true)
                setProductType(event.target.value)
              }}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            >
              <option value="">Sin tipo</option>
              {TYPE_OPTIONS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-muted">
            Sobres
            <input
              inputMode="numeric"
              value={packsCount}
              onChange={(event) => {
                setTouchedMeta(true)
                setPacksCount(event.target.value)
              }}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums"
            />
          </label>
          <label className="block text-xs text-muted">
            Prioridad
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value === 'hot' ? 'hot' : 'normal')}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            >
              <option value="hot">Hot — cada 5 min</option>
              <option value="normal">Normal</option>
            </select>
          </label>
          <label className="block text-xs text-muted">
            MSRP
            <input
              inputMode="decimal"
              value={msrpMxn}
              onChange={(event) => setMsrpMxn(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums"
            />
          </label>
          <label className="block text-xs text-muted">
            Precio actual
            <input
              inputMode="decimal"
              value={bestPriceMxn}
              onChange={(event) => setBestPriceMxn(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums"
            />
          </label>
          <label className="block text-xs text-muted">
            Tienda
            <input
              value={storeName}
              onChange={(event) => setStoreName(event.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            />
          </label>
        </div>
        <label className="mt-3 block text-xs text-muted">
          URL
          <input
            value={affiliateUrl}
            onChange={(event) => setAffiliateUrl(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
          />
        </label>
        <label className="mt-3 block text-xs text-muted">
          Foto
          <input
            value={imageUrl}
            onChange={(event) => setImageUrl(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
          />
        </label>
        {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 min-h-10 w-full rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60"
        >
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </div>
  )
}

const SOURCE_LABEL: Record<SealedSource, string> = {
  all: 'Todas',
  mercadolibre: 'ML',
  amazon: 'Amazon',
}

function WatchQueriesModal({ onClose, onScanned }: { onClose: () => void; onScanned: () => void }) {
  const [rows, setRows] = useState<SealedWatchQuery[] | null>(null)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState<SealedSource>('all')
  const [language, setLanguage] = useState('ES-LATAM')
  const [minPrice, setMinPrice] = useState('75')
  const [maxPrice, setMaxPrice] = useState('165')
  const [trusted, setTrusted] = useState(false)
  const [priority, setPriority] = useState<SealedPriority>('hot')
  const [busy, setBusy] = useState(false)
  const [scanBusy, setScanBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanNote, setScanNote] = useState<string | null>(null)

  async function refresh() {
    const next = await listSealedWatchQueries()
    setRows(next)
  }

  useEffect(() => {
    let live = true
    void listSealedWatchQueries()
      .then((next) => {
        if (live) setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar las búsquedas.')
      })
    return () => {
      live = false
    }
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createSealedWatchQuery({
        query: query.trim(),
        source,
        language,
        minPricePerPackMxn: Number(minPrice),
        maxPricePerPackMxn: Number(maxPrice),
        requireTrustedFulfillment: trusted,
        priority,
      })
      setQuery('')
      await refresh()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude guardar la búsqueda.')
    } finally {
      setBusy(false)
    }
  }

  async function onScan() {
    setScanBusy(true)
    setError(null)
    setScanNote(null)
    try {
      const result = await scanSealedDeals('all')
      const extra = result.errors.length > 0 ? ` ${result.errors[0]}` : ''
      setScanNote(
        `Escaneé ${result.queries} búsquedas y guardé ${result.upserted} ofertas.${extra}`,
      )
      onScanned()
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude escanear ahora.')
    } finally {
      setScanBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-end bg-black/50 p-3 sm:place-items-center" role="dialog" aria-modal="true" aria-label="Búsquedas automáticas">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl tracking-tight">Búsquedas automáticas</h2>
          <button type="button" onClick={onClose} className="text-sm text-muted">
            Cerrar
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onScan()}
          disabled={scanBusy}
          className="mt-3 min-h-10 w-full rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60"
        >
          {scanBusy ? 'Escaneando…' : 'Escanear ahora'}
        </button>
        {scanNote ? <p className="mt-2 text-xs text-muted">{scanNote}</p> : null}

        {rows == null ? <p className="mt-3 font-mono text-xs text-muted">Cargando búsquedas…</p> : null}
        {rows && rows.length === 0 ? <p className="mt-3 text-sm text-muted">Todavía no hay búsquedas.</p> : null}
        <ul className="mt-3 grid gap-2">
          {(rows ?? []).map((row) => (
            <li key={row.id} className="rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm text-paper">{row.query}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-muted">
                    {SOURCE_LABEL[row.source]} · {row.language} · {row.priority === 'hot' ? 'Hot' : 'Normal'}
                    {row.requireTrustedFulfillment ? ' · Solo Full / Oficiales' : ''}
                    {row.isActive ? '' : ' · Pausada'}
                  </p>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    {moneyMxn(row.minPricePerPackMxn)}–{moneyMxn(row.maxPricePerPackMxn)} / sobre
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className="text-xs text-accent-text"
                    onClick={() => {
                      void setSealedWatchQueryActive(row.id, !row.isActive)
                        .then(() => refresh())
                        .catch((reason: unknown) => {
                          setError(reason instanceof Error ? reason.message : 'No pude pausar la búsqueda.')
                        })
                    }}
                  >
                    {row.isActive ? 'Pausar' : 'Reanudar'}
                  </button>
                  <button
                    type="button"
                    className="text-xs text-alert"
                    onClick={() => {
                      void deleteSealedWatchQuery(row.id)
                        .then(() => refresh())
                        .catch((reason: unknown) => {
                          setError(reason instanceof Error ? reason.message : 'No pude eliminar la búsqueda.')
                        })
                    }}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <form onSubmit={onSubmit} className="mt-4 border-t border-line pt-3">
          <label className="block text-xs text-muted">
            Búsqueda
            <input
              required
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Pokemon TCG 30th"
              className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
            />
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-muted">
              Fuente
              <select
                value={source}
                onChange={(event) => setSource(event.target.value as SealedSource)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
              >
                <option value="all">Todas</option>
                <option value="mercadolibre">ML</option>
                <option value="amazon">Amazon</option>
              </select>
            </label>
            <label className="block text-xs text-muted">
              Idioma
              <select
                value={language}
                onChange={(event) => setLanguage(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
              >
                <option value="ES-LATAM">ES-LATAM</option>
                <option value="EN">EN</option>
                <option value="JP">JP</option>
              </select>
            </label>
            <label className="block text-xs text-muted">
              Piso por sobre
              <input
                required
                inputMode="decimal"
                value={minPrice}
                onChange={(event) => setMinPrice(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums"
              />
            </label>
            <label className="block text-xs text-muted">
              Techo por sobre
              <input
                required
                inputMode="decimal"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper tabular-nums"
              />
            </label>
            <label className="block text-xs text-muted">
              Prioridad
              <select
                value={priority}
                onChange={(event) => setPriority(event.target.value === 'hot' ? 'hot' : 'normal')}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-subtle px-2 text-sm text-paper"
              >
                <option value="hot">Hot</option>
                <option value="normal">Normal</option>
              </select>
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm text-paper">
            <input type="checkbox" checked={trusted} onChange={(event) => setTrusted(event.target.checked)} />
            Solo Full / Oficiales / Amazon MX
          </label>
          {error ? <p className="mt-3 font-mono text-xs text-alert">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="mt-4 min-h-10 w-full rounded-full border border-line px-4 py-2 text-sm font-semibold text-paper disabled:opacity-60"
          >
            {busy ? 'Guardando…' : 'Crear búsqueda'}
          </button>
        </form>
      </div>
    </div>
  )
}
