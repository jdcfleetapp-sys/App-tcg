import { Bookmark, FolderPlus, X } from 'lucide-react'
import { plural } from '../../lib/plural'
import { useEffect, useMemo, useState } from 'react'
import { reloadActiveBinder, useActiveBinder } from '../../context/activeBinder'
import { useFormatMoney, usePreferences } from '../../context/PreferencesContext'
import { SECONDARY_BUTTON } from '../../lib/formStyles'
import { listCardOffers, type CardOffer } from '../../services/market'
import { loadMonthDeltas, type PriceDelta } from '../../services/priceHistory'
import { useCardVariants } from '../../services/variantPrices'
import { removeCardWatch } from '../../services/watchlist'
import { useMarketIntent } from '../market'
import { CardImage } from '../search/CardImage'
import type { CardPreview } from '../search/cardPreview'
import { PriceDeltaPill } from '../search/PriceDeltaPill'
import { isNotableChange } from '../../lib/priceChange'
import { AddToBinderDialog } from './AddToBinderDialog'
import { useBinderQuotes, type PricedBinderLine } from './useBinderQuotes'
import { watchedCardRow } from './watchlistCards'

const NO_OFFERS: ReadonlyMap<string, CardOffer> = new Map()

/** Cartas en seguimiento, con su precio de referencia y si una tienda las vende en Mercado. */
export function WatchlistPanel({
  cardIds,
  error,
  onRetry,
  onOpenCard,
}: {
  /** null mientras carga. */
  cardIds: string[] | null
  error: string | null
  onRetry: () => void
  onOpenCard?: (preview: CardPreview) => void
}) {
  const { cardLang, country, marketEnabled } = usePreferences()
  const { session } = useActiveBinder()
  const { requestBrowse, revision } = useMarketIntent()
  const userId = session?.user.id ?? null
  const ids = (cardIds ?? []).join('\n')
  const rows = useMemo(() => (ids ? ids.split('\n').map((id) => watchedCardRow(id, cardLang)) : []), [ids, cardLang])
  const { lines, loading, refreshing, error: priceError } = useBinderQuotes(rows)
  const [deltas, setDeltas] = useState<ReadonlyMap<string, PriceDelta> | null>(null)
  const [offers, setOffers] = useState(NO_OFFERS)
  const [adding, setAdding] = useState<PricedBinderLine | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const historyKey = lines.map((line) => `${line.cardId}|${line.variant}|${line.language}`).join('\n')

  useEffect(() => {
    if (loading || !historyKey) return
    let live = true
    void loadMonthDeltas(lines.map(({ cardId, variant, language }) => ({ cardId, variant, language })))
      .then((next) => {
        if (live) setDeltas(next)
      })
      .catch(() => {
        if (live) setDeltas(null)
      })
    return () => {
      live = false
    }
    // `lines` se rehace con cada precio; el historial solo depende de carta, variante e idioma.
  }, [historyKey, loading])

  useEffect(() => {
    if (!marketEnabled || !userId || !ids) {
      setOffers(NO_OFFERS)
      return
    }
    let live = true
    void listCardOffers(ids.split('\n'), country, userId)
      .then((next) => {
        if (live) setOffers(next)
      })
      .catch(() => {
        // Sin Mercado la lista sigue sirviendo: solo no aparece el aviso.
        if (live) setOffers(NO_OFFERS)
      })
    return () => {
      live = false
    }
  }, [ids, country, marketEnabled, userId, revision])

  async function remove(line: PricedBinderLine) {
    setActionError(null)
    setNotice(null)
    try {
      await removeCardWatch(line.cardId)
      setNotice(`${line.name} ya no está en tu Watchlist.`)
    } catch {
      setActionError(`No pude quitar ${line.name}. Intenta otra vez.`)
    }
  }

  if (cardIds == null) {
    return error ? (
      <div className="py-10 text-center">
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
        <button type="button" onClick={onRetry} className={`mt-4 ${SECONDARY_BUTTON}`}>
          Reintentar
        </button>
      </div>
    ) : (
      <WatchlistSkeleton />
    )
  }

  return (
    <div className="py-4">
      {notice ? (
        <p role="status" className="mb-3 text-sm text-muted">
          {notice}
        </p>
      ) : null}
      {actionError || priceError || error ? (
        <p role="alert" className="mb-3 text-sm text-alert">
          {actionError ?? priceError ?? error}
        </p>
      ) : null}
      {cardIds.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface px-4 py-10 text-center">
          <Bookmark size={24} aria-hidden="true" className="mx-auto text-muted" />
          <p className="mt-3 font-display text-lg font-semibold tracking-tight text-paper">Todavía no sigues ninguna carta</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Abre una carta desde Explorar o Expansiones y toca Watchlist. Aquí verás su precio, cómo cambió en 30 días y si una tienda
            la tiene en Mercado.
          </p>
        </div>
      ) : loading ? (
        <WatchlistSkeleton />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lines.map((line) => (
            <li key={line.cardId} className="min-w-0">
              <WatchedCard
                line={line}
                pricing={refreshing}
                delta={deltas?.get(line.cardId) ?? null}
                deltasReady={deltas != null}
                offer={offers.get(line.cardId) ?? null}
                onOpen={() =>
                  onOpenCard?.({
                    id: line.cardId,
                    name: line.name,
                    imageUrl: line.imageUrl,
                    imageFallbackUrl: null,
                    setName: line.setName,
                    numberLabel: line.numberLabel,
                    rarity: null,
                    priceMxn: line.intercambio,
                    variantId: line.variant,
                    language: line.language,
                  })
                }
                onMarket={() => requestBrowse({ cardId: line.cardId, name: line.name })}
                onAdd={() => {
                  setNotice(null)
                  setAdding(line)
                }}
                onRemove={() => remove(line)}
              />
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <AddWatchedCard
          line={adding}
          onClose={() => setAdding(null)}
          onSaved={(binderName) => {
            setNotice(`${adding.name} se guardó en ${binderName}.`)
            void reloadActiveBinder()
          }}
        />
      ) : null}
    </div>
  )
}

function WatchedCard({
  line,
  pricing,
  delta,
  deltasReady,
  offer,
  onOpen,
  onMarket,
  onAdd,
  onRemove,
}: {
  line: PricedBinderLine
  /** Se está buscando el precio de las cartas que no lo tenían. */
  pricing: boolean
  delta: PriceDelta | null
  deltasReady: boolean
  offer: CardOffer | null
  onOpen: () => void
  onMarket: () => void
  onAdd: () => void
  onRemove: () => Promise<void>
}) {
  const money = useFormatMoney()
  const [busy, setBusy] = useState(false)
  const icon =
    'relative z-10 grid h-9 w-9 place-items-center rounded-full border border-line text-paper transition-colors hover:border-accent-text hover:text-accent-text disabled:opacity-50'

  return (
    <article className="relative flex h-full gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-accent-text">
      <CardImage
        src={line.imageUrl}
        fallbackSrc={line.imageUrl}
        lang={line.language}
        name={line.name}
        number={line.numberLabel}
        compact
        className="aspect-[63/88] h-32 w-auto shrink-0 self-start rounded-lg object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="line-clamp-2 font-display text-base leading-tight font-semibold tracking-tight text-paper">
          <button type="button" onClick={onOpen} className="text-left after:absolute after:inset-0 after:rounded-xl">
            {line.name}
          </button>
        </h3>
        <p className="mt-0.5 truncate text-xs text-muted">
          {[line.setName, line.numberLabel, line.language].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-2 font-display text-xl leading-none font-semibold text-paper tabular-nums">
          {line.intercambio != null ? money(line.intercambio) : pricing ? 'Buscando precio…' : 'Sin precio'}
        </p>
        {delta && isNotableChange(delta) ? (
          <PriceDeltaPill delta={delta} money={money} days={30} />
        ) : deltasReady ? (
          <p className="mt-2 text-xs text-muted">{delta ? 'Sin cambio relevante en 30 días' : 'Aún sin historial de 30 días'}</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
          {offer ? (
            <button
              type="button"
              onClick={onMarket}
              title={plural(offer.count, 'publicación', 'publicaciones')}
              className="group relative z-10 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-1 text-left text-xs text-accent-text"
            >
              <span className="rounded-full border border-accent-text px-2 py-0.5 font-semibold whitespace-nowrap transition-colors group-hover:bg-subtle">
                Disponible en Mercado
              </span>
              <span className="whitespace-nowrap tabular-nums group-hover:underline">
                {offer.count > 1 ? 'desde ' : ''}
                {money(offer.minPriceMxn)}
              </span>
            </button>
          ) : null}
          <span className="ml-auto flex gap-2">
            <button type="button" onClick={onAdd} aria-label={`Agregar ${line.name} a una carpeta`} title="Agregar a carpeta" className={icon}>
              <FolderPlus size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void onRemove().finally(() => setBusy(false))
              }}
              aria-label={`Quitar ${line.name} de Watchlist`}
              title="Quitar de Watchlist"
              className={icon}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </span>
        </div>
      </div>
    </article>
  )
}

function AddWatchedCard({ line, onClose, onSaved }: { line: PricedBinderLine; onClose: () => void; onSaved: (binderName: string) => void }) {
  const { session } = useActiveBinder()
  const known = useCardVariants(line.cardId)
  return (
    <AddToBinderDialog
      open
      session={session}
      onSignIn={onClose}
      onClose={onClose}
      onSaved={onSaved}
      cardId={line.cardId}
      cardName={line.name}
      variants={known?.variants ?? []}
      rarity={known?.rarity ?? ''}
      initialLanguage={line.language}
      initialCondition="NM"
      initialVariant={line.variant}
    />
  )
}

function WatchlistSkeleton() {
  return (
    <ul className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Cargando Watchlist">
      {Array.from({ length: 3 }, (_, index) => (
        <li key={index} className="flex gap-3 rounded-xl border border-line bg-surface p-3" aria-hidden="true">
          <div className="aspect-[63/88] h-32 animate-pulse rounded-lg bg-subtle" />
          <div className="flex-1">
            <div className="h-5 w-2/3 animate-pulse rounded bg-line" />
            <div className="mt-3 h-6 w-1/2 animate-pulse rounded bg-line" />
          </div>
        </li>
      ))}
    </ul>
  )
}
