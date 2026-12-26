import { Check, FolderOpen, FolderPlus, Share2, Trash2 } from 'lucide-react'
import { plural } from '../../lib/plural'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  changeCardQuantity,
  moveBinderCard,
  reloadActiveBinder,
  removeActiveBinder,
  renameActiveBinder,
  saveBinderCard,
  selectActiveBinder,
  useActiveBinder,
} from '../../context/activeBinder'
import { useFormatMoney } from '../../context/PreferencesContext'
import { SECONDARY_BUTTON } from '../../lib/formStyles'
import {
  binderShareUrl,
  FREE_BINDER_LIMIT,
  listBinderCardsForBinders,
  type BinderRow,
} from '../../services/binders'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { BinderPortfolio } from './BinderBody'
import { BinderVisibility, ShareBinderDialog } from './BinderVisibility'
import { CreateBinderModal } from './CreateBinderModal'
import {
  folderPreviewKey,
  patchFolderPreview,
  readFolderPreviews,
  writeFolderPreviews,
  type FolderPreview,
} from './folderPreviewCache'
import {
  loadBinderQuoteState,
  copiesLabel,
  needsPrice,
  priceBinderCards,
  refreshMissingBinderPrices,
  sumBinderLines,
} from './binderPricing'
import { useBinderQuotes } from './useBinderQuotes'
import { SUBSCRIPTION_PATH } from '../subscription/checkoutReturn'
import { usePlanLimit, useSubscription } from '../subscription/useSubscription'
import { useWatchlist } from './useWatchlist'
import { WatchlistPanel } from './WatchlistPanel'

const ImportDialog = lazy(() => import('../import/ImportDialog'))

type View = 'binders' | 'watchlist'

