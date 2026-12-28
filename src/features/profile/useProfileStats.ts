import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getSnapshot, useActiveBinder, whenSaved } from '../../context/activeBinder'
import { loadBinderQuoteState, refreshMissingBinderPrices } from '../binders/binderPricing'
import {
  loadProfileData,
  summarizeProfile,
  unquotedCards,
  withOpenBinder,
  withQuotes,
  type ProfileData,
  type ProfileStats,
} from './profileStats'

/**
 * Resumen de la colección. Sigue a la carpeta activa aunque Perfil esté oculto, así un cambio hecho en
 * Carpetas o Explorar ya está al entrar. Al volver a la pestaña, o si cambian las carpetas, se lee todo otra vez.
 */
export function useProfileStats(userId: string | null, visible: boolean): { stats: ProfileStats | null; error: string | null } {
  const { binders, bindersReady, activeId, cards, cardsReady, cardsFailed } = useActiveBinder()
  const [data, setData] = useState<ProfileData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const readFor = useRef(binders)

  useEffect(() => {
    setData(null)
    setError(null)
  }, [userId])

  useEffect(() => {
    if (!userId || !bindersReady) return
    if (!visible && readFor.current === binders) return
    readFor.current = binders
    let live = true
    void (async () => {
      try {
        await whenSaved()
        if (!live) return
        const before = getSnapshot().cards
        await loadProfileData((next) => {
          if (!live) return
          const now = getSnapshot()
          // Si la carpeta cambió durante la lectura, lo que está en pantalla es más nuevo.
          setData(now.cards === before ? next : withOpenBinder(next, now))
          setError(null)
        })
      } catch (reason: unknown) {
        if (live) setError(friendlyError(reason, 'No pude calcular tu colección.'))
      }
    })()
    return () => {
      live = false
    }
  }, [userId, visible, binders, bindersReady])

  useEffect(() => {
    if (!bindersReady || !cardsReady) return
    setData((current) => current && withOpenBinder(current, { binders, activeId, cards, cardsReady, cardsFailed }))
  }, [binders, bindersReady, activeId, cards, cardsReady, cardsFailed])

  const unquoted = useMemo(() => (data ? unquotedCards(data) : []), [data])
  const unquotedKey = [...new Set(unquoted.map((card) => card.card_id))].join('\n')
  const unquotedRef = useRef(unquoted)
  unquotedRef.current = unquoted

  useEffect(() => {
    if (!unquotedKey) return
    const ids = unquotedKey.split('\n')
    const rows = unquotedRef.current
    let live = true
    void (async () => {
      const quotes = await loadBinderQuoteState(ids)
      if (!live) return
      setData((current) => current && withQuotes(current, quotes))
      const complete = await refreshMissingBinderPrices(rows, quotes)
      if (live) setData((current) => current && withQuotes(current, complete, ids))
    })().catch(() => {
      // Sin red, el precio llega con la siguiente lectura completa.
    })
    return () => {
      live = false
    }
  }, [unquotedKey])

  const stats = useMemo(() => (data ? summarizeProfile(data) : null), [data])
  return { stats, error }
}
