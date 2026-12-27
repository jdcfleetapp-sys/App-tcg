import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { getBilingualSets, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { listBinderCards, loadPriceCache } from '@kardexia/shared/collection/binders'
import { lineFrom, FALLBACK_FX } from '@kardexia/shared/collection/binderPricing'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { formatMarketPrice, formatMxn } from '@kardexia/shared/pricing/currency'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { tradeBalance } from '@kardexia/shared/trade/tradeTotals'
import { tradeStatusText } from '@kardexia/shared/trade/tradeStatus'
import { translateCardName } from '@kardexia/shared/text/cardEffectText'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAuth } from '../auth/AuthProvider'
import { useBinders } from '../collection/binderStore'
import { Sheet } from '../components/kit'
import { SignInPrompt } from '../components/SignInPrompt'
import { Body, Button, Card, Screen, Title } from '../components/ui'
import { usePreferences } from '../prefs/preferences'
import { addTradeLine, clearTrade, removeTradeLine, setTradeQuantity, useTrade, type TradeLine, type TradeSide } from '../trade/tradeStore'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

type FolderPick = { cardId: string; name: string; language: CardLanguage; condition: CardCondition; variant: string; intercambio: number | null }

export default function TradeScreen() {
  const { session } = useAuth()
  const trade = useTrade()
  const prefs = usePreferences()
  const params = useLocalSearchParams<{ cardId?: string; name?: string; price?: string; language?: string; condition?: string }>()
  const balance = useMemo(() => tradeBalance(trade.give, trade.receive), [trade])
  const { colors } = useTheme()
  const [addSide, setAddSide] = useState<TradeSide | null>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[]>([])
  const [folder, setFolder] = useState<FolderPick[] | null>(null)
  const [language, setLanguage] = useState<CardLanguage>(prefs.cardLang)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const binders = useBinders()
  const router = useRouter()

  useEffect(() => {
    if (!params.cardId) return
    addTradeLine('give', {
      cardId: String(params.cardId),
      name: translateCardName(String(params.name ?? 'Carta'), params.language === 'EN' ? 'EN' : 'ES-LATAM'),
      language: params.language === 'EN' || params.language === 'JP' ? params.language : prefs.cardLang,
      condition: params.condition === 'LP' || params.condition === 'MP' || params.condition === 'HP' || params.condition === 'DMG' ? params.condition : 'NM',
      variant: 'normal',
      intercambio: params.price ? Number(params.price) : null,
    })
    router.setParams({ cardId: '', name: '', price: '', language: '', condition: '' })
  }, [params.cardId, params.condition, params.language, params.name, params.price, prefs.cardLang, router])

  async function search() {
    const sets = await getBilingualSets()
    setHits(await findPrintedCards(query, sets, language))
  }

  async function loadFolder() {
    if (!binders.activeId) {
      setFolder([])
      return
    }
    const cards = await listBinderCards(binders.activeId)
    const cache = await loadPriceCache(cards.map((card) => card.card_id))
    const fx = await getFxRates().catch(() => FALLBACK_FX)
    setFolder(
      cards.map((card) => {
        const line = lineFrom(card, cache.get(card.card_id), undefined, undefined, fx)
        return {
          cardId: card.card_id,
          name: line.name,
          language: line.language,
          condition: line.condition,
          variant: line.variant,
          intercambio: line.intercambio,
        }
      }),
    )
  }

  function openAdd(side: TradeSide) {
    setAddSide(side)
    setQuery('')
    setHits([])
    setFolder(null)
    void loadFolder()
  }

  function addHit(hit: CardHit) {
    if (!addSide) return
    addTradeLine(addSide, {
      cardId: hit.id,
      name: translateCardName(hit.name, language),
      language,
      condition,
      variant: 'normal',
      intercambio: null,
    })
  }

  if (!session) {
    return (
      <Screen>
        <Title>Cambios</Title>
        <SignInPrompt lead="Entra para armar tus cambios." />
      </Screen>
    )
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" hitSlop={10} onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, styles.barTitle, { color: colors.textPrimary }]}>
          Cambios
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            clearTrade()
            setQuery('')
            setHits([])
            setLanguage(prefs.cardLang)
            setCondition('NM')
          }}
          hitSlop={8}
        >
          <Text style={[type.label, { color: colors.accentText }]}>Limpiar</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={[styles.balance, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <View style={styles.balanceCols}>
            <View style={styles.balanceCol}>
              <Text style={[type.caption, { color: colors.textSecondary }]}>Yo doy</Text>
              <Text style={[type.display, numeric, { color: colors.textPrimary, fontSize: 24 }]}>{formatMarketPrice(balance.giveMarket)}</Text>
            </View>
            <View style={[styles.balanceSplit, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.balanceCol}>
              <Text style={[type.caption, { color: colors.textSecondary }]}>Yo recibo</Text>
              <Text style={[type.display, numeric, { color: colors.textPrimary, fontSize: 24 }]}>{formatMarketPrice(balance.receiveMarket)}</Text>
            </View>
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{tradeStatusText(balance.giveMarket, balance.receiveMarket, formatMxn)}</Text>
          <View style={[styles.diff, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
            <DiffRow label={PRICE_LEVEL_LABEL.mercado} value={balance.diffMarket} />
            <DiffRow label={PRICE_LEVEL_LABEL.trato} value={balance.diffCash} />
          </View>
        </View>
        <Side title="Yo doy" side="give" lines={trade.give} onAdd={() => openAdd('give')} />
        <Side title="Yo recibo" side="receive" lines={trade.receive} onAdd={() => openAdd('receive')} />
      </ScrollView>
      <Sheet visible={addSide != null} title={addSide === 'receive' ? 'Agregar a Yo recibo' : 'Agregar a Yo doy'} onClose={() => setAddSide(null)}>
        <Text style={[type.caption, { color: colors.textSecondary }]}>Idioma</Text>
        <PillRow options={['ES-LATAM', 'EN']} value={language} onChange={(value) => setLanguage(value as CardLanguage)} />
        <Text style={[type.caption, { color: colors.textSecondary }]}>Condición</Text>
        <PillRow options={[...CONDITIONS]} value={condition} onChange={(value) => setCondition(value as CardCondition)} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar en el catálogo"
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, type.body, { color: colors.textPrimary, borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}
        />
        <Button label="Buscar" onPress={() => void search()} />
        {hits.map((hit) => (
          <Pressable key={hit.id} onPress={() => addHit(hit)} style={[styles.hit, { borderColor: colors.borderSubtle }]}>
            <Text style={[type.label, { color: colors.textPrimary, flex: 1 }]}>{translateCardName(hit.name, language)}</Text>
            <Ionicons name="add" size={18} color={colors.accentText} />
          </Pressable>
        ))}
        <Text style={[type.label, { color: colors.textPrimary, marginTop: space.sm }]}>Mi Carpeta</Text>
        {folder == null ? <Body muted>Cargando tu carpeta…</Body> : null}
        {folder?.length === 0 ? <Body muted>No hay cartas en la carpeta activa.</Body> : null}
        {(folder ?? []).map((card) => (
          <Pressable
            key={`${card.cardId}:${card.variant}:${card.condition}`}
            onPress={() =>
              addSide &&
              addTradeLine(addSide, {
                cardId: card.cardId,
                name: card.name,
                language: card.language,
                condition: card.condition,
                variant: card.variant,
                quantity: 1,
                intercambio: card.intercambio,
              })
            }
            style={[styles.hit, { borderColor: colors.borderSubtle }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.textPrimary }]}>{card.name}</Text>
              <Text style={[type.caption, { color: colors.textSecondary }]}>{`${card.condition} · ${card.language}`}</Text>
            </View>
            <Text style={[type.caption, numeric, { color: colors.textPrimary }]}>{formatMarketPrice(card.intercambio)}</Text>
          </Pressable>
        ))}
      </Sheet>
    </SafeAreaView>
  )
}

function DiffRow({ label, value }: { label: string; value: number }) {
  const { colors } = useTheme()
  const tone = value === 0 ? colors.textSecondary : value > 0 ? colors.statusUp : colors.statusDown
  const signed = `${value > 0 ? '+' : ''}${formatMarketPrice(value)}`
  return (
    <View style={styles.diffRow}>
      <Text style={[type.caption, { color: colors.textSecondary, flex: 1 }]}>{label}</Text>
      <Text style={[type.label, numeric, { color: tone }]}>{value === 0 ? formatMarketPrice(0) : signed}</Text>
    </View>
  )
}

function Side({ title, side, lines, onAdd }: { title: string; side: TradeSide; lines: TradeLine[]; onAdd: () => void }) {
  const { colors } = useTheme()
  return (
    <Card>
      <Text style={[type.label, { color: colors.textPrimary }]}>{title}</Text>
      {lines.length === 0 ? <Body muted>Sin cartas.</Body> : null}
      {lines.map((line) => (
        <View key={line.id} style={[styles.line, { borderTopColor: colors.borderSubtle }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
              {line.name}
            </Text>
            <Text style={[type.caption, { color: colors.textSecondary }]}>{`${line.condition} · ${line.language}`}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Quitar una" onPress={() => setTradeQuantity(side, line.id, line.quantity - 1)} style={styles.qty}>
            <Text style={[type.label, { color: colors.textPrimary }]}>−</Text>
          </Pressable>
          <Text style={[numeric, { color: colors.textPrimary, minWidth: 16, textAlign: 'center' }]}>{line.quantity}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Sumar una" onPress={() => setTradeQuantity(side, line.id, line.quantity + 1)} style={styles.qty}>
            <Text style={[type.label, { color: colors.textPrimary }]}>+</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Quitar carta" onPress={() => removeTradeLine(side, line.id)} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
      ))}
      <Button label="+ Agregar carta" variant="ghost" onPress={onAdd} />
    </Card>
  )
}

function PillRow({ options, value, onChange }: { options: string[]; value: string; onChange: (value: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.pills}>
      {options.map((item) => {
        const active = item === value
        return (
          <Pressable
            key={item}
            onPress={() => onChange(item)}
            style={[styles.pill, { backgroundColor: active ? colors.accentBg : colors.bgSurface, borderColor: active ? colors.accentBg : colors.borderSubtle }]}
          >
            <Text style={[type.label, { color: active ? colors.accentFg : colors.textPrimary }]}>{item}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { alignItems: 'center', flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  barTitle: { flex: 1 },
  body: { gap: space.lg, padding: space.lg, paddingBottom: space.xxl },
  balance: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.lg },
  balanceCols: { alignItems: 'stretch', flexDirection: 'row', gap: space.md },
  balanceCol: { flex: 1, gap: 4 },
  balanceSplit: { width: 1 },
  diff: { borderRadius: radius.card, borderWidth: 1, gap: space.sm, padding: space.md },
  diffRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 44, paddingHorizontal: space.md },
  line: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, paddingTop: space.sm },
  qty: { alignItems: 'center', height: 32, justifyContent: 'center', width: 28 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm },
  hit: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, minHeight: 44, paddingVertical: space.sm },
})
