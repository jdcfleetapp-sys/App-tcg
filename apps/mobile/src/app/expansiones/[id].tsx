import { friendlyError } from '@kardexia/shared/text/friendlyError'
import Ionicons from '@expo/vector-icons/Ionicons'
import { buildSetEntries, type SetEntry } from '@kardexia/shared/catalog/setEntries'
import { setOwnership, setProgress } from '@kardexia/shared/catalog/setOwnership'
import { loadSheetFacts, type SheetFacts } from '@kardexia/shared/catalog/setPrices'
import { collectionTarget, getSetCards, listSetSeries, loadSetQuotes, quoteLanguageForSet, type CatalogSet, type SetCard, type SetQuote } from '@kardexia/shared/catalog/sets'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { matchesSearchQuery } from '@kardexia/shared/catalog/tcgdex'
import { translateCardName } from '@kardexia/shared/text/cardEffectText'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useBinders } from '../../collection/binderStore'
import { useBinderQuotes } from '../../collection/useBinderQuotes'
import { ActiveFolderBar } from '../../components/ActiveFolderBar'
import { CardTile, type TileCard } from '../../components/CardTile'
import { useGridCell } from '../../components/kit'
import { SetLogo } from '../../components/SetTile'
import { LoadError } from '../../components/ui'
import { useFxRates, usePortfolioMoney, usePreferences } from '../../prefs/preferences'
import { Chip } from '../../scanner/parts'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type OwnFilter = 'todas' | 'tengo' | 'faltan'
const OWN_FILTERS: { id: OwnFilter; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'tengo', label: 'Tengo' },
  { id: 'faltan', label: 'Me faltan' },
]

