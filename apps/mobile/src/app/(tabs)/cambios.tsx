import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { sheetQuote } from '@kardexia/shared/catalog/cardSheet'
import { getBilingualSets, getCardDetail, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { listBinderCards, loadPriceCache } from '@kardexia/shared/collection/binders'
import { lineFrom, variantsFromCache, FALLBACK_FX } from '@kardexia/shared/collection/binderPricing'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { withSign } from '@kardexia/shared/pricing/currency'
import { preferredVariant, variantLabel } from '@kardexia/shared/pricing/cardVariants'
import { PRICE_LEVEL_LABEL } from '@kardexia/shared/pricing/priceLevels'
import { tradeBalance } from '@kardexia/shared/trade/tradeTotals'
import { tradeStatusText } from '@kardexia/shared/trade/tradeStatus'
import { friendlyError } from '@kardexia/shared/text/friendlyError'
import { translateCardName } from '@kardexia/shared/text/cardEffectText'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAuth } from '../../auth/AuthProvider'
import { useBinders } from '../../collection/binderStore'
import { Sheet } from '../../components/kit'
import { SignInPrompt } from '../../components/SignInPrompt'
import { TabHeader } from '../../components/TabHeader'
import { Body, Button, Card, LoadError, Notice, Screen } from '../../components/ui'
import { usePortfolioMoney, usePreferences } from '../../prefs/preferences'
import { addTradeLine, clearTrade, removeTradeLine, setTradeQuantity, useTrade, type TradeLine, type TradeSide } from '../../trade/tradeStore'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

const HITS_MAX = 40

type FolderPick = { cardId: string; name: string; language: CardLanguage; condition: CardCondition; variant: string; intercambio: number | null }

