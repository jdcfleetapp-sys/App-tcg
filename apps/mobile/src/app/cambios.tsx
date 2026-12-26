import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { getBilingualSets, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { listBinderCards, loadPriceCache } from '@kardexia/shared/collection/binders'
import { lineFrom, FALLBACK_FX } from '@kardexia/shared/collection/binderPricing'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { tradeBalance } from '@kardexia/shared/trade/tradeTotals'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useAuth } from '../auth/AuthProvider'
import { useBinders } from '../collection/binderStore'
import { SignInPrompt } from '../components/SignInPrompt'
import { Body, Button, Card, Screen, Title } from '../components/ui'
import { usePreferences } from '../prefs/preferences'
import { addTradeLine, clearTrade, removeTradeLine, setTradeQuantity, useTrade, type TradeSide } from '../trade/tradeStore'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

export default function TradeScreen() {
  const { session } = useAuth()
  const trade = useTrade()
  const prefs = usePreferences()
  const params = useLocalSearchParams<{ cardId?: string; name?: string; price?: string; language?: string; condition?: string }>()
  const balance = useMemo(() => tradeBalance(trade.give, trade.receive), [trade])
  const { colors } = useTheme()
  const [side, setSide] = useState<TradeSide>('give')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[]>([])
  const [language, setLanguage] = useState<CardLanguage>(prefs.cardLang)
  const [condition, setCondition] = useState<CardCondition>('NM')
  const binders = useBinders()
  const router = useRouter()

  useEffect(() => {
    if (!params.cardId) return
    addTradeLine('give', {
      cardId: String(params.cardId),
      name: String(params.name ?? 'Carta'),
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

  async function addFromFolder() {
    if (!binders.activeId) return
    const cards = await listBinderCards(binders.activeId)
    const cache = await loadPriceCache(cards.map((card) => card.card_id))
    const fx = await getFxRates().catch(() => FALLBACK_FX)
    for (const card of cards.slice(0, 12)) {
      const line = lineFrom(card, cache.get(card.card_id), undefined, undefined, fx)
      addTradeLine(side, {
        cardId: card.card_id,
        name: line.name,
        language: line.language,
        condition: line.condition,
        variant: line.variant,
        quantity: 1,
        intercambio: line.intercambio,
      })
    }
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
    <Screen>
      <Title>Cambios</Title>
      <Card>
        <Body>{`${PRICE_LEVEL_LABEL.mercado}: Doy ${balance.giveMarket} · Recibo ${balance.receiveMarket} · Dif. ${balance.diffMarket}`}</Body>
        <Body>{`${PRICE_LEVEL_LABEL.trato}: Doy ${balance.giveCash} · Recibo ${balance.receiveCash} · Dif. ${balance.diffCash}`}</Body>
        <Button label="Limpiar intercambio" variant="ghost" onPress={clearTrade} />
      </Card>
      <View style={styles.sides}>
        <Side title="Yo doy" side="give" lines={trade.give} />
        <Side title="Yo recibo" side="receive" lines={trade.receive} />
      </View>
      <Card>
        <View style={styles.row}>
          <Button label="Yo doy" variant={side === 'give' ? 'primary' : 'ghost'} onPress={() => setSide('give')} />
          <Button label="Yo recibo" variant={side === 'receive' ? 'primary' : 'ghost'} onPress={() => setSide('receive')} />
        </View>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar en el catálogo"
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, type.body, { color: colors.textPrimary, borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}
        />
        <View style={styles.row}>
          {(['ES-LATAM', 'EN'] as const).map((item) => (
            <Pressable key={item} onPress={() => setLanguage(item)}>
              <Text style={[type.label, { color: language === item ? colors.accentText : colors.textSecondary }]}>{item}</Text>
            </Pressable>
          ))}
          {CONDITIONS.map((item) => (
            <Pressable key={item} onPress={() => setCondition(item)}>
              <Text style={[type.caption, { color: condition === item ? colors.accentText : colors.textSecondary }]}>{item}</Text>
            </Pressable>
          ))}
        </View>
        <Button label="Buscar" onPress={() => void search()} />
        <Button label="Agregar desde Mi Carpeta" variant="ghost" onPress={() => void addFromFolder()} />
        {hits.map((hit) => (
          <Pressable
            key={hit.id}
            onPress={() =>
              addTradeLine(side, {
                cardId: hit.id,
                name: hit.name,
                language,
                condition,
                variant: 'normal',
                intercambio: null,
              })
            }
          >
            <Body>{hit.name}</Body>
          </Pressable>
        ))}
      </Card>
    </Screen>
  )
}

function Side({ title, side, lines }: { title: string; side: TradeSide; lines: ReturnType<typeof useTrade>['give'] }) {
  return (
    <Card>
      <Body>{title}</Body>
      {lines.length === 0 ? <Body muted>Sin cartas.</Body> : null}
      {lines.map((line) => (
        <View key={line.id} style={styles.line}>
          <Text style={[type.caption, { flex: 1 }]}>{`${line.name} · ${line.condition} · ${line.language}`}</Text>
          <Pressable onPress={() => setTradeQuantity(side, line.id, line.quantity - 1)}>
            <Text>-</Text>
          </Pressable>
          <Text style={numeric}>{line.quantity}</Text>
          <Pressable onPress={() => setTradeQuantity(side, line.id, line.quantity + 1)}>
            <Text>+</Text>
          </Pressable>
          <Pressable onPress={() => removeTradeLine(side, line.id)}>
            <Text>Quitar</Text>
          </Pressable>
        </View>
      ))}
    </Card>
  )
}

const styles = StyleSheet.create({
  sides: { gap: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 44, paddingHorizontal: space.md },
  line: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
})
