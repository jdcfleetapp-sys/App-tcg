import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CopyLinkButton } from '../../components/CopyLinkButton'
import { storePath, storeUrl } from '../../lib/storePath'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import {
  deleteListing,
  FREE_ACTIVE_LISTING_LIMIT,
  LISTING_DAYS,
  listingState,
  listMyListings,
  renewListing,
  setListingPaused,
  type ListingState,
  type MarketListing,
} from '../../services/market'
import { CardImage } from '../search/CardImage'
import { useMarketIntent } from '../market'
import { listingGrade } from '../market/listingContact'
import { draftFromListing, emptyDraft } from '../market/listingDraft'
import { SealedTypeArt } from '../market/SealedTypeArt'

const DOT: Record<ListingState, string> = { active: 'bg-up', soon: 'bg-alert', paused: 'bg-muted', expired: 'bg-muted' }

function stateLabel(state: ListingState, days: number): string {
  const left = `${days} ${days === 1 ? 'día' : 'días'}`
  if (state === 'active') return `Activa · vence en ${left}`
  if (state === 'soon') return `Por vencer · ${left}`
  return state === 'paused' ? 'Pausada' : 'Vencida'
}

/** Inventario de un vendedor verificado. */
export function SellerPanel({
  userId,
  storeSlug,
  hasDetails,
  isAdmin,
  onEditStore,
}: {
  userId: string
  /** null mientras no haya datos de tienda aprobados. */
  storeSlug: string | null
  /** Falso si se verificó sin solicitud: sin WhatsApp solo puede publicar con link. */
  hasDetails: boolean
  isAdmin: boolean
  onEditStore: () => void
}) {
  const { openForm, revision } = useMarketIntent()
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await listMyListings(userId))
      setError(null)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude cargar tus publicaciones.')
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load, revision])

  const states = (rows ?? []).map((row) => listingState(row).state)
  const count = (...wanted: ListingState[]) => (rows ? states.filter((state) => wanted.includes(state)).length : null)

  const active = count('active', 'soon') ?? 0
  // La base sigue aplicando el tope a todas las cuentas, también a la del administrador.
  const blocked = active >= FREE_ACTIVE_LISTING_LIMIT && !isAdmin

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl border border-line bg-surface p-4">
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Kpi label="Activas" value={count('active', 'soon')} hint={`de ${FREE_ACTIVE_LISTING_LIMIT}`} />
          <Kpi label="Por vencer (≤3 días)" value={count('soon')} />
          <Kpi label="Pausadas / Vencidas" value={count('paused', 'expired')} />
        </dl>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={blocked}
            aria-describedby={blocked ? 'listing-limit' : undefined}
            onClick={() => openForm(emptyDraft())}
            className={PRIMARY_BUTTON}
          >
            + Nuevo producto
          </button>
          <button type="button" onClick={onEditStore} className={SECONDARY_BUTTON}>
            Editar datos de tienda
          </button>
          {storeSlug ? (
            <>
              <CopyLinkButton url={storeUrl(storeSlug)} label="Compartir tienda" className={SECONDARY_BUTTON} />
              <a
                href={storePath(storeSlug)}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-10 items-center px-2 text-sm text-accent-text hover:underline"
              >
                Ver mi tienda ↗
              </a>
            </>
          ) : null}
        </div>
        {blocked ? (
          <p id="listing-limit" role="status" className="w-full border-t border-line pt-3 text-sm text-muted tabular-nums">
            Límite gratuito alcanzado: {active} de {FREE_ACTIVE_LISTING_LIMIT} activas. Pausa o elimina una para publicar otra.
          </p>
        ) : null}
      </div>

      {hasDetails ? null : (
        <p className="rounded-xl border border-line px-4 py-3 text-sm text-muted">
          Agrega tus datos de tienda para tener tu página pública y que puedan contactarte por WhatsApp. Mientras tanto solo puedes
          publicar con link de compra.
        </p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted">
          {notice}
        </p>
      ) : null}
      {rows == null && !error ? <p className="py-2 text-sm text-muted">Cargando publicaciones…</p> : null}
      {rows?.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center text-sm text-muted">
          Todavía no publicas nada. Empieza con + Nuevo producto.
        </div>
      ) : null}
      {rows && rows.length > 0 ? (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {rows.map((row) => (
            <li
              key={row.id}
              className="transition-colors first:rounded-t-[0.9375rem] last:rounded-b-[0.9375rem] hover:bg-subtle dark:hover:bg-subtle-hover"
            >
              <ListingRow
                listing={row}
                canDuplicate={!blocked}
                onEdit={() => openForm(draftFromListing(row, 'edit'))}
                onDuplicate={() => openForm(draftFromListing(row, 'duplicate'))}
                onDone={(message) => {
                  setNotice(message)
                  return load()
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Kpi({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-display text-2xl leading-tight font-bold tracking-tight text-paper tabular-nums">
        {value ?? '—'}
        {hint ? <span className="ml-1 text-xs font-normal text-muted">{hint}</span> : null}
      </dd>
    </div>
  )
}

function ListingRow({
  listing,
  canDuplicate,
  onEdit,
  onDuplicate,
  onDone,
}: {
  listing: MarketListing
  /** Falso en el tope: el duplicado sería una publicación activa más. */
  canDuplicate: boolean
  onEdit: () => void
  onDuplicate: () => void
  onDone: (message: string) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { state, days } = listingState(listing)
  const sealed = listing.category === 'sealed'
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl

  async function run(task: () => Promise<void>, message: string) {
    setBusy(true)
    setError(null)
    try {
      await task()
      await onDone(message)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'No pude actualizar la publicación.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4" aria-label={listing.title}>
      {sealed && !thumb ? (
        <SealedTypeArt type={listing.sealedType} className="h-16 w-12 shrink-0 rounded-lg" />
      ) : (
        <CardImage src={thumb} fallbackSrc={thumb} name={listing.title} number="" compact className={`h-16 w-12 shrink-0 rounded-lg ${sealed ? 'object-contain' : 'object-cover'}`} />
      )}
      <div className="min-w-0 flex-1 basis-32">
        <p className="truncate text-sm font-semibold text-paper">{listing.title}</p>
        <p className="mt-0.5 truncate text-xs text-muted">
          {[sealed ? 'Sellado' : 'Carta', sealed ? listing.sealedType : listing.setName, listing.language, listingGrade(listing)]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted tabular-nums">
          <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[state]}`} />
          {stateLabel(state, days)}
        </p>
      </div>
      <div className="text-right">
        <p className="font-display text-base font-semibold text-paper tabular-nums">
          {listing.priceMxn == null ? 'Sin precio' : `MX$ ${listing.priceMxn.toLocaleString('es-MX')}`}
        </p>
        <p className="text-xs text-muted tabular-nums">Stock {listing.stock}</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-1.5 lg:w-auto">
        {confirming ? (
          <>
            <span className="mr-1 text-xs text-paper">¿Eliminar con sus fotos?</span>
            <RowButton danger disabled={busy} onClick={() => void run(() => deleteListing(listing), 'Publicación eliminada.')}>
              Sí, eliminar
            </RowButton>
            <RowButton disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </RowButton>
          </>
        ) : (
          <>
            <RowButton
              disabled={busy}
              onClick={() => void run(() => renewListing(listing.id), `Renovada: vence en ${LISTING_DAYS} días.`)}
            >
              Renovar (+{LISTING_DAYS} días)
            </RowButton>
            {state === 'expired' ? null : (
              <RowButton
                disabled={busy}
                onClick={() =>
                  void run(
                    () => setListingPaused(listing.id, state !== 'paused'),
                    state === 'paused' ? 'Publicación activada.' : 'Publicación pausada.',
                  )
                }
              >
                {state === 'paused' ? 'Activar' : 'Pausar'}
              </RowButton>
            )}
            <RowButton disabled={busy || !canDuplicate} onClick={onDuplicate}>
              Duplicar
            </RowButton>
            <RowButton disabled={busy} onClick={onEdit}>
              Editar
            </RowButton>
            <RowButton destructive disabled={busy} onClick={() => setConfirming(true)}>
              Eliminar
            </RowButton>
          </>
        )}
      </div>
      {error ? (
        <p role="alert" className="w-full text-sm text-alert">
          {error}
        </p>
      ) : null}
    </article>
  )
}

function RowButton({
  children,
  disabled,
  danger = false,
  destructive = false,
  onClick,
}: {
  children: ReactNode
  disabled: boolean
  danger?: boolean
  /** Abre la confirmación de borrado: solo avisa en rojo al pasar el cursor. */
  destructive?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-full border bg-surface px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        danger
          ? 'border-alert text-alert'
          : destructive
            ? 'border-line text-paper enabled:hover:border-down enabled:hover:text-down'
            : 'border-line text-paper enabled:hover:border-accent-text enabled:hover:text-accent-text'
      }`}
    >
      {children}
    </button>
  )
}
