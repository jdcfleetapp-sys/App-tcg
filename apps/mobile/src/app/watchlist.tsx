import { isJapaneseCardId } from '@kardexia/shared/catalog/cardLanguage'
import { FALLBACK_FX, lineFrom } from '@kardexia/shared/collection/binderPricing'
import { loadPriceCache, type BinderCardRow } from '@kardexia/shared/collection/binders'
import { formatMarketPrice } from '@kardexia/shared/pricing/currency'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { loadMonthDeltas } from '@kardexia/shared/pricing/priceHistory'
import { isNotableChange } from '@kardexia/shared/pricing/priceChange'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAuth } from '../auth/AuthProvider'
import { SignInPrompt } from '../components/SignInPrompt'
import { Body, Button, Card, Notice, Screen, Title } from '../components/ui'
import { listWatchedCardIds } from '../market/api'
import { usePreferences } from '../prefs/preferences'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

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
  const router = useRouter()
  const { colors } = useTheme()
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
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={[styles.bar, { borderBottomColor: colors.borderSubtle }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" hitSlop={10} onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, flex: 1 }]}>
          Watchlist
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {rows == null ? <Body muted>Cargando…</Body> : null}
        {rows?.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.bgSubtle }]}>
              <Ionicons name="eye-outline" size={28} color={colors.textSecondary} />
            </View>
            <Text style={[type.title, { color: colors.textPrimary, textAlign: 'center' }]}>Tu Watchlist está vacía</Text>
            <Text style={[type.body, { color: colors.textSecondary, textAlign: 'center' }]}>Agrega cartas desde su ficha para seguir su variación de 30 días.</Text>
            <Button label="Explorar cartas" onPress={() => router.replace('/')} />
          </View>
        ) : null}
        {(rows ?? []).map((row) => (
          <Pressable
            key={row.id}
            onPress={() =>
              router.push({
                pathname: '/carta/[id]',
                params: { id: row.id, name: row.name, price: row.price == null ? '' : String(row.price) },
              })
            }
          >
            <Card>
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[type.label, { color: colors.textPrimary }]}>{row.name}</Text>
                  <Text style={[type.caption, { color: colors.textSecondary }]}>{row.delta}</Text>
                </View>
                <Text style={[type.label, numeric, { color: colors.textPrimary }]}>{formatMarketPrice(row.price)}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  body: { flexGrow: 1, gap: space.md, padding: space.lg, paddingBottom: space.xxl },
  empty: { alignItems: 'center', borderRadius: radius.container, borderWidth: 1, gap: space.md, marginTop: space.xl, padding: space.xl },
  emptyIcon: { alignItems: 'center', borderRadius: radius.pill, height: 56, justifyContent: 'center', width: 56 },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
})
