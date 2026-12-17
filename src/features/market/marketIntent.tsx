import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { CreateListingModal } from './CreateListingModal'
import type { ListingSeed, MarketCardFilter } from './types'

type MarketIntentValue = {
  filter: MarketCardFilter | null
  clearFilter: () => void
  requestBrowse: (filter: MarketCardFilter) => void
  openPublish: (seed: ListingSeed) => void
  revision: number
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

  const requestBrowse = useCallback(
    (next: MarketCardFilter) => {
      setFilter(next)
      onBrowse()
    },
    [onBrowse],
  )

  const clearFilter = useCallback(() => setFilter(null), [])

  const openPublish = useCallback((next: ListingSeed) => setSeed(next), [])

  const value = useMemo<MarketIntentValue>(
    () => ({ filter, clearFilter, requestBrowse, openPublish, revision }),
    [filter, clearFilter, requestBrowse, openPublish, revision],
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