export default function TradeScreen() {
  const { session } = useAuth()
  const trade = useTrade()
  const prefs = usePreferences()
  const money = usePortfolioMoney()
  const params = useLocalSearchParams<{ cardId?: string; name?: string; price?: string; language?: string; condition?: string; variant?: string }>()
  const balance = useMemo(() => tradeBalance(trade.give, trade.receive), [trade])
  const { colors } = useTheme()
  const [addSide, setAddSide] = useState<TradeSide | null>(null)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const [folder, setFolder] = useState<FolderPick[] | null>(null)
  const [folderError, setFolderError] = useState<string | null>(null)
  const searchToken = useRef(0)
  const folderToken = useRef(0)
  const empty = trade.give.length === 0 && trade.receive.length === 0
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
      variant: params.variant || 'normal',
      intercambio: params.price ? Number(params.price) : null,
    })
    router.setParams({ cardId: '', name: '', price: '', language: '', condition: '', variant: '' })
  }, [params.cardId, params.condition, params.language, params.name, params.price, params.variant, prefs.cardLang, router])

  async function search() {
    const term = query.trim()
    if (term.length < 2) {
      setHits(null)
      setSearchError('Escribe al menos 2 letras.')
      return
    }
    const mine = ++searchToken.current
    setSearching(true)
    setSearchError(null)
    setAdded(null)
    try {
      const next = await findPrintedCards(term, await getBilingualSets(), language)
      if (mine === searchToken.current) setHits(next)
    } catch (reason) {
      if (mine !== searchToken.current) return
      setHits(null)
      setSearchError(friendlyError(reason, 'No pude buscar en el catálogo.'))
    } finally {
      if (mine === searchToken.current) setSearching(false)
    }
  }

  function resetSearch() {
    searchToken.current += 1
    setQuery('')
    setHits(null)
    setSearching(false)
    setSearchError(null)
    setAdded(null)
  }

  async function loadFolder() {
    const mine = ++folderToken.current
    setFolder(null)
    setFolderError(null)
    if (!binders.activeId) {
      setFolder([])
      return
    }
    try {
      const cards = await listBinderCards(binders.activeId)
      const [cache, fx] = await Promise.all([loadPriceCache(cards.map((card) => card.card_id)), getFxRates().catch(() => FALLBACK_FX)])
      if (mine !== folderToken.current) return
      setFolder(
        cards.map((card) => {
          const row = cache.get(card.card_id)
          // Con las variantes guardadas sale el mismo precio que en la carpeta.
          const line = lineFrom(card, row, undefined, variantsFromCache(row), fx)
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
    } catch (reason) {
      if (mine === folderToken.current) setFolderError(friendlyError(reason, 'No pude cargar tu carpeta.'))
    }
  }

  function openAdd(side: TradeSide) {
    setAddSide(side)
    resetSearch()
    void loadFolder()
  }

  /** Con el precio de la ficha para ese idioma y condición: sin él, la carta entraría al cambio valiendo cero. */
  async function addHit(hit: CardHit) {
    if (!addSide || adding) return
    const name = translateCardName(hit.name, language)
    setAdding(hit.id)
    setAdded(null)
    setSearchError(null)
    let variant = 'normal'
    let intercambio: number | null = null
    try {
      const [detail, fx] = await Promise.all([getCardDetail(hit.id), getFxRates().catch(() => FALLBACK_FX)])
      variant = preferredVariant(detail.variants)?.id ?? 'normal'
      intercambio = sheetQuote(detail, variant, { fx, condition, language })?.intercambio ?? null
    } catch {
      setSearchError(`No pude leer el precio de ${name}: se agregó sin precio.`)
    }
    addTradeLine(addSide, { cardId: hit.id, name, language, condition, variant, intercambio })
    setAdded(name)
    setAdding(null)
  }

  if (!session) {
    return (
      <Screen>
        <TabHeader title="Cambios" />
        <SignInPrompt lead="Entra para armar tus cambios." />
      </Screen>
    )
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.bar}>
        <TabHeader
          title="Cambios"
          action={
            empty ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Limpiar el cambio"
                hitSlop={{ left: 8, right: 4 }}
                onPress={() => {
                  clearTrade()
                  resetSearch()
                  setLanguage(prefs.cardLang)
                  setCondition('NM')
                }}
                style={styles.clear}
              >
                <Text style={[type.label, { color: colors.accentText }]}>Limpiar</Text>
              </Pressable>
            )
          }
        />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={[styles.balance, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <View style={styles.balanceCols}>
            <View style={styles.balanceCol}>
              <Text style={[type.caption, { color: colors.textSecondary }]}>Yo doy</Text>
              <Text style={[type.display, numeric, { color: colors.textPrimary, fontSize: 24 }]}>{money(balance.giveMarket)}</Text>
            </View>
            <View style={[styles.balanceSplit, { backgroundColor: colors.borderSubtle }]} />
            <View style={styles.balanceCol}>
              <Text style={[type.caption, { color: colors.textSecondary }]}>Yo recibo</Text>
              <Text style={[type.display, numeric, { color: colors.textPrimary, fontSize: 24 }]}>{money(balance.receiveMarket)}</Text>
            </View>
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{tradeStatusText(balance.giveMarket, balance.receiveMarket, money)}</Text>
          <View style={[styles.diff, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
            <DiffRow label={PRICE_LEVEL_LABEL.mercado} value={balance.diffMarket} money={money} />
            <DiffRow label={PRICE_LEVEL_LABEL.trato} value={balance.diffCash} money={money} />
          </View>
        </View>
        <Side title="Yo doy" side="give" lines={trade.give} money={money} onAdd={() => openAdd('give')} />
        <Side title="Yo recibo" side="receive" lines={trade.receive} money={money} onAdd={() => openAdd('receive')} />
      </ScrollView>
      <Sheet visible={addSide != null} title={addSide === 'receive' ? 'Agregar a Yo recibo' : 'Agregar a Yo doy'} onClose={() => setAddSide(null)}>
        <Text style={[type.caption, { color: colors.textSecondary }]}>Idioma</Text>
        <PillRow options={['ES-LATAM', 'EN']} value={language} onChange={(value) => setLanguage(value as CardLanguage)} />
        <Text style={[type.caption, { color: colors.textSecondary }]}>Condición</Text>
        <PillRow options={[...CONDITIONS]} value={condition} onChange={(value) => setCondition(value as CardCondition)} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => void search()}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel="Buscar en el catálogo"
          placeholder="Buscar en el catálogo"
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, type.body, { color: colors.textPrimary, borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}
        />
        <Button label={searching ? 'Buscando…' : 'Buscar'} busy={searching} onPress={() => void search()} />
        {searchError ? <Notice tone="error">{searchError}</Notice> : null}
        {added ? <Notice tone="ok">{`Agregada: ${added}.`}</Notice> : null}
        {hits?.length === 0 && !searching ? <Body muted>Ninguna carta coincide con esa búsqueda.</Body> : null}
        {(hits ?? []).slice(0, HITS_MAX).map((hit) => (
          <Pressable
            key={hit.id}
            accessibilityRole="button"
            accessibilityLabel={`Agregar ${translateCardName(hit.name, language)}, ${hit.numberLabel}`}
            disabled={adding != null}
            onPress={() => void addHit(hit)}
            style={[styles.hit, { borderColor: colors.borderSubtle }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.textPrimary }]}>{translateCardName(hit.name, language)}</Text>
              <Text style={[type.caption, numeric, { color: colors.textSecondary }]} numberOfLines={1}>
                {[hit.numberLabel, hit.setName].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {adding === hit.id ? <ActivityIndicator size="small" color={colors.accentText} /> : <Ionicons name="add" size={20} color={colors.accentText} />}
          </Pressable>
        ))}
        {(hits?.length ?? 0) > HITS_MAX ? <Body muted>{`Se muestran ${HITS_MAX}. Escribe el número o la expansión para acotar.`}</Body> : null}
        <Text style={[type.label, { color: colors.textPrimary, marginTop: space.sm }]}>Mi Carpeta</Text>
        {folderError ? <LoadError message={folderError} onRetry={() => void loadFolder()} /> : null}
        {folder == null && !folderError ? <Body muted>Cargando tu carpeta…</Body> : null}
        {folder?.length === 0 ? <Body muted>No hay cartas en la carpeta activa.</Body> : null}
        {(folder ?? []).map((card, index) => (
          <Pressable
            key={`${index}:${card.cardId}`}
            accessibilityRole="button"
            accessibilityLabel={`Agregar ${card.name}`}
            onPress={() => {
              if (!addSide) return
              setAdded(card.name)
              addTradeLine(addSide, {
                cardId: card.cardId,
                name: card.name,
                language: card.language,
                condition: card.condition,
                variant: card.variant,
                quantity: 1,
                intercambio: card.intercambio,
              })
            }}
            style={[styles.hit, { borderColor: colors.borderSubtle }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: colors.textPrimary }]}>{card.name}</Text>
              <Text style={[type.caption, { color: colors.textSecondary }]}>{lineDetail(card)}</Text>
            </View>
            <Text style={[type.caption, numeric, { color: colors.textPrimary }]}>{money(card.intercambio)}</Text>
          </Pressable>
        ))}
      </Sheet>
    </SafeAreaView>
  )
}

type Money = (mxn: number | null | undefined) => string

function lineDetail(line: { condition: string; language: string; variant: string }): string {
  return [line.condition, line.language, (line.variant || 'normal') !== 'normal' ? variantLabel(line.variant) : null].filter(Boolean).join(' · ')
}

function DiffRow({ label, value, money }: { label: string; value: number; money: Money }) {
  const { colors } = useTheme()
  const tone = value === 0 ? colors.textSecondary : value > 0 ? colors.statusUp : colors.statusDown
  return (
    <View style={styles.diffRow}>
      <Text style={[type.caption, { color: colors.textSecondary, flex: 1 }]}>{label}</Text>
      <Text style={[type.label, numeric, { color: tone }]}>{withSign(value, money)}</Text>
    </View>
  )
}

function Side({ title, side, lines, money, onAdd }: { title: string; side: TradeSide; lines: TradeLine[]; money: Money; onAdd: () => void }) {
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
            <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
              {lineDetail(line)}
            </Text>
            <Text style={[type.caption, numeric, { color: colors.textPrimary }]}>{line.intercambio == null ? 'Sin precio' : money(line.intercambio * line.quantity)}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Quitar una" accessibilityState={{ disabled: line.quantity <= 1 }} disabled={line.quantity <= 1} onPress={() => setTradeQuantity(side, line.id, line.quantity - 1)} style={styles.qty}>
            <Text style={[type.title, { color: line.quantity <= 1 ? colors.borderSubtle : colors.textPrimary }]}>−</Text>
          </Pressable>
          <Text style={[numeric, { color: colors.textPrimary, minWidth: 16, textAlign: 'center' }]}>{line.quantity}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Sumar una" onPress={() => setTradeQuantity(side, line.id, line.quantity + 1)} style={styles.qty}>
            <Text style={[type.title, { color: colors.textPrimary }]}>+</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${line.name}`} onPress={() => removeTradeLine(side, line.id)} style={styles.qty}>
            <Ionicons name="close" size={18} color={colors.textSecondary} />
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
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            hitSlop={4}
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
  bar: { paddingHorizontal: space.lg, paddingTop: space.lg },
  clear: { justifyContent: 'center', minHeight: 44 },
  body: { gap: space.lg, padding: space.lg, paddingBottom: space.xxl },
  balance: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.lg },
  balanceCols: { alignItems: 'stretch', flexDirection: 'row', gap: space.md },
  balanceCol: { flex: 1, gap: 4 },
  balanceSplit: { width: 1 },
  diff: { borderRadius: radius.card, borderWidth: 1, gap: space.sm, padding: space.md },
  diffRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 44, paddingHorizontal: space.md },
  line: { alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingTop: space.sm },
  qty: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: { borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: space.md },
  hit: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, minHeight: 44, paddingVertical: space.sm },
})
