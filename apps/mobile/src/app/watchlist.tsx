import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { isJapaneseCardId } from '@kardexia/shared/catalog/cardLanguage'
import { FALLBACK_FX, lineFrom, variantsFromCache } from '@kardexia/shared/collection/binderPricing'
import { loadPriceCache, type BinderCardRow } from '@kardexia/shared/collection/binders'
import { formatPercent } from '@kardexia/shared/pricing/currency'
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
import { BackLink, Card, EmptyState, LoadError, Screen, Title } from '../components/ui'
import { listWatchedCardIds } from '../market/api'
import { usePortfolioMoney, usePreferences } from '../prefs/preferences'
import { numeric, space, type } from '../theme/tokens'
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
  const [attempt, setAttempt] = useState(0)
  const money = usePortfolioMoney()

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
          const row = cache.get(card.card_id)
          // Con las variantes guardadas sale el mismo precio que en la ficha y en Carpetas.
          const line = lineFrom(card, row, undefined, variantsFromCache(row), fx)
          const change = deltas.get(card.card_id)
          const delta = change && isNotableChange(change) ? `${formatPercent(change.deltaPct)} en 30 días` : 'Sin cambio relevante en 30 días'
          return { id: card.card_id, name: line.name, price: line.intercambio, delta }
        })
        if (!live) return
        setError(null)
        setRows(next)
      } catch (reason) {
        if (live) {
          setRows([])
          setError(friendlyError(reason, 'No pude cargar tu Watchlist.'))
        }
      }
    })()
    return () => {
      live = false
    }
  }, [session, prefs.cardLang, attempt])

  if (!session) {
    return (
      <Screen>
        <BackLink />
        <Title>Watchlist</Title>
        <SignInPrompt lead="Entra para ver las cartas que sigues." />
      </Screen>
    )
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={[styles.bar, { borderBottomColor: colors.borderSubtle }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, flex: 1 }]}>
          Watchlist
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {error ? (
          <LoadError
            message={error}
            onRetry={() => {
              setError(null)
              setRows(null)
              setAttempt((value) => value + 1)
            }}
          />
        ) : null}
        {rows == null && !error ? <WatchlistSkeleton /> : null}
        {rows?.length === 0 && !error ? (
          <EmptyState
            icon="eye-outline"
            title="Tu Watchlist está vacía"
            body="Toca «Seguir» en la ficha de una carta para ver aquí su variación de 30 días."
            action={{ label: 'Explorar cartas', onPress: () => router.replace('/') }}
          />
        ) : null}
        {(rows ?? []).map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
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
                <Text style={[type.label, numeric, { color: colors.textPrimary }]}>{money(row.price)}</Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  )
}

/** La misma silueta que una carta seguida: nombre y variación a la izquierda, precio a la derecha. */
function WatchlistSkeleton() {
  const { colors } = useTheme()
  const bone = { backgroundColor: colors.bgSubtle }
  return (
    <View accessibilityLabel="Cargando tu Watchlist" style={{ gap: space.md }}>
      {[0, 1, 2, 3].map((item) => (
        <Card key={item}>
          <View style={styles.row}>
            <View style={{ flex: 1, gap: space.sm }}>
              <View style={[styles.bone, bone, { width: '58%' }]} />
              <View style={[styles.bone, bone, { width: '40%' }]} />
            </View>
            <View style={[styles.bone, bone, { width: 64 }]} />
          </View>
        </Card>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  body: { flexGrow: 1, gap: space.md, padding: space.lg, paddingBottom: space.xxl },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  bone: { borderRadius: 6, height: 14 },
})
