import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { formatPortfolioAmount, FX_FALLBACK } from '../../lib/currency'
import { plural } from '../../lib/plural'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CopyLinkButton } from '../../components/CopyLinkButton'
import { storePath, storeUrl } from '../../lib/storePath'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../lib/formStyles'
import { getSellerStats, STATS_DAYS, type ListingStats, type SellerStats } from '../../services/listingStats'
import {
  deleteListing,
  deleteListings,
  FREE_ACTIVE_LISTING_LIMIT,
  LISTING_DAYS,
  listingState,
  listMyListings,
  renewListing,
  renewListings,
  setListingPaused,
  setListingsPaused,
  type ListingState,
  type MarketListing,
} from '../../services/market'
import { CardImage } from '../search/CardImage'
import { useMarketIntent } from '../market'
import { PRO_LISTING_LIMIT } from '../../services/subscription'
import { SUBSCRIPTION_PATH, usePlanLimit, useSubscription } from '../subscription'
import { listingGrade } from '../market/listingContact'
import { draftFromListing, emptyDraft } from '../market/listingDraft'
import { SealedTypeArt } from '../market/SealedTypeArt'
import { StoreBranding } from './StoreBranding'
import {
  activeListingCount,
  activeSlotBlockMessage,
  getBulkTargets,
  idsNeedingActiveSlot,
  pruneSelectedIds,
  remainingActiveSlots,
  sameIdSet,
  selectRangeIds,
  selectionState,
  setVisibleSelected,
  storeFilterCounts,
  toggleSelectedId,
  visibleListings,
  type BulkListing,
  type BulkListingAction,
  type StoreListFilter,
} from './listingBulk'

const DOT: Record<ListingState, string> = { active: 'bg-up', soon: 'bg-alert', paused: 'bg-muted', expired: 'bg-muted' }

const FILTERS: { id: StoreListFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'active', label: 'Activas' },
  { id: 'paused', label: 'Pausadas' },
]

function stateLabel(state: ListingState, days: number): string {
  const left = plural(days, 'día')
  if (state === 'active') return `Activa · vence en ${left}`
  if (state === 'soon') return `Por vencer · ${left}`
  return state === 'paused' ? 'Pausada' : 'Vencida'
}

function bulkRows(rows: MarketListing[]): BulkListing[] {
  return rows.map((row) => ({ id: row.id, title: row.title, state: listingState(row).state }))
}

function progressLabel(action: BulkListingAction, count: number): string {
  const noun = plural(count, 'publicación', 'publicaciones')
  if (action === 'pause') return `Pausando ${noun}...`
  if (action === 'activate') return `Activando ${noun}...`
  if (action === 'renew') return `Renovando ${noun}...`
  return `Eliminando ${noun}...`
}

function doneLabel(action: BulkListingAction, count: number): string {
  if (action === 'pause') return count === 1 ? '1 publicación pausada' : `${count} publicaciones pausadas`
  if (action === 'activate') return count === 1 ? '1 publicación activada' : `${count} publicaciones activadas`
  if (action === 'renew') return count === 1 ? '1 publicación renovada' : `${count} publicaciones renovadas`
  return count === 1 ? '1 publicación eliminada' : `${count} publicaciones eliminadas`
}

