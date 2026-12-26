import { isJapaneseCardId } from '@kardexia/shared/catalog/cardLanguage'
import { FALLBACK_FX, lineFrom } from '@kardexia/shared/collection/binderPricing'
import { loadPriceCache, type BinderCardRow } from '@kardexia/shared/collection/binders'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { loadMonthDeltas } from '@kardexia/shared/pricing/priceHistory'
import { isNotableChange } from '@kardexia/shared/pricing/priceChange'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable } from 'react-native'
import { useAuth } from '../auth/AuthProvider'
import { SignInPrompt } from '../components/SignInPrompt'
import { Body, Card, Notice, Screen, Title } from '../components/ui'
import { listWatchedCardIds } from '../market/api'
import { useMoney, usePreferences } from '../prefs/preferences'

function watchedRow(cardId: string, language: 'ES-LATAM' | 'EN'): BinderCardRow {
  return {
    id: cardId,
    binder_id: '',
    card_id: cardId,
    language: isJapaneseCardId(cardId) ? 'JP' : language,
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
    price_paid_mxn: null,
    grading_company: null,
    grade: null,
    cert_number: null,
    graded_value_mxn: null,
  }
}

export default function WatchlistScreen() {
  const { session } = useAuth()
  const prefs = usePreferences()
  const money = useMoney()
  const router = useRouter()
  const [rows, setRows] = useState<{ id: string; name: string; price: number | null; delta: string }[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    let live = true
    void (async () => {
      try {
        const ids = await listWatchedCardIds()
        const cards = ids.map((id) => watchedRow(id, prefs.cardLang))
        const cache = await loadPriceCache(ids)
        const fx = await getFxRates().catch(() => FALLBACK_FX)
        const deltas = await loadMonthDeltas(
          cards.map((card) => ({
            cardId: card.card_id,
            variant: card.variant,
            language: card.language === 'EN' || card.language === 'JP' ? card.language : 'ES-LATAM',
          })),
        ).catch(() => new Map())
        const next = cards.map((card) => {
          const line = lineFrom(card, cache.get(card.card_id), undefined, undefined, fx)
          const change = deltas.get(card.card_id)
          const delta = change && isNotableChange(change) ? `${change.deltaPct > 0 ? '+' : ''}${Math.round(change.deltaPct)}% 30d` : 'Sin cambio relevante en 30 días'
          return { id: card.card_id, name: line.name, price: line.intercambio, delta }
        })
        if (live) setRows(next)
      } catch (reason) {
        if (live) {
          setRows([])
          setError(reason instanceof Error ? reason.message : 'No pude cargar tu Watchlist.')
        }
      }
    })()
    return () => {
      live = false
    }
  }, [session, prefs.cardLang])

  if (!session) {
    return (
      <Screen>
        <Title>Watchlist</Title>
        <SignInPrompt lead="Entra para ver las cartas que sigues." />
      </Screen>
    )
  }

  return (
    <Screen>
      <Title>Watchlist</Title>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {rows == null ? <Body muted>Cargando…</Body> : null}
      {rows?.length === 0 ? <Body muted>Todavía no sigues ninguna carta.</Body> : null}
      {(rows ?? []).map((row) => (
        <Pressable key={row.id} onPress={() => router.push(`/carta/${row.id}`)}>
          <Card>
            <Body>{row.name}</Body>
            <Body muted>{`${row.price == null ? 'Sin precio' : money(row.price)} · ${row.delta}`}</Body>
          </Card>
        </Pressable>
      ))}
    </Screen>
  )
}
