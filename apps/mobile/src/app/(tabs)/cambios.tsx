import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { sheetQuote } from '@kardexia/shared/catalog/cardSheet'
import { featuredNumber } from '@kardexia/shared/catalog/featured'
import type { CardImageSource } from '@kardexia/shared/catalog/cardImages'
import { getBilingualSets, getCardDetail, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { FALLBACK_FX, type PricedBinderLine } from '@kardexia/shared/collection/binderPricing'
import { getFxRates } from '@kardexia/shared/pricing/fx'
import { withSign } from '@kardexia/shared/pricing/currency'
import { preferredVariant } from '@kardexia/shared/pricing/cardVariants'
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
import { refreshBinders, useBinders } from '../../collection/binderStore'
import { useBinderQuotes } from '../../collection/useBinderQuotes'
import { CardArt, Sheet } from '../../components/kit'
import { SignInPrompt } from '../../components/SignInPrompt'
import { TabHeader } from '../../components/TabHeader'
import { Body, Button, Card, LoadError, Notice, Screen } from '../../components/ui'
import { usePortfolioMoney, usePreferences } from '../../prefs/preferences'
import { addTradeLine, clearTrade, removeTradeLine, setTradeQuantity, useTrade, type TradeLine, type TradeSide } from '../../trade/tradeStore'
import { FOLDER_STEP, tradeRowDetail } from '../../trade/tradeRows'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

const HITS_MAX = 40

const NO_TOTALS = new Map<string, number | null | undefined>()

export default function TradeScreen() {
  const { session } = useAuth()
  const trade = useTrade()
  const prefs = usePreferences()
  const money = usePortfolioMoney()
  const params = useLocalSearchParams<{ cardId?: string; name?: string; price?: string; language?: string; condition?: string; variant?: string }>()
  const balance = useMemo(() => tradeBalance(trade.give, trade.receive), [trade])
  const { colors } = useTheme()
  const [addOpen, setAddOpen] = useState(false)
  // Se conserva al cerrar: el título y la lista no cambian mientras la hoja baja.
  const [addSide, setAddSide] = useState<TradeSide>('give')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CardHit[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const searchToken = useRef(0)
  const empty = trade.give.length === 0 && trade.receive.length === 0
  const [language, setLanguage] = useState<CardLanguage>(prefs.cardLang)
  const [condition, setCondition] = useState<CardCondition>('NM')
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

  async function search(inLanguage: CardLanguage = language) {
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
      const next = await findPrintedCards(term, await getBilingualSets(), inLanguage)
      if (mine === searchToken.current) setHits(next)
    } catch (reason) {
      if (mine !== searchToken.current) return
      setHits(null)
      setSearchError(friendlyError(reason, 'No pude buscar en el catálogo.'))
    } finally {
      if (mine === searchToken.current) setSearching(false)
    }
  }

  /** El catálogo japonés es otro: los resultados del idioma anterior no sirven para el nuevo. */
  function changeLanguage(next: CardLanguage) {
    if (next === language) return
    setLanguage(next)
    if (hits == null && !searching) return
    setHits(null)
    void search(next)
  }

  function resetSearch() {
    searchToken.current += 1
    setQuery('')
    setHits(null)
    setSearching(false)
    setSearchError(null)
    setAdded(null)
  }

  function openAdd(side: TradeSide) {
    setAddSide(side)
    setAddOpen(true)
    resetSearch()
  }

  /** Con el precio de la ficha para ese idioma y condición: sin él, la carta entraría al cambio valiendo cero. */
  async function addHit(hit: CardHit) {
    if (adding) return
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
        <SignInPrompt place="cambios" />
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
      <Sheet visible={addOpen} title={addSide === 'receive' ? 'Agregar a Yo recibo' : 'Agregar a Yo doy'} onClose={() => setAddOpen(false)}>
        <Text style={[type.caption, { color: colors.textSecondary }]}>Idioma</Text>
        <PillRow options={['ES-LATAM', 'EN', 'JP']} value={language} onChange={(value) => changeLanguage(value as CardLanguage)} />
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
            <Thumb card={hit} language={language} />
            <RowText name={translateCardName(hit.name, language)} detail={tradeRowDetail({ numberLabel: hit.numberLabel, setName: hit.setName, condition, language })} />
            {adding === hit.id ? <ActivityIndicator size="small" color={colors.accentText} /> : <Ionicons name="add" size={20} color={colors.accentText} />}
          </Pressable>
        ))}
        {(hits?.length ?? 0) > HITS_MAX ? <Body muted>{`Se muestran ${HITS_MAX}. Escribe el número o la expansión para acotar.`}</Body> : null}
        {/* Lo que se recibe no está en la carpeta propia: ahí solo va el buscador. */}
        {addSide === 'give' ? (
          <FolderPicker
            money={money}
            onPick={(line) => {
              setAdded(line.name)
              addTradeLine('give', {
                cardId: line.cardId,
                name: line.name,
                language: line.language,
                condition: line.condition,
                variant: line.variant,
                quantity: 1,
                intercambio: line.intercambio,
              })
            }}
          />
        ) : null}
      </Sheet>
    </SafeAreaView>
  )
}