export function BindersPanel({
  onOpenCard,
  watchlistRequest = 0,
}: {
  onOpenCard?: (preview: CardPreview) => void
  /** Aumenta cada vez que se pide abrir Watchlist. */
  watchlistRequest?: number
}) {
  const store = useActiveBinder()
  const [view, setView] = useState<View>('binders')
  const watchlist = useWatchlist()
  const [openedId, setOpenedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [sharingId, setSharingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const binderKey = folderPreviewKey(store.binders.map((binder) => binder.id))
  const [previews, setPreviews] = useState<Map<string, FolderPreview>>(() => readFolderPreviews(binderKey) ?? new Map())
  const openedFromStore = store.binders.find((binder) => binder.id === openedId) ?? null
  const openedRef = useRef<BinderRow | null>(null)
  if (openedFromStore) openedRef.current = openedFromStore
  if (!openedId) openedRef.current = null
  const opened = openedFromStore ?? (openedId && openedRef.current?.id === openedId ? openedRef.current : null)
  const sharing = store.binders.find((binder) => binder.id === sharingId) ?? null
  const limit = usePlanLimit(FREE_BINDER_LIMIT)
  const { canBuy } = useSubscription()
  const atCap = store.binders.length >= limit
  const quotaError = /QuotaExceededError|exceeded the quota/i.test(store.error ?? '')

  useEffect(() => {
    if (watchlistRequest === 0) return
    setOpenedId(null)
    setView('watchlist')
  }, [watchlistRequest])

  useEffect(() => {
    if (!quotaError) return
    void reloadActiveBinder()
  }, [quotaError])

  useEffect(() => {
    if (openedId || store.binders.length === 0) return
    const cached = readFolderPreviews(binderKey)
    if (cached) setPreviews(cached)
    let active = true
    void loadFolderPreviews(store.binders, (next) => {
      if (!active) return
      const merged = mergeFolderPreviews(readFolderPreviews(binderKey), next)
      writeFolderPreviews(binderKey, merged)
      setPreviews(new Map(merged))
    })
      .then((next) => {
        if (!active) return
        writeFolderPreviews(binderKey, next)
        setPreviews(next)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'No pude cargar las carpetas.')
      })
    return () => {
      active = false
    }
  }, [binderKey, openedId, store.binders])

  async function copy(binder: BinderRow) {
    try {
      await navigator.clipboard.writeText(binderShareUrl(binder.share_slug))
      setCopiedId(binder.id)
      window.setTimeout(() => setCopiedId((current) => (current === binder.id ? null : current)), 2000)
    } catch {
      setError('No pude copiar el link.')
    }
  }

  return (
    <section aria-label="Carpetas">
      {opened ? null : (
        <div className="pt-4">
          <div className="inline-flex rounded-full border border-line bg-raised p-0.5" role="tablist" aria-label="Carpetas o Watchlist">
            {(
              [
                ['binders', 'Mis carpetas'],
                ['watchlist', 'Watchlist'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={`min-h-10 touch-manipulation rounded-full px-4 py-1.5 text-sm ${
                  view === id ? 'bg-lime font-semibold text-accent-fg' : 'text-muted'
                }`}
              >
                {label}
                {id === 'watchlist' && watchlist.cardIds?.length ? (
                  <span className="ml-1.5 text-xs font-normal tabular-nums">{watchlist.cardIds.length}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      )}
      {error || (store.error && !quotaError) ? (
        <p className="py-3 font-mono text-xs text-alert">{error || store.error}</p>
      ) : null}
      {opened ? (
        <OpenedBinder
          binder={opened}
          folders={store.binders.filter((binder) => binder.id !== opened.id)}
          cardsReady={store.activeId === opened.id && store.cardsReady}
          cards={store.activeId === opened.id ? store.cards : []}
          onOpenCard={onOpenCard}
          onBack={() => {
            setCopiedId(null)
            setOpenedId(null)
          }}
          onShare={() => setSharingId(opened.id)}
          onRenamed={async (next) => {
            await renameActiveBinder(opened.id, next)
          }}
          onDeleted={async () => {
            await removeActiveBinder(opened.id)
            setOpenedId(null)
          }}
        />
      ) : view === 'watchlist' ? (
        <WatchlistPanel cardIds={watchlist.cardIds} error={watchlist.error} onRetry={watchlist.reload} onOpenCard={onOpenCard} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="font-mono text-xs text-muted tabular-nums">
              {store.bindersFailed ? null : Number.isFinite(limit) ? `${store.binders.length} / ${limit} carpetas` : plural(store.binders.length, 'carpeta')}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={!store.bindersReady || store.bindersFailed}
                onClick={() => setImporting(true)}
                className={SECONDARY_BUTTON}
              >
                Importar
              </button>
              <button
                type="button"
                disabled={atCap}
                onClick={() => setCreating(true)}
                className="min-h-10 rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
              >
                + Nueva carpeta
              </button>
            </div>
          </div>
          {atCap ? (
            <p className="mb-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
              Llegaste al máximo de {limit} carpetas en la cuenta gratuita.
              {canBuy ? (
                <>
                  {' '}
                  Con{' '}
                  <a href={SUBSCRIPTION_PATH} className="text-accent-text hover:underline">
                    Kardexia PRO
                  </a>{' '}
                  no hay límite.
                </>
              ) : null}
            </p>
          ) : null}
          {!store.bindersReady && store.binders.length === 0 ? (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => (
                <li key={index}>
                  <FolderSkeleton />
                </li>
              ))}
            </ul>
          ) : null}
          {store.bindersReady && !store.bindersFailed && store.binders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center">
              <p className="text-sm text-muted">Aún no tienes carpetas. Crea una vacía, desde un set o importa tu colección.</p>
            </div>
          ) : null}
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {store.binders.map((binder) => (
              <li key={binder.id}>
                <FolderCard
                  binder={binder}
                  active={binder.id === store.activeId}
                  preview={previews.get(binder.id)}
                  copied={copiedId === binder.id}
                  onOpen={() => {
                    setCopiedId(null)
                    setOpenedId(binder.id)
                    void selectActiveBinder(binder.id)
                  }}
                  onActivate={() => void selectActiveBinder(binder.id)}
                  onShare={() => (binder.is_public ? void copy(binder) : setSharingId(binder.id))}
                  onDelete={async () => {
                    await removeActiveBinder(binder.id)
                  }}
                />
              </li>
            ))}
            {store.bindersReady && !store.bindersFailed && store.binders.length > 0 && !atCap ? (
              <li>
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex h-full min-h-32 w-full touch-manipulation flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-sm font-semibold text-muted transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  <FolderPlus size={24} aria-hidden="true" />
                  + Nueva carpeta
                </button>
              </li>
            ) : null}
          </ul>
        </>
      )}
      {sharing ? <ShareBinderDialog binder={sharing} onClose={() => setSharingId(null)} /> : null}
      {importing ? (
        <Suspense fallback={null}>
          <ImportDialog
            onClose={() => setImporting(false)}
            onOpenBinder={(binderId) => {
              setImporting(false)
              setOpenedId(binderId)
              void selectActiveBinder(binderId)
            }}
          />
        </Suspense>
      ) : null}
      <CreateBinderModal
        open={creating}
        binderCount={store.binders.length}
        onClose={() => setCreating(false)}
        onCreated={(binderId) => {
          setOpenedId(binderId)
          void selectActiveBinder(binderId)
        }}
      />
    </section>
  )
}

function FolderSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4" aria-hidden="true">
      <div className="h-32 animate-pulse rounded-xl bg-subtle" />
      <div className="mt-3 h-6 w-2/3 animate-pulse rounded bg-line" />
      <div className="mt-3 h-8 w-1/2 animate-pulse rounded bg-line" />
      <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-line" />
    </div>
  )
}

function FolderCard({
  binder,
  active,
  preview,
  copied,
  onOpen,
  onActivate,
  onShare,
  onDelete,
}: {
  binder: BinderRow
  active: boolean
  preview: FolderPreview | undefined
  copied: boolean
  onOpen: () => void
  onActivate: () => void
  onShare: () => void
  onDelete: () => Promise<void>
}) {
  const money = useFormatMoney()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = preview?.ready === true
  const thumbs = preview?.thumbs ?? []

  return (
    <article className="flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent-text">
      <button type="button" onClick={onOpen} className="group text-left">
        <div className="flex h-32 items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-subtle p-3 sm:h-36">
          {!ready ? (
            <div className="h-full w-full animate-pulse rounded-lg bg-line/60" />
          ) : thumbs.length === 0 ? (
            <div className="grid h-full w-full place-items-center">
              <FolderOpen size={28} className="text-muted" aria-hidden="true" />
            </div>
          ) : (
            thumbs.map((thumb) => (
              <CardImage
                key={thumb.cardId}
                src={thumb.imageUrl}
                fallbackSrc={thumb.imageUrl}
                lang={thumb.language === 'EN' || thumb.language === 'JP' || thumb.language === 'ES-LATAM' ? thumb.language : 'ES-LATAM'}
                name={thumb.name}
                number={thumb.number}
                className="aspect-[63/88] h-full w-auto max-w-[calc((100%-1.875rem)/4)] rounded-md object-cover shadow-sm transition-transform group-hover:scale-[1.03]"
              />
            ))
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate font-display text-lg leading-none font-semibold tracking-tight">{binder.name}</h2>
          {binder.is_public ? (
            <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-muted">Pública</span>
          ) : null}
          {active ? (
            <span className="rounded-full border border-lime/40 bg-lime/15 px-2 py-0.5 text-[10px] font-semibold text-accent-text">
              Activa
            </span>
          ) : null}
        </div>
        {ready && preview ? (
          <>
            <p className="mt-3 font-display text-2xl leading-none font-bold tracking-tight tabular-nums">{money(preview.value)}</p>
            <p className="mt-1.5 text-sm text-muted tabular-nums">{copiesLabel(preview.quantity)}</p>
          </>
        ) : (
          <>
            <div className="mt-3 h-8 w-1/2 animate-pulse rounded bg-line" />
            <div className="mt-2 h-4 w-1/3 animate-pulse rounded bg-line" />
          </>
        )}
      </button>
      <div className="mt-4 flex items-center gap-2">
        {active ? null : (
          <button
            type="button"
            onClick={onActivate}
            aria-label="Marcar como activa"
            title="Marcar como activa"
            className="grid h-9 w-9 place-items-center rounded-full border border-line text-paper hover:bg-subtle"
          >
            <Check size={16} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onShare}
          aria-label={copied ? 'Link copiado' : 'Compartir'}
          title={copied ? 'Link copiado' : 'Compartir'}
          className="grid h-9 w-9 place-items-center rounded-full border border-line text-paper hover:bg-subtle"
        >
          <Share2 size={16} aria-hidden="true" />
        </button>
        {confirming ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              setError(null)
              void onDelete()
                .catch((reason: unknown) => {
                  setError(reason instanceof Error ? reason.message : 'No pude eliminar la carpeta.')
                })
                .finally(() => setBusy(false))
            }}
            className="min-h-9 rounded-full border border-alert px-3 py-1.5 text-xs text-alert"
          >
            Confirmar
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label="Eliminar"
            title="Eliminar"
            className="grid h-9 w-9 place-items-center rounded-full border border-line text-paper hover:bg-subtle"
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {error ? <p className="mt-2 font-mono text-xs text-alert">{error}</p> : null}
    </article>
  )
}

function mergeFolderPreviews(
  current: Map<string, FolderPreview> | null,
  incoming: Map<string, FolderPreview>,
): Map<string, FolderPreview> {
  if (!current) return incoming
  const merged = new Map(incoming)
  for (const [id, preview] of current) {
    const next = merged.get(id)
    if (preview.ready && next && !next.ready) merged.set(id, preview)
  }
  return merged
}

function previewFromLines(
  cards: FolderPreview['cards'],
  lines: ReturnType<typeof priceBinderCards>,
  ready: boolean,
): FolderPreview {
  const ranked = [...lines].sort((left, right) => (right.intercambio ?? 0) * right.quantity - (left.intercambio ?? 0) * left.quantity)
  const pictured = ranked.filter((line) => Boolean(line.imageUrl))
  const rest = ranked.filter((line) => !line.imageUrl)
  const seen = new Set<string>()
  const thumbs: FolderPreview['thumbs'] = []
  for (const line of [...pictured, ...rest]) {
    if (seen.has(line.cardId)) continue
    seen.add(line.cardId)
    thumbs.push({
      cardId: line.cardId,
      name: line.name,
      imageUrl: line.imageUrl,
      number: line.numberLabel,
      language: line.language,
    })
    if (thumbs.length === 4) break
  }
  const totals = sumBinderLines(lines)
  return {
    cards,
    quantity: totals.quantity,
    value: totals.intercambio,
    ready,
    thumbs,
  }
}

async function loadFolderPreviews(
  binders: BinderRow[],
  onPartial: (previews: Map<string, FolderPreview>) => void,
): Promise<Map<string, FolderPreview>> {
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  const byBinder = new Map<string, FolderPreview['cards']>()
  for (const card of cards) {
    const list = byBinder.get(card.binder_id) ?? []
    list.push(card)
    byBinder.set(card.binder_id, list)
  }

  const cardIds = [...new Set(cards.map((card) => card.card_id))]
  let state = await loadBinderQuoteState(cardIds)
  const first = new Map<string, FolderPreview>()
  for (const binder of binders) {
    const rows = byBinder.get(binder.id) ?? []
    const lines = priceBinderCards(rows, state)
    first.set(binder.id, previewFromLines(rows, lines, rows.length === 0))
  }

  const needsRefresh = cards.some((card) =>
    needsPrice(card, state.cache.get(card.card_id), state.variants.get(card.card_id) ?? []),
  )
  if (!needsRefresh) {
    for (const [id, preview] of first) first.set(id, { ...preview, ready: true })
  }
  onPartial(first)
  if (needsRefresh) {
    state = await refreshMissingBinderPrices(cards, state)
  }

  const done = new Map<string, FolderPreview>()
  for (const binder of binders) {
    const rows = byBinder.get(binder.id) ?? []
    done.set(binder.id, previewFromLines(rows, priceBinderCards(rows, state), true))
  }
  return done
}

function OpenedBinder({
  binder,
  folders,
  cards,
  cardsReady,
  onOpenCard,
  onBack,
  onShare,
  onRenamed,
  onDeleted,
}: {
  binder: BinderRow
  /** Las demás carpetas, para mover cartas. */
  folders: BinderRow[]
  cards: ReturnType<typeof useActiveBinder>['cards']
  cardsReady: boolean
  onOpenCard?: (preview: CardPreview) => void
  onBack: () => void
  onShare: () => void
  onRenamed: (name: string) => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { lines, totals, loading, refreshing, error, fx } = useBinderQuotes(cards)
  const [actionError, setActionError] = useState<string | null>(null)
  const priced = lines.some((line) => line.intercambio != null)
  const ready = cardsReady && !loading && !(refreshing && !priced && cards.length > 0)

  useEffect(() => {
    if (!ready || refreshing) return
    const ranked = [...lines].sort((left, right) => (right.intercambio ?? 0) * right.quantity - (left.intercambio ?? 0) * left.quantity)
    const pictured = ranked.filter((line) => Boolean(line.imageUrl))
    const rest = ranked.filter((line) => !line.imageUrl)
    const seen = new Set<string>()
    const thumbs: { cardId: string; name: string; imageUrl: string | null; number: string; language?: string | null }[] = []
    for (const line of [...pictured, ...rest]) {
      if (seen.has(line.cardId)) continue
      seen.add(line.cardId)
      thumbs.push({
        cardId: line.cardId,
        name: line.name,
        imageUrl: line.imageUrl,
        number: line.numberLabel,
        language: line.language,
      })
      if (thumbs.length === 4) break
    }
    patchFolderPreview(binder.id, {
      quantity: totals.quantity,
      value: totals.intercambio,
      ready: true,
      thumbs,
    })
  }, [binder.id, ready, refreshing, totals.intercambio, totals.quantity])

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 py-3">
        <button type="button" onClick={onBack} className="min-h-9 rounded-full border border-line px-3 py-1 text-sm">
          ← Volver
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-2xl leading-none tracking-tight md:text-3xl">{binder.name}</h2>
      </div>
      <BinderVisibility binder={binder} onShare={onShare} />
      {actionError ? <p className="py-3 font-mono text-xs text-alert">{actionError}</p> : null}
      {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {!ready ? (
        <div className="grid gap-3 py-3" aria-hidden="true">
          <div className="h-10 w-1/2 animate-pulse rounded bg-line" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-20 animate-pulse rounded-2xl bg-subtle" />
            <div className="h-20 animate-pulse rounded-2xl bg-subtle" />
          </div>
        </div>
      ) : null}
      {ready ? (
        <BinderPortfolio
          lines={lines}
          totals={totals}
          editable
          refreshing={refreshing}
          fx={fx}
          onOpenCard={onOpenCard}
          onRename={onRenamed}
          onDelete={onDeleted}
          onQuantity={async (id, quantity) => {
            try {
              await changeCardQuantity(id, quantity)
            } catch (reason: unknown) {
              setActionError(reason instanceof Error ? reason.message : 'No pude cambiar la cantidad.')
            }
          }}
          onSave={async (id, patch) => {
            await saveBinderCard(id, patch)
          }}
          folders={folders}
          onMove={moveBinderCard}
          onRemove={(id) => changeCardQuantity(id, 0)}
        />
      ) : null}
    </div>
  )
}