export default function SetScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ id: string }>()
  const setId = String(params.id ?? '')
  const { colors } = useTheme()
  const { cardLang: language } = usePreferences()
  const [quoteLang, setQuoteLang] = useState<CardLanguage>(language)
  const fx = useFxRates()
  const money = usePortfolioMoney()
  const binder = useBinders()
  const quotes = useBinderQuotes(binder.cards)
  const [set, setSet] = useState<CatalogSet | null>(null)
  const [cards, setCards] = useState<SetCard[]>([])
  const [setQuotes, setSetQuotes] = useState<SetQuote[]>([])
  const [facts, setFacts] = useState<{ key: string; byId: Map<string, SheetFacts> }>(() => ({ key: '', byId: new Map() }))
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [own, setOwn] = useState<OwnFilter>('todas')
  const [query, setQuery] = useState('')
  const cell = useGridCell()

  useEffect(() => {
    let active = true
    listSetSeries()
      .then(async (series) => {
        const found = series.flatMap((serie) => serie.sets).find((item) => item.id === setId) ?? null
        if (!found) throw new Error('No encontré esa expansión.')
        if (active) setSet(found)
        const [checklist, prices] = await Promise.all([getSetCards(found.id, { nameEn: found.nameEn, searchTerms: found.searchTerms }), loadSetQuotes(found.id, found.nameEn, 'western')])
        if (!active) return
        setCards(checklist.cards)
        setSetQuotes(prices)
        setStatus('ready')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setStatus('error')
        setError(friendlyError(reason, 'No pude abrir las cartas de la expansión.'))
      })
    return () => {
      active = false
    }
  }, [setId, attempt])

  const latestCards = useRef(cards)
  useEffect(() => {
    latestCards.current = cards
  })
  const cardKey = useMemo(() => cards.map((card) => card.id).join(), [cards])
  const factsKey = `${quoteLang}:${cardKey}`
  // Hasta la primera entrega (lo guardado de la expansión) el precio sería el de la cotización suelta, que cambia al segundo.
  const factsReady = facts.key === factsKey
  useEffect(() => {
    if (!cardKey) return
    let active = true
    void loadSheetFacts(latestCards.current, setQuotes, quoteLang, (byId) => setFacts({ key: factsKey, byId }), () => active)
    return () => {
      active = false
    }
  }, [cardKey, factsKey, setQuotes, quoteLang])

  useEffect(() => {
    let active = true
    void quoteLanguageForSet(setId, language).then((next) => {
      if (active) setQuoteLang(next)
    })
    return () => {
      active = false
    }
  }, [language, setId])

  const entries = useMemo(
    () => buildSetEntries(language === 'EN' ? cards.filter((card) => card.nameEn) : cards, setQuotes, false, quoteLang, fx, facts.byId),
    [cards, facts, fx, language, quoteLang, setQuotes],
  )
  const ownedById = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of binder.cards) {
      if (row.language !== language) continue
      counts.set(row.card_id, (counts.get(row.card_id) ?? 0) + row.quantity)
    }
    return counts
  }, [binder.cards, language])
  const owned = set ? setOwnership(binder.cards, quotes.lines, set.id, language, 'western') : { unique: 0, valueMxn: 0 }
  const target = set ? collectionTarget(set) : null
  const percent = setProgress(owned.unique, target)
  const title = set ? (language === 'EN' ? set.nameEn : set.nameLatam) : ''

  const shown = entries.filter(({ card }) => {
    const has = (ownedById.get(card.id) ?? 0) > 0
    if (own === 'tengo' && !has) return false
    if (own === 'faltan' && has) return false
    if (!query.trim()) return true
    const name = language === 'EN' ? card.nameEn : card.name
    return matchesSearchQuery(query, [name, card.nameEn, card.localId, card.numberLabel])
  })

  const toTile = (entry: SetEntry): TileCard => ({
    id: entry.card.id,
    name: translateCardName(language === 'EN' ? entry.card.nameEn || entry.card.name : entry.card.name, language),
    numberLabel: entry.card.numberLabel,
    setName: (language === 'EN' ? set?.nameEn : set?.nameLatam) ?? '',
    imageEs: entry.card.imageEs,
    imageEn: entry.card.imageEn,
    imageMarket: entry.card.imageMarket,
    imageUrl: language === 'EN' ? entry.card.imageEn : entry.card.imageEs,
    imageFallbackUrl: entry.card.imageEn,
    priceMxn: entry.priceMxn,
    variantId: entry.variantId,
    pricePending: !factsReady,
  })

  const header = (
    <View style={styles.header}>
      {set ? (
        <View style={[styles.hero, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <View style={styles.logo}>
            <SetLogo set={set} language={language} height={72} />
          </View>
          <View style={styles.meta}>
            <Text style={[type.label, numeric, { color: colors.textPrimary }]}>{target ? `${owned.unique}/${target} cartas` : `${owned.unique} cartas`}</Text>
            {owned.unique > 0 ? (
              <Text style={[type.label, numeric, { color: colors.textPrimary }]} numberOfLines={1}>
                {quotes.loading || quotes.refreshing ? '…' : money(owned.valueMxn)}
              </Text>
            ) : null}
          </View>
          {target ? (
            <View style={[styles.track, { backgroundColor: colors.borderSubtle }]}>
              <View style={[styles.fill, { backgroundColor: colors.accentBg, width: `${percent}%`, minWidth: owned.unique > 0 ? 4 : 0 }]} />
            </View>
          ) : null}
        </View>
      ) : null}
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Buscar en la expansión"
        placeholderTextColor={colors.textSecondary}
        autoCorrect={false}
        style={[type.body, styles.search, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle, color: colors.textPrimary }]}
      />
      <View style={styles.filters}>
        {OWN_FILTERS.map((item) => (
          <Chip key={item.id} label={item.label} active={own === item.id} onPress={() => setOwn(item.id)} />
        ))}
      </View>
      <ActiveFolderBar />
      {error ? (
        <LoadError
          message={error}
          onRetry={() => {
            setError(null)
            setStatus('loading')
            setAttempt((value) => value + 1)
          }}
        />
      ) : null}
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={[styles.bar, { backgroundColor: colors.bgBase, borderBottomColor: colors.borderSubtle }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={10}
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={[type.title, styles.title, { color: colors.textPrimary }]} numberOfLines={2}>
          {title || 'Expansión'}
        </Text>
      </View>
      <FlatList
        data={shown}
        extraData={money}
        numColumns={2}
        keyExtractor={(entry) => entry.key}
        columnWrapperStyle={styles.column}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        initialNumToRender={8}
        windowSize={7}
        renderItem={({ item }) => {
          const tile = toTile(item)
          return (
            <View style={cell}>
              <CardTile
                card={tile}
                language={language}
                money={money}
                onPress={() =>
                  router.push({
                    pathname: '/carta/[id]',
                    params: {
                      id: item.card.id,
                      variant: item.variantId ?? '',
                      name: tile.name,
                      numberLabel: tile.numberLabel,
                      setName: tile.setName,
                      price: tile.priceMxn == null ? '' : String(tile.priceMxn),
                      imageUrl: tile.imageUrl ?? '',
                      imageFallbackUrl: tile.imageFallbackUrl ?? '',
                      imageEs: tile.imageEs ?? '',
                      imageEn: tile.imageEn ?? '',
                    },
                  })
                }
              />
            </View>
          )
        }}
        ListEmptyComponent={
          status === 'loading' ? (
            <View style={styles.empty}>
              <ActivityIndicator color={colors.accentText} />
            </View>
          ) : status === 'ready' ? (
            <Text style={[type.body, styles.emptyText, { color: colors.textSecondary }]}>Ninguna carta coincide.</Text>
          ) : undefined
        }
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { gap: space.md, paddingHorizontal: space.lg },
  header: { gap: space.md, paddingTop: space.md },
  bar: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  back: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },
  title: { flex: 1, fontSize: 20, lineHeight: 26 },
  hero: { borderRadius: radius.container, borderWidth: 1, gap: space.sm, padding: space.lg },
  logo: { alignItems: 'center', height: 80, justifyContent: 'center' },
  meta: { gap: 2 },
  track: { borderRadius: radius.pill, height: 6, overflow: 'hidden' },
  fill: { borderRadius: radius.pill, height: '100%' },
  search: { borderRadius: radius.pill, borderWidth: 1, minHeight: 44, paddingHorizontal: space.lg },
  filters: { flexDirection: 'row', gap: space.sm },
  column: { gap: space.md },
  cell: { flex: 1 },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
  emptyText: { paddingVertical: space.xl, textAlign: 'center' },
})
