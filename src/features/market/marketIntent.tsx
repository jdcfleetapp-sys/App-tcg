import { createContext, Suspense, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { canPublishListings, type ListingCategory } from '../../services/market'
import { draftFromSeed, type ListingDraft } from './listingDraft'
import { lazyPanel } from '../../lib/lazyPanel'
import type { ListingSeed, MarketCardFilter } from './types'

const ProductForm = lazyPanel(() => import('./ProductForm'), 'ProductForm')

type MarketIntentValue = {
  userId: string | null
  filter: MarketCardFilter | null
  clearFilter: () => void
  requestBrowse: (filter: MarketCardFilter) => void
  /** Publicar una carta desde su ficha o carpeta: al guardar lleva a Mercado. */
  openPublish: (seed: ListingSeed) => void
  /** Alta, edición o duplicado desde el panel de vendedor: al guardar se queda ahí. */
  openForm: (draft: ListingDraft) => void
  /** Sube con cada publicación guardada. */
  revision: number
  /** Categoría de lo último que se publicó desde una carta. */
  published: ListingCategory | null
  /** Vendedor verificado o admin. La base lo vuelve a comprobar al guardar. */
  canPublish: boolean
  /** Vuelve a consultar la verificación, por ejemplo tras una aprobación. */
  refreshSeller: () => void
}

const MarketIntentContext = createContext<MarketIntentValue | null>(null)

export function MarketIntentProvider({
  children,
  session,
  onBrowse,
}: {
  children: ReactNode
  session: Session | null
  onBrowse: () => void
}) {
  const [filter, setFilter] = useState<MarketCardFilter | null>(null)
  const [draft, setDraft] = useState<{ value: ListingDraft; browse: boolean } | null>(null)
  const [published, setPublished] = useState<ListingCategory | null>(null)
  const [revision, setRevision] = useState(0)
  const [verifiedId, setVerifiedId] = useState<string | null>(null)
  const [sellerTick, setSellerTick] = useState(0)
  const userId = session?.user.id ?? null
  const canPublish = userId != null && verifiedId === userId

  useEffect(() => {
    if (!userId) return
    let live = true
    void canPublishListings().then((verified) => {
      if (live) setVerifiedId(verified ? userId : null)
    })
    return () => {
      live = false
    }
  }, [userId, sellerTick])

  const refreshSeller = useCallback(() => setSellerTick((current) => current + 1), [])

  const requestBrowse = useCallback(
    (next: MarketCardFilter) => {
      setFilter(next)
      onBrowse()
    },
    [onBrowse],
  )

  const clearFilter = useCallback(() => setFilter(null), [])

  const openPublish = useCallback(
    (next: ListingSeed) => {
      if (canPublish) setDraft({ value: draftFromSeed(next), browse: true })
    },
    [canPublish],
  )

  const openForm = useCallback(
    (next: ListingDraft) => {
      if (canPublish) setDraft({ value: next, browse: false })
    },
    [canPublish],
  )
  const closeForm = useCallback(() => setDraft(null), [])

  const value = useMemo<MarketIntentValue>(
    () => ({ userId, filter, clearFilter, requestBrowse, openPublish, openForm, revision, published, canPublish, refreshSeller }),
    [userId, filter, clearFilter, requestBrowse, openPublish, openForm, revision, published, canPublish, refreshSeller],
  )

  return (
    <MarketIntentContext.Provider value={value}>
      {children}
      {draft && userId ? (
        <Suspense fallback={null}>
          <ProductForm
            userId={userId}
            draft={draft.value}
            onClose={closeForm}
            onSaved={(category) => {
              setDraft(null)
              setRevision((current) => current + 1)
              if (draft.browse) {
                setPublished(category)
                onBrowse()
              }
            }}
          />
        </Suspense>
      ) : null}
    </MarketIntentContext.Provider>
  )
}

export function useMarketIntent(): MarketIntentValue {
  const value = useContext(MarketIntentContext)
  if (!value) throw new Error('useMarketIntent debe usarse dentro de MarketIntentProvider.')
  return value
}