type Money = (mxn: number | null | undefined) => string

/** Miniatura de la carta en su idioma. Mientras carga, o si no hay foto, queda el hueco suave. */
function Thumb({ card, language }: { card: CardImageSource; language: CardLanguage }) {
  return <CardArt card={card} language={language} label="" fit="cover" style={styles.thumb} />
}

function RowText({ name, detail }: { name: string; detail: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.rowText}>
      <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={2}>
        {detail}
      </Text>
    </View>
  )
}

/** La carpeta activa, con las cartas y los precios que ya están en el teléfono; lo nuevo llega en segundo plano. */
function FolderPicker({ money, onPick }: { money: Money; onPick: (line: PricedBinderLine) => void }) {
  const { colors } = useTheme()
  const binders = useBinders()
  const quotes = useBinderQuotes(binders.cards)
  const [totals, setTotals] = useState(NO_TOTALS)
  const [shown, setShown] = useState(FOLDER_STEP)

  useEffect(() => {
    void refreshBinders()
  }, [])

  // Total oficial de cada expansión, para el número como viene impreso (`084/103`).
  useEffect(() => {
    let active = true
    getBilingualSets()
      .then((sets) => {
        if (active) setTotals(new Map(sets.map((set) => [set.id, set.officialCount ?? set.cardCount])))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const empty = binders.cards.length === 0
  const failed = empty ? binders.error : quotes.error
  const waiting = !failed && (!binders.bindersReady || !binders.cardsReady || quotes.loading)
  return (
    <>
      <Text style={[type.label, { color: colors.textPrimary, marginTop: space.sm }]}>Mi Carpeta</Text>
      {failed ? <LoadError message={failed} onRetry={() => (empty ? void refreshBinders() : quotes.retry())} /> : null}
      {waiting ? [0, 1, 2].map((item) => <RowSkeleton key={item} />) : null}
      {empty && !waiting && !failed ? <Body muted>No hay cartas en la carpeta activa.</Body> : null}
      {(waiting ? [] : quotes.lines.slice(0, shown)).map((line) => {
        const numberLabel = featuredNumber({ id: line.cardId, localId: line.numberLabel, numberLabel: line.numberLabel }, totals)
        const detail = tradeRowDetail({ numberLabel, setName: line.setName, condition: line.condition, language: line.language, variant: line.variant })
        return (
          <Pressable key={line.id} accessibilityRole="button" accessibilityLabel={`Agregar ${line.name}, ${detail}`} onPress={() => onPick(line)} style={[styles.hit, { borderColor: colors.borderSubtle }]}>
            <Thumb card={{ imageUrl: line.imageUrl }} language={line.language} />
            <RowText name={line.name} detail={detail} />
            <Text style={[type.caption, numeric, { color: colors.textPrimary }]}>{money(line.intercambio)}</Text>
          </Pressable>
        )
      })}
      {!waiting && quotes.lines.length > shown ? <Button label="Ver más cartas" variant="ghost" onPress={() => setShown((count) => count + FOLDER_STEP)} /> : null}
    </>
  )
}

function RowSkeleton() {
  const { colors } = useTheme()
  const tone = { backgroundColor: colors.bgSubtle }
  return (
    <View accessible={false} style={[styles.hit, { borderColor: colors.borderSubtle }]}>
      <View style={[styles.thumb, tone]} />
      <View style={styles.rowText}>
        <View style={[styles.bone, tone, { width: '45%' }]} />
        <View style={[styles.bone, tone, { width: '75%' }]} />
      </View>
    </View>
  )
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
              {tradeRowDetail(line)}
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
  thumb: { borderRadius: 4, height: 50, padding: 0, width: 36 },
  rowText: { flex: 1, gap: 2, minWidth: 0 },
  bone: { borderRadius: 4, height: 12 },
  hit: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.sm, minHeight: 44, paddingVertical: space.sm },
})