/** Inventario de un vendedor verificado. */
export function SellerPanel({
  userId,
  storeSlug,
  logoUrl,
  bannerUrl,
  hasDetails,
  isAdmin,
  onEditStore,
  onBranding,
}: {
  userId: string
  /** null mientras no haya datos de tienda aprobados. */
  storeSlug: string | null
  logoUrl: string | null
  bannerUrl: string | null
  /** Falso si se verificó sin solicitud: sin WhatsApp solo puede publicar con link. */
  hasDetails: boolean
  isAdmin: boolean
  onEditStore: () => void
  onBranding: () => void
}) {
  const { openForm, revision } = useMarketIntent()
  const limit = usePlanLimit(FREE_ACTIVE_LISTING_LIMIT, PRO_LISTING_LIMIT)
  const { canBuy } = useSubscription()
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [stats, setStats] = useState<SellerStats | null>(null)
  const [statsFailed, setStatsFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [filter, setFilter] = useState<StoreListFilter>('all')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [bulkBusy, setBulkBusy] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const anchorId = useRef<string | null>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      setRows(await listMyListings(userId))
      setError(null)
    } catch (reason: unknown) {
      setError(friendlyError(reason, 'No pude cargar tus publicaciones.'))
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load, revision])

  // Aparte de las publicaciones: si las métricas fallan, el inventario se sigue pudiendo usar.
  useEffect(() => {
    let live = true
    void getSellerStats()
      .then((next) => {
        if (!live) return
        setStats(next)
        setStatsFailed(false)
      })
      .catch(() => {
        if (live) setStatsFailed(true)
      })
    return () => {
      live = false
    }
  }, [userId, revision])

  const states = (rows ?? []).map((row) => listingState(row).state)
  const count = (...wanted: ListingState[]) => (rows ? states.filter((state) => wanted.includes(state)).length : null)

  const active = count('active', 'soon') ?? 0
  // La base aplica el mismo tope y también exime a los administradores (`025`).
  const blocked = active >= limit && !isAdmin
  const bulk = useMemo(() => bulkRows(rows ?? []), [rows])
  const counts = storeFilterCounts(bulk)
  const visible = visibleListings(bulk, filter)
  const visibleIds = visible.map((row) => row.id)
  const visibleKey = visibleIds.join('|')
  const selectedVisible = selectionState(selectedIds, visibleIds)
  const pauseIds = getBulkTargets('pause', selectedIds, bulk)
  const activateIds = getBulkTargets('activate', selectedIds, bulk)
  const renewIds = getBulkTargets('renew', selectedIds, bulk)
  const deleteIds = getBulkTargets('delete', selectedIds, bulk)
  const slots = remainingActiveSlots(activeListingCount(bulk), limit, isAdmin)

  useEffect(() => {
    setSelectedIds((current) => {
      const next = pruneSelectedIds(current, visibleIds)
      return sameIdSet(current, next) ? current : next
    })
    // visibleKey cambia cuando el filtro o la lista dejan de mostrar una fila.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey])

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedVisible === 'some'
  }, [selectedVisible])

  function toggleRow(id: string, shift: boolean) {
    setSelectedIds((current) => (shift ? selectRangeIds(visibleIds, anchorId.current, id, current) : toggleSelectedId(current, id)))
    if (!shift) anchorId.current = id
  }

  async function runBulk(action: BulkListingAction) {
    const targets =
      action === 'pause' ? pauseIds : action === 'activate' ? activateIds : action === 'renew' ? renewIds : deleteIds
    if (targets.length === 0 || bulkBusy) return
    if (action === 'activate' || action === 'renew') {
      const needed = idsNeedingActiveSlot(action, targets, bulk).length
      const blockedMessage = activeSlotBlockMessage(needed, slots)
      if (blockedMessage) {
        setError(blockedMessage)
        setNotice(null)
        return
      }
    }
    const snapshot = rows
    setBulkBusy(progressLabel(action, targets.length))
    setError(null)
    setNotice(null)
    setConfirmDelete(false)
    if (snapshot) {
      const targetSet = new Set(targets)
      if (action === 'delete') setRows(snapshot.filter((row) => !targetSet.has(row.id)))
      else if (action === 'pause') setRows(snapshot.map((row) => (targetSet.has(row.id) ? { ...row, status: 'paused' } : row)))
      else if (action === 'activate') setRows(snapshot.map((row) => (targetSet.has(row.id) ? { ...row, status: 'active' } : row)))
      else {
        const expiresAt = new Date(Date.now() + LISTING_DAYS * 24 * 60 * 60 * 1000).toISOString()
        setRows(snapshot.map((row) => (targetSet.has(row.id) ? { ...row, status: 'active', expiresAt } : row)))
      }
    }
    try {
      const chosen = (snapshot ?? []).filter((row) => targets.includes(row.id))
      const done =
        action === 'delete'
          ? await deleteListings(userId, chosen)
          : action === 'renew'
            ? await renewListings(userId, targets)
            : await setListingsPaused(userId, targets, action === 'pause')
      await load()
      setSelectedIds(new Set())
      anchorId.current = null
      if (done.length === 0) {
        setError('No pude actualizar las publicaciones. Revisa tu sesión e inténtalo de nuevo.')
      } else if (done.length < targets.length) {
        setNotice(`${doneLabel(action, done.length)}. ${targets.length - done.length} no se pudieron actualizar.`)
      } else {
        setNotice(doneLabel(action, done.length))
      }
    } catch (reason: unknown) {
      if (snapshot) setRows(snapshot)
      setError(friendlyError(reason, 'No pude actualizar las publicaciones.'))
      await load()
    } finally {
      setBulkBusy(null)
    }
  }

  const selectedListings = (rows ?? []).filter((row) => deleteIds.includes(row.id))

  return (
    <div className="space-y-3">
      <section aria-labelledby="seller-stats-title" className="rounded-2xl border border-line bg-surface p-4">
        <h2 id="seller-stats-title" className="text-sm font-semibold text-paper">
          Resumen de tu tienda
        </h2>
        <p className="mt-0.5 text-xs text-muted">Vistas y clics de los últimos {STATS_DAYS} días</p>
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <Kpi label="Vistas" value={stats?.totals.views ?? null} />
          <Kpi label="Clics a WhatsApp" value={stats?.totals.whatsappClicks ?? null} />
          <Kpi label="Clics a enlace" value={stats?.totals.linkClicks ?? null} />
          <Kpi label="Activas" value={count('active', 'soon')} hint={`de ${limit}`} />
        </dl>
        {statsFailed ? (
          <p role="status" className="mt-2 text-xs text-muted">
            No pude cargar tus métricas. Tus publicaciones no cambian.
          </p>
        ) : null}
      </section>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-2xl border border-line bg-surface p-4">
        <p className="text-sm text-muted tabular-nums">
          Por vencer (≤3 días): <span className="font-semibold text-paper">{count('soon') ?? '—'}</span>
          <span aria-hidden="true"> · </span>
          Pausadas o vencidas: <span className="font-semibold text-paper">{count('paused', 'expired') ?? '—'}</span>
        </p>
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
            Límite alcanzado: {active} de {limit} activas. Pausa o elimina una para publicar otra.
            {canBuy && limit < PRO_LISTING_LIMIT ? (
              <>
                {' '}
                Con{' '}
                <a href={SUBSCRIPTION_PATH} className="text-accent-text hover:underline">
                  Kardexia PRO
                </a>{' '}
                puedes tener {PRO_LISTING_LIMIT}.
              </>
            ) : null}
          </p>
        ) : null}
      </div>

      {storeSlug ? <StoreBranding userId={userId} logoUrl={logoUrl} bannerUrl={bannerUrl} onChanged={onBranding} /> : null}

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
        <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-paper">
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
        <div className={selectedIds.size > 0 ? 'pb-28 md:pb-24' : undefined}>
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2">
            <label className="inline-flex min-h-10 items-center gap-2 pr-1 text-sm text-paper">
              <input
                ref={selectAllRef}
                type="checkbox"
                checked={selectedVisible === 'all'}
                disabled={visibleIds.length === 0 || bulkBusy != null}
                onChange={() => setSelectedIds((current) => setVisibleSelected(current, visibleIds, selectedVisible !== 'all'))}
                aria-label="Seleccionar todas"
                className="h-4 w-4 accent-accent-text"
              />
              Seleccionar todas
            </label>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar publicaciones">
              {FILTERS.map((item) => {
                const on = filter === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={on}
                    disabled={bulkBusy != null}
                    onClick={() => setFilter(item.id)}
                    className={`min-h-9 rounded-full border px-3 text-xs font-semibold tabular-nums ${
                      on ? 'border-accent-text bg-subtle text-paper' : 'border-line text-muted hover:text-paper'
                    }`}
                  >
                    {item.label} {counts[item.id]}
                  </button>
                )
              })}
            </div>
          </div>
          {visible.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-surface px-4 py-8 text-center text-sm text-muted">
              No hay publicaciones en este filtro.
            </p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {visible.map((item) => {
                const row = rows.find((listing) => listing.id === item.id)
                if (!row) return null
                const selected = selectedIds.has(row.id)
                return (
                  <li
                    key={row.id}
                    className={`transition-colors first:rounded-t-[0.9375rem] last:rounded-b-[0.9375rem] hover:bg-subtle dark:hover:bg-subtle-hover ${
                      selected ? 'bg-subtle ring-1 ring-inset ring-accent-text/50' : ''
                    }`}
                  >
                    <ListingRow
                      listing={row}
                      stats={stats ? (stats.byListing.get(row.id) ?? NO_STATS) : null}
                      canDuplicate={!blocked}
                      duplicateHint={
                        blocked
                          ? `Límite alcanzado: ${active} de ${limit} activas. Pausa o elimina una para duplicar.`
                          : undefined
                      }
                      selected={selected}
                      selectionDisabled={bulkBusy != null}
                      onToggle={(shift) => toggleRow(row.id, shift)}
                      onEdit={() => openForm(draftFromListing(row, 'edit'))}
                      onDuplicate={() => openForm(draftFromListing(row, 'duplicate'))}
                      onDone={(message) => {
                        setNotice(message)
                        return load()
                      }}
                    />
                  </li>
                )
              })}
            </ul>
          )}
          {selectedIds.size > 0 ? (
            <div
              className="fixed inset-x-3 bottom-[calc(6.75rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-line bg-surface p-3 shadow-lg md:inset-x-auto md:right-6 md:bottom-4 md:left-auto md:w-[min(36rem,calc(100%-3rem))]"
              role="region"
              aria-label="Acciones de las publicaciones seleccionadas"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-auto text-sm font-semibold text-paper tabular-nums">
                  {bulkBusy ?? `${selectedIds.size} ${selectedIds.size === 1 ? 'seleccionada' : 'seleccionadas'}`}
                </p>
                <button
                  type="button"
                  disabled={bulkBusy != null}
                  onClick={() => {
                    setSelectedIds(new Set())
                    anchorId.current = null
                  }}
                  className="min-h-9 rounded-full border border-line px-3 text-xs font-semibold text-paper disabled:opacity-50"
                >
                  Limpiar
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <BulkButton disabled={bulkBusy != null || renewIds.length === 0} onClick={() => void runBulk('renew')}>
                  Renovar (+{LISTING_DAYS} días)
                </BulkButton>
                {pauseIds.length > 0 ? (
                  <BulkButton disabled={bulkBusy != null} onClick={() => void runBulk('pause')}>
                    Pausar
                  </BulkButton>
                ) : null}
                {activateIds.length > 0 ? (
                  <BulkButton disabled={bulkBusy != null} onClick={() => void runBulk('activate')}>
                    Activar
                  </BulkButton>
                ) : null}
                <BulkButton danger disabled={bulkBusy != null || deleteIds.length === 0} onClick={() => setConfirmDelete(true)}>
                  Eliminar
                </BulkButton>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {confirmDelete ? (
        <DeleteListingsDialog
          listings={selectedListings}
          busy={bulkBusy != null}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void runBulk('delete')}
        />
      ) : null}
    </div>
  )
}

