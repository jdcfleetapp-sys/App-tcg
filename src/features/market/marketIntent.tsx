import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isAdminEmail } from '../../lib/admin'
import { isVerifiedSeller } from '../../services/market'
import { CreateListingModal } from './CreateListingModal'
import type { ListingSeed, MarketCardFilter } from './types'

type MarketIntentValue = {
  filter: MarketCardFilter | null
  clearFilter: () => void
  requestBrowse: (filter: MarketCardFilter) => void
  openPublish: (seed: ListingSeed) => void
  revision: number
  /** Vendedor verificado o admin. La base lo vuelve a comprobar al guardar. */
  canPublish: boolean
  /** Vuelve a consultar la verificación, por ejemplo tras una aprobación. */
  refreshSeller: () => void
}

const MarketIntentContext = createContext<MarketIntentValue | null>(null)

export function MarketIntentProvider({
  children,
  session,
  onSignIn,
  onBrowse,
}: {
  children: ReactNode
  session: Session | null
  onSignIn: () => void
  onBrowse: () => void
}) {
  const [filter, setFilter] = useState<MarketCardFilter | null>(null)
  const [seed, setSeed] = useState<ListingSeed | null>(null)
  const [revision, setRevision] = useState(0)
  const [verifiedId, setVerifiedId] = useState<string | null>(null)
  const [sellerTick, setSellerTick] = useState(0)
  const userId = session?.user.id ?? null
  const canPublish = Boolean(userId) && (isAdminEmail(session?.user.email) || verifiedId === userId)

  useEffect(() => {
    if (!userId) return
    let live = true
    void isVerifiedSeller(userId).then((verified) => {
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
      if (canPublish) setSeed(next)
    },
    [canPublish],
  )

  const value = useMemo<MarketIntentValue>(
    () => ({ filter, clearFilter, requestBrowse, openPublish, revision, canPublish, refreshSeller }),
    [filter, clearFilter, requestBrowse, openPublish, revision, canPublish, refreshSeller],
  )

  return (
    <MarketIntentContext.Provider value={value}>
      {children}
      {seed ? (
        <CreateListingModal
          seed={seed}
          session={session}
          onSignIn={onSignIn}
          onClose={() => setSeed(null)}
          onCreated={() => {
            setSeed(null)
            setRevision((current) => current + 1)
            onBrowse()
          }}
        />
      ) : null}
    </MarketIntentContext.Provider>
  )
}

export function useMarketIntent(): MarketIntentValue {
  const value = useContext(MarketIntentContext)
  if (!value) throw new Error('useMarketIntent debe usarse dentro de MarketIntentProvider.')
  return value
}
