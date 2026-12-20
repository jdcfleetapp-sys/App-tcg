import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { calculateCardPrices } from '../../engine/priceEngine'
import {
  changeCardQuantity,
  removeActiveBinder,
  renameActiveBinder,
  saveBinderCard,
  selectActiveBinder,
  useActiveBinder,
} from '../../context/activeBinder'
import { useFormatMoney } from '../../context/PreferencesContext'
import { parseStoredVariants } from '../../services/cardVariants'
import {
  binderShareUrl,
  FREE_BINDER_LIMIT,
  listBinderCardsForBinders,
  loadPriceCache,
  type BinderCardRow,
  type BinderRow,
  type CachePrice,
} from '../../services/binders'
import { CardImage } from '../search/CardImage'
import { BinderPortfolio } from './BinderBody'
import { hydrateBinderCatalog, isRawCardLabel, type CatalogIdentity } from './binderCatalog'
import { CreateBinderModal } from './CreateBinderModal'
import { useBinderQuotes } from './useBinderQuotes'

type FolderPreview = {
  cards: BinderCardRow[]
  quantity: number
  value: number
  thumbs: { cardId: string; name: string; imageUrl: string | null; number: string }[]
}

export function BindersPanel({
  session,
  onSignIn,
}: {
  session: Session | null
  onSignIn: () => void
}) {
  const store = useActiveBinder()
  const [openedId, setOpenedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [previews, setPreviews] = useState<Map<string, FolderPreview>>(new Map())
  const opened = store.binders.find((binder) => binder.id === openedId) ?? null
  const atCap = store.binders.length >= FREE_BINDER_LIMIT
  const binderKey = store.binders.map((binder) => binder.id).join('|')

  useEffect(() => {
    if (openedId || store.binders.length === 0) return
    let active = true
    void loadFolderPreviews(store.binders)
      .then((next) => {
        if (active) setPreviews(next)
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

  if (!session) {
    return (
      <section className="py-6" aria-label="Carpetas">
        <p className="text-sm text-paper">Inicia sesión con Google para crear carpetas y compartirlas.</p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-4 rounded-full bg-lime px-4 py-3 font-display text-lg tracking-wide text-accent-fg"
        >
          Iniciar sesión con Google
        </button>
      </section>
    )
  }

  return (
    <section aria-label="Carpetas">
      {error || store.error ? <p className="py-3 font-mono text-xs text-alert">{error || store.error}</p> : null}
      {opened ? (
        <OpenedBinder
          binder={opened}
          cardsReady={store.activeId === opened.id && store.cardsReady}
          cards={store.activeId === opened.id ? store.cards : []}
          copied={copiedId === opened.id}
          onBack={() => {
            setCopiedId(null)
            setOpenedId(null)
          }}
          onCopy={() => void copy(opened)}
          onRenamed={async (next) => {
            await renameActiveBinder(opened.id, next)
          }}
          onDeleted={async () => {
            await removeActiveBinder(opened.id)
            setOpenedId(null)
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p className="font-mono text-xs text-muted tabular-nums">
              {store.binders.length} / {FREE_BINDER_LIMIT} carpetas
            </p>
            <button
              type="button"
              disabled={atCap}
              onClick={() => setCreating(true)}
              className="rounded-full bg-lime px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50"
            >
              + Nueva carpeta
            </button>
          </div>
          {atCap ? (
            <p className="mb-4 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-muted">
              Llegaste al máximo de {FREE_BINDER_LIMIT} carpetas en la cuenta gratuita.
            </p>
          ) : null}
          {!store.bindersReady ? <p className="py-3 font-mono text-xs text-muted">Cargando carpetas…</p> : null}
          {store.bindersReady && store.binders.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center">
              <p className="text-sm text-muted">Aún no tienes carpetas. Crea una vacía o desde un set.</p>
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
                  onShare={() => void copy(binder)}
                  onDelete={async () => {
                    await removeActiveBinder(binder.id)
                  }}
                />
              </li>
            ))}
          </ul>
        </>
      )}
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
  const thumbs = preview?.thumbs ?? []

  return (
    <article className="flex h-full flex-col rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-accent-text">
      <button type="button" onClick={onOpen} className="text-left">
        <div className="grid h-28 grid-cols-4 gap-1 overflow-hidden rounded-xl bg-subtle p-2">
          {thumbs.length === 0 ? (
            <div className="col-span-4 grid place-items-center text-xs text-muted">Sin cartas</div>
          ) : (
            thumbs.map((thumb) => (
              <CardImage
                key={thumb.cardId}
                src={thumb.imageUrl}
                fallbackSrc={null}
                name={thumb.name}
                number={thumb.number}
                className="h-24 w-full object-contain"
              />
            ))
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate font-display text-xl leading-none tracking-tight">{binder.name}</h2>
          {active ? (
            <span className="rounded-full bg-lime px-2 py-0.5 text-[10px] font-semibold text-accent-fg">Activa</span>
          ) : null}
          <span className="rounded-full border border-line px-2 py-0.5 text-[10px] text-muted">
            {binder.is_public ? 'Pública' : 'Privada'}
          </span>
        </div>
        <p className="mt-3 text-2xl font-bold tabular-nums tracking-tight">{money(preview?.value ?? 0)}</p>
        <p className="mt-1 text-sm text-muted tabular-nums">{preview?.quantity ?? 0} cartas</p>
      </button>
      <div className="mt-4 flex flex-wrap gap-2">
        {active ? null : (
          <button type="button" onClick={onActivate} className="rounded-full border border-line px-3 py-1.5 text-xs">
            Marcar como activa
          </button>
        )}
        <button type="button" onClick={onShare} className="rounded-full border border-line px-3 py-1.5 text-xs">
          {copied ? 'Link copiado' : 'Compartir'}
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
            className="rounded-full border border-alert px-3 py-1.5 text-xs text-alert"
          >
            Confirmar
          </button>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="rounded-full border border-line px-3 py-1.5 text-xs">
            Eliminar
          </button>
        )}
      </div>
      {error ? <p className="mt-2 font-mono text-xs text-alert">{error}</p> : null}
    </article>
  )
}

async function loadFolderPreviews(binders: BinderRow[]): Promise<Map<string, FolderPreview>> {
  const cards = await listBinderCardsForBinders(binders.map((binder) => binder.id))
  const cardIds = [...new Set(cards.map((card) => card.card_id))]
  let cache = await loadPriceCache(cardIds)
  const hydrated = await hydrateBinderCatalog(cardIds)
  if (hydrated.size > 0) cache = await loadPriceCache(cardIds)

  const byBinder = new Map<string, BinderCardRow[]>()
  for (const card of cards) {
    const list = byBinder.get(card.binder_id) ?? []
    list.push(card)
    byBinder.set(card.binder_id, list)
  }

  const previews = new Map<string, FolderPreview>()
  for (const binder of binders) {
    const rows = byBinder.get(binder.id) ?? []
    const ranked = rows
      .map((card) => ({ card, value: lineValue(card, cache.get(card.card_id)) }))
      .sort((left, right) => right.value - left.value)
    const seen = new Set<string>()
    const thumbs: FolderPreview['thumbs'] = []
    for (const item of ranked) {
      if (seen.has(item.card.card_id)) continue
      seen.add(item.card.card_id)
      const row = cache.get(item.card.card_id)
      const identity = hydrated.get(item.card.card_id)
      thumbs.push({
        cardId: item.card.card_id,
        name: previewName(item.card.card_id, row, identity),
        imageUrl: identity?.imageUrl || row?.image_url || null,
        number: identity?.localId || row?.local_id || '',
      })
      if (thumbs.length === 4) break
    }
    previews.set(binder.id, {
      cards: rows,
      quantity: rows.reduce((sum, card) => sum + card.quantity, 0),
      value: ranked.reduce((sum, item) => sum + item.value, 0),
      thumbs,
    })
  }
  return previews
}

function lineValue(card: BinderCardRow, cache: CachePrice | undefined): number {
  const variants = parseStoredVariants(cache?.variants_pricing)?.variants ?? []
  const match =
    variants.find((item) => item.id === card.variant) ??
    variants.find((item) => item.id === 'normal') ??
    variants[0]
  const quote = calculateCardPrices({
    tcgUsd: match?.tcgUsd ?? cache?.tcg_usd ?? null,
    cmEur: match?.cmEur ?? cache?.cm_eur ?? null,
    rarity: cache?.rarity ?? '',
    condition: card.condition === 'LP' || card.condition === 'MP' || card.condition === 'HP' || card.condition === 'DMG' ? card.condition : 'NM',
    language: card.language === 'EN' ? 'EN' : 'ES-LATAM',
  })
  return (quote.intercambio ?? 0) * card.quantity
}

function previewName(cardId: string, cache: CachePrice | undefined, identity: CatalogIdentity | undefined): string {
  const name = identity?.nameEs || cache?.name_es || identity?.nameEn || cache?.name_en
  if (name && !isRawCardLabel(name, cardId)) return name
  return 'Carta'
}

function OpenedBinder({
  binder,
  cards,
  cardsReady,
  copied,
  onBack,
  onCopy,
  onRenamed,
  onDeleted,
}: {
  binder: BinderRow
  cards: ReturnType<typeof useActiveBinder>['cards']
  cardsReady: boolean
  copied: boolean
  onBack: () => void
  onCopy: () => void
  onRenamed: (name: string) => Promise<void>
  onDeleted: () => Promise<void>
}) {
  const { lines, totals, loading, refreshing, error, fx } = useBinderQuotes(cards)
  const [actionError, setActionError] = useState<string | null>(null)
  const ready = cardsReady && !loading

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 py-3">
        <button type="button" onClick={onBack} className="rounded-full border border-line px-3 py-1 text-sm">
          ← Volver
        </button>
        <h2 className="min-w-0 flex-1 truncate font-display text-3xl leading-none tracking-tight">{binder.name}</h2>
      </div>
      {actionError ? <p className="py-3 font-mono text-xs text-alert">{actionError}</p> : null}
      {error ? <p className="py-3 font-mono text-xs text-alert">{error}</p> : null}
      {!ready ? <p className="py-3 font-mono text-xs text-muted">Abriendo carpeta…</p> : null}
      {ready ? (
        <BinderPortfolio
          lines={lines}
          totals={totals}
          editable
          copied={copied}
          refreshing={refreshing}
          usdToMxn={fx.usdToMxn}
          onCopy={onCopy}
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
        />
      ) : null}
    </div>
  )
}