const NO_STATS: ListingStats = { views: 0, whatsappClicks: 0, linkClicks: 0 }

function statsLabel(stats: ListingStats): string {
  return [
    plural(stats.views, 'vista'),
    plural(stats.whatsappClicks, 'clic a WhatsApp', 'clics a WhatsApp'),
    stats.linkClicks > 0 ? plural(stats.linkClicks, 'clic a enlace', 'clics a enlace') : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

function Kpi({ label, value, hint }: { label: string; value: number | null; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end gap-0.5 rounded-xl border border-line bg-subtle px-3 py-2.5">
      <dt className="truncate text-xs text-muted">{label}</dt>
      <dd className="font-display text-2xl leading-tight font-bold tracking-tight text-paper tabular-nums">
        {value?.toLocaleString('es-MX') ?? '—'}
        {hint ? <span className="ml-1 text-xs font-normal text-muted">{hint}</span> : null}
      </dd>
    </div>
  )
}

function BulkButton({
  children,
  disabled,
  danger = false,
  onClick,
}: {
  children: ReactNode
  disabled: boolean
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-full border bg-surface px-3 py-1 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
        danger ? 'border-alert text-alert' : 'border-line text-paper enabled:hover:border-accent-text enabled:hover:text-accent-text'
      }`}
    >
      {children}
    </button>
  )
}

function DeleteListingsDialog({
  listings,
  busy,
  onCancel,
  onConfirm,
}: {
  listings: MarketListing[]
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const shown = listings.slice(0, 4)
  const extra = listings.length - shown.length
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onCancel])

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center" role="presentation">
      <button type="button" aria-label="Cancelar eliminación" className="absolute inset-0 bg-black/70" disabled={busy} onClick={onCancel} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-delete-title"
        className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-surface p-4 shadow-lg"
      >
        <h2 id="bulk-delete-title" className="text-base font-semibold text-paper">
          ¿Eliminar {plural(listings.length, 'publicación', 'publicaciones')}?
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          {shown.map((listing) => (
            <li key={listing.id} className="truncate">
              {listing.title}
            </li>
          ))}
        </ul>
        {extra > 0 ? <p className="mt-1 text-sm text-muted">y {plural(extra, 'publicación más', 'publicaciones más')}</p> : null}
        <p className="mt-3 text-sm text-paper">Esta acción no se puede deshacer.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-10 rounded-full border border-alert px-4 py-2 text-sm font-semibold text-alert disabled:opacity-50"
          >
            Sí, eliminar
          </button>
        </div>
      </div>
    </div>
  )
}

function ListingRow({
  listing,
  stats,
  canDuplicate,
  duplicateHint,
  selected,
  selectionDisabled,
  onToggle,
  onEdit,
  onDuplicate,
  onDone,
}: {
  listing: MarketListing
  /** null mientras cargan o si no se pudieron leer. */
  stats: ListingStats | null
  /** Falso en el tope: el duplicado sería una publicación activa más. */
  canDuplicate: boolean
  duplicateHint?: string
  selected: boolean
  selectionDisabled: boolean
  onToggle: (shift: boolean) => void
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
      setError(friendlyError(reason, 'No pude actualizar la publicación.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="flex flex-wrap items-center gap-x-3 gap-y-3 p-4 sm:gap-x-4" aria-label={listing.title}>
      <label className="flex h-10 w-8 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={selected}
          disabled={selectionDisabled || busy}
          aria-label={`Seleccionar ${listing.title}`}
          className="h-4 w-4 accent-accent-text"
          onMouseDown={(event) => {
            if (event.shiftKey) event.preventDefault()
          }}
          onClick={(event) => {
            event.preventDefault()
            onToggle(event.shiftKey)
          }}
        />
      </label>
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
        {stats ? <p className="mt-0.5 text-xs text-muted tabular-nums">{statsLabel(stats)}</p> : null}
      </div>
      <div className="text-right">
        <p className="font-display text-base font-semibold text-paper tabular-nums">
          {listing.priceMxn == null ? 'Sin precio' : formatPortfolioAmount(listing.priceMxn, 'MXN', FX_FALLBACK)}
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
            <span title={duplicateHint} className="inline-flex">
              <RowButton disabled={busy || !canDuplicate} onClick={onDuplicate}>
                Duplicar
              </RowButton>
            </span>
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
