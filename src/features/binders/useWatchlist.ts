import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useCallback, useEffect, useState } from 'react'
import { listWatchedCardIds, onWatchlistChange } from '../../services/watchlist'

/** Cartas seguidas de la cuenta. Se vuelve a leer cuando otra pantalla agrega o quita una. */
export function useWatchlist() {
  const [cardIds, setCardIds] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt((value) => value + 1), [])

  useEffect(() => onWatchlistChange(reload), [reload])

  useEffect(() => {
    let live = true
    setError(null)
    void listWatchedCardIds()
      .then((next) => {
        if (live) setCardIds(next)
      })
      .catch((reason: unknown) => {
        if (live) setError(friendlyError(reason, 'No pude cargar tu Watchlist.'))
      })
    return () => {
      live = false
    }
  }, [attempt])

  return { cardIds, error, reload }
}
