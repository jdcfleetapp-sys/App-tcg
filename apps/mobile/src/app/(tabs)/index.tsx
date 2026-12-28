import Ionicons from '@expo/vector-icons/Ionicons'
import { exactNameFirst, findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { lastFeatured, readFeatured, readHits, writeFeatured, writeHits } from '@kardexia/shared/catalog/exploreCache'
import { featuredArt, featuredHit, featuredNumber, repriceFeatured, settleFeatured, uniqueFeatured, withoutZeroPrice } from '@kardexia/shared/catalog/featured'
import { loadSearchQuotes } from '@kardexia/shared/catalog/searchQuotes'
import { setOwnership, setProgress } from '@kardexia/shared/catalog/setOwnership'
import {
  collectionTarget,
  ERA_FILTERS,
  listSetSeries,
  loadFeaturedCards,
  readPreviousExploreBatch,
  setIdFromCard,
  subscribeSetCatalog,
  writeExploreBatch,
  type CatalogSet,
  type FeaturedCard,
  type SetSerie,
} from '@kardexia/shared/catalog/sets'
import { getBilingualSets, matchesSearchQuery, type BilingualSet, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { loadPriceDeltas, type CachedQuote, type PriceDelta } from '@kardexia/shared/pricing/priceHistory'
import { translateCardName } from '@kardexia/shared/text/cardEffectText'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type FlatListProps } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useBinders } from '../../collection/binderStore'
import { useBinderQuotes } from '../../collection/useBinderQuotes'
import { ActiveFolderBar } from '../../components/ActiveFolderBar'
import { CardTile, type TileCard } from '../../components/CardTile'
import { useGridCell } from '../../components/kit'
import { CurrencyPicker, LanguageCapsule } from '../../components/PreferenceControls'
import { SetTile } from '../../components/SetTile'
import { TabHeader } from '../../components/TabHeader'
import { isCanceledSearch, searchFailureMessage } from '../../catalog/searchStatus'
import { LoadError } from '../../components/ui'
import { usePreferences, usePortfolioMoney } from '../../prefs/preferences'
import { Chip, Segmented } from '../../scanner/parts'
import { fonts, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Mode = 'cards' | 'sets'
type Status = 'loading' | 'ready' | 'error'
type Row = { key: string; kind: 'header'; title: string } | { key: string; kind: 'pair'; sets: CatalogSet[] }

const SEARCH_DELAY_MS = 300
const NO_CARDS: never[] = []
const NO_FEATURED: FeaturedCard[] = []

function freshSeed(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function releaseText(value: string | null): string | null {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function pairs<T>(items: T[]): T[][] {
  const rows: T[][] = []
  for (let index = 0; index < items.length; index += 2) rows.push(items.slice(index, index + 2))
  return rows
}

export default function ExploreScreen() {
  const { colors } = useTheme()
  const { cardLang } = usePreferences()
  const money = usePortfolioMoney()
  const [mode, setMode] = useState<Mode>('cards')
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [sets, setSets] = useState<BilingualSet[]>([])
  const [, setFocusTick] = useState(0)

  useFocusEffect(
    useCallback(() => {
      setFocusTick((tick) => tick + 1)
    }, []),
  )

  useEffect(() => {
    const next = query.trim()
    const handle = setTimeout(() => setTerm(next), next.length >= 2 ? SEARCH_DELAY_MS : 0)
    return () => clearTimeout(handle)
  }, [query])

  useEffect(() => {
    let active = true
    getBilingualSets()
      .then((rows) => {
        if (active) setSets(rows)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const header = (
    <View style={styles.header}>
      <TabHeader title="Explorar" />
      <View style={styles.prefs}>
        <LanguageCapsule language={cardLang} />
        <CurrencyPicker />
      </View>
      <View style={[styles.search, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
        <Ionicons name="search" size={18} color={colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => setTerm(query.trim())}
          placeholder={mode === 'cards' ? 'Buscar carta' : 'Buscar expansión'}
          placeholderTextColor={colors.textSecondary}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel={mode === 'cards' ? 'Buscar carta' : 'Buscar expansión'}
          style={[type.body, styles.input, { color: colors.textPrimary }]}
        />
        {query ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda" hitSlop={14} onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      <Segmented
        compact
        options={[
          { value: 'cards', label: 'Cartas' },
          { value: 'sets', label: 'Expansiones' },
        ]}
        value={mode}
        onChange={setMode}
      />
    </View>
  )

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.stickyHeader}>{header}</View>
      {mode === 'cards' ? (
        <CardsView term={term} sets={sets} language={cardLang} money={money} />
      ) : (
        <SetsView term={term} language={cardLang} money={money} />
      )}
    </SafeAreaView>
  )
}

type ViewProps = { term: string; language: 'ES-LATAM' | 'EN'; money: (mxn: number | null | undefined) => string }

function CardsView({ term, sets, language, money }: ViewProps & { sets: BilingualSet[] }) {
  const { colors } = useTheme()
  const [seed, setSeed] = useState(() => lastFeatured(language)?.seed ?? freshSeed())
  const lotKey = `${language}:${seed}`
  // Lo de la caché de la sesión se lee al pintar; el estado solo guarda lo que llegó después.
  const [loaded, setLoaded] = useState<{ key: string; cards: FeaturedCard[]; status: Status } | null>(null)
  const cachedLot = loaded?.key === lotKey ? null : readFeatured(language, seed)
  const featured = useMemo(() => (loaded?.key === lotKey ? loaded.cards : (cachedLot?.cards ?? NO_FEATURED)), [cachedLot, loaded, lotKey])
  const featuredStatus: Status = loaded?.key === lotKey ? loaded.status : cachedLot ? 'ready' : 'loading'
  const previousBatch = useRef<string[]>(readPreviousExploreBatch())
  const loadedOnce = useRef(false)
  const hitsKey = `western:${language}:${term.toLowerCase()}`
  const [found, setFound] = useState<{ key: string; rows: CardHit[]; error: string | null } | null>(null)
  const [retryTick, setRetryTick] = useState(0)
  const [quotes, setQuotes] = useState<{ key: string; map: Map<string, CachedQuote> } | null>(null)
  const [deltas, setDeltas] = useState<Map<string, PriceDelta>>(new Map())
  const [shownIds, setShownIds] = useState('')
  const cell = useGridCell()
  const searching = term.length >= 2

  useEffect(() => {
    if (readFeatured(language, seed)) return
    let active = true
    let started = false
    const key = `${language}:${seed}`
    const showFirst = (rows: FeaturedCard[]) => {
      if (!active) return
      started = true
      setLoaded({ key, cards: uniqueFeatured(rows), status: 'ready' })
    }
    const firstLoad = !loadedOnce.current
    loadFeaturedCards(language, seed, previousBatch.current, firstLoad ? showFirst : undefined)
      .then((rows) => {
        if (!active) return
        loadedOnce.current = true
        const unique = uniqueFeatured(rows)
        previousBatch.current = unique.slice(0, 24).map((card) => card.id)
        writeExploreBatch(previousBatch.current)
        writeFeatured({ language, seed, at: Date.now(), quoted: [], cards: unique })
        // Conserva los precios que ya se actualizaron en la primera pantalla.
        setLoaded((current) => {
          const prices = new Map((current?.key === key ? current.cards : []).map((card) => [card.id, card]))
          const cards = unique.map((card) => {
            const shown = prices.get(card.id)
            if (shown?.priceMxn == null) return shown?.priceReady ? { ...card, priceReady: true } : card
            return { ...card, priceMxn: shown.priceMxn, variantId: shown.variantId, priceReady: shown.priceReady }
          })
          return { key, cards, status: 'ready' }
        })
      })
      .catch(() => {
        if (!active || started) return
        setLoaded({ key, cards: [], status: 'error' })
      })
    return () => {
      active = false
    }
  }, [language, seed])

  // Como en la web: cada destacada se vuelve a cotizar contra su expansión cuando aparece en pantalla.
  const lot = useRef({ key: lotKey, asked: new Set<string>() })
  useEffect(() => {
    if (!shownIds || searching) return
    if (lot.current.key !== lotKey) lot.current = { key: lotKey, asked: new Set() }
    const { asked } = lot.current
    const quoted = readFeatured(language, seed)?.quoted ?? []
    const wanted = new Set(shownIds.split(','))
    const pending = featured.filter((card) => wanted.has(card.id) && !asked.has(card.id) && !quoted.includes(card.id))
    if (pending.length === 0) return
    for (const card of pending) asked.add(card.id)
    const batch = pending.map(featuredHit)
    const batchIds = new Set(batch.map((hit) => hit.id))
    // Con o sin respuesta, al terminar se muestra el precio: nunca se queda en `…`.
    const settle = () => {
      if (lot.current.key !== lotKey) return
      setLoaded((current) => {
        const base = current?.key === lotKey ? current.cards : (readFeatured(language, seed)?.cards ?? [])
        return { key: lotKey, cards: settleFeatured(base, batchIds), status: 'ready' }
      })
    }
    loadSearchQuotes(
      batch,
      language,
      (next) => {
        if (lot.current.key !== lotKey) return
        setLoaded((current) => {
          const base = current?.key === lotKey ? current.cards : (readFeatured(language, seed)?.cards ?? [])
          return { key: lotKey, cards: repriceFeatured(base, next), status: 'ready' }
        })
      },
      { sheetPrices: true },
    )
      .then((next) => {
        settle()
        const entry = readFeatured(language, seed)
        if (!entry) return
        writeFeatured({ ...entry, quoted: [...new Set([...entry.quoted, ...batch.map((hit) => hit.id)])], cards: settleFeatured(repriceFeatured(entry.cards, next), batchIds) })
      })
      .catch(() => {
        for (const hit of batch) asked.delete(hit.id)
        settle()
      })
  }, [shownIds, featured, lotKey, language, seed, searching])

  useEffect(() => {
    if (!searching || readHits(hitsKey)) return
    let active = true
    const run = (attempt: number) => {
      findPrintedCards(term, sets, language)
        .then((rows) => {
          if (!active) return
          const ordered = exactNameFirst(rows, term, sets)
          // Sin expansiones cargadas la búsqueda no reconoce sets: ese resultado no se guarda.
          if (sets.length > 0) writeHits(hitsKey, ordered)
          setFound({ key: hitsKey, rows: ordered, error: null })
        })
        .catch((reason: unknown) => {
          if (!active) return
          // Seguir escribiendo cancela la petición anterior: no es un fallo ni un vacío de resultados.
          if (isCanceledSearch(reason) && attempt < 1) {
            run(attempt + 1)
            return
          }
          const message = searchFailureMessage(reason, false)
          if (!message) return
          setFound({ key: hitsKey, rows: [], error: message })
        })
    }
    run(0)
    return () => {
      active = false
    }
  }, [hitsKey, term, sets, language, searching, retryTick])

  const result = !searching ? null : found?.key === hitsKey ? found : null
  const rows = !searching ? null : (result?.rows ?? readHits(hitsKey))
  const hitsError = result?.error ?? null
  const quoted = quotes?.key === hitsKey ? quotes : null
  const searchAsked = useRef({ key: hitsKey, asked: new Set<string>() })
  useEffect(() => {
    if (!searching || !rows || rows.length === 0) return
    if (searchAsked.current.key !== hitsKey) searchAsked.current = { key: hitsKey, asked: new Set() }
    const rowIds = new Set(rows.map((hit) => hit.id))
    const visible = shownIds.split(',').filter((id) => rowIds.has(id))
    const wanted = new Set(visible.length > 0 ? visible : rows.slice(0, 8).map((hit) => hit.id))
    const pending = rows.filter((hit) => wanted.has(hit.id) && !searchAsked.current.asked.has(hit.id))
    if (pending.length === 0) return
    for (const hit of pending) searchAsked.current.asked.add(hit.id)
    // Al desplazarse cambian las visibles, pero lo ya pedido se conserva: solo se descarta si cambió la búsqueda.
    const same = () => searchAsked.current.key === hitsKey
    const settled = (map: Map<string, CachedQuote>) =>
      new Map(pending.map((hit) => [hit.id, { ...(map.get(hit.id) ?? { priceMxn: null, rarity: null }), current: true }]))
    loadSearchQuotes(pending, language, (map) => {
      if (!same()) return
      setQuotes((current) => {
        const base = current?.key === hitsKey ? current.map : new Map<string, CachedQuote>()
        const next = new Map(base)
        for (const [id, quote] of map) next.set(id, quote)
        return { key: hitsKey, map: next }
      })
    }, { sheetPrices: true })
      .then((map) => {
        if (!same()) return
        setQuotes((current) => {
          const base = current?.key === hitsKey ? current.map : new Map<string, CachedQuote>()
          const next = new Map(base)
          for (const [id, quote] of settled(map)) next.set(id, quote)
          return { key: hitsKey, map: next }
        })
      })
      .catch(() => {
        if (!same()) return
        for (const hit of pending) searchAsked.current.asked.delete(hit.id)
        setQuotes((current) => {
          const base = current?.key === hitsKey ? current.map : new Map<string, CachedQuote>()
          return { key: hitsKey, map: new Map([...base, ...settled(base)]) }
        })
      })
  }, [rows, language, searching, shownIds, hitsKey])

  const officialTotals = useMemo(() => new Map(sets.map((set) => [set.id, set.officialCount ?? set.cardCount])), [sets])
  const tiles: TileCard[] = useMemo(() => {
    if (searching) {
      const map = quoted?.map ?? new Map<string, CachedQuote>()
      return (rows ?? []).map((hit) => {
        const quote = map.get(hit.id)
        return {
          id: hit.id,
          name: translateCardName(quote?.label || hit.name, language),
          numberLabel: hit.numberLabel,
          setName: language === 'EN' ? hit.setNameEn || hit.setName : hit.setNameEs || hit.setName,
          imageUrl: hit.imageUrl,
          imageFallbackUrl: hit.imageMarket || hit.imageFallbackUrl,
          imageEs: hit.imageEs,
          imageEn: hit.imageEn,
          imageMarket: hit.imageMarket ?? null,
          priceMxn: quote?.priceMxn ?? null,
          variantId: quote?.variantId,
          // El precio guardado puede ser de otro día: sale cuando ya es el mismo de la ficha.
          pricePending: !quote?.current,
        }
      })
    }
    return withoutZeroPrice(featured).map((card) => {
      const art = featuredArt(card)
      const set = sets.find((item) => item.id === setIdFromCard(card.id))
      return {
        id: card.id,
        name: translateCardName(card.name, language),
        numberLabel: featuredNumber(card, officialTotals),
        // El nombre guardado viene en español: en EN se espera al catálogo en vez de cambiarlo a la vista.
        setName: language === 'EN' ? set?.nameEn || (sets.length > 0 ? card.setName : '') : set?.nameEs || card.setName,
        imageUrl: language === 'EN' ? art.imageEn || card.imageUrl : art.imageEs || card.imageUrl,
        imageFallbackUrl: language === 'EN' ? art.imageEs || card.imageFallbackUrl : art.imageEn || card.imageFallbackUrl,
        imageEs: art.imageEs,
        imageEn: art.imageEn,
        priceMxn: card.priceMxn,
        variantId: card.variantId,
        pricePending: !card.priceReady,
      }
    })
  }, [featured, language, officialTotals, quoted, rows, searching, sets])

  const deltaIds = tiles.map((tile) => tile.id).join(',')
  useEffect(() => {
    if (!deltaIds) return
    let active = true
    loadPriceDeltas(deltaIds.split(','), language)
      .then((next) => {
        if (active) setDeltas(next)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [deltaIds, language])

  // FlatList no acepta que esta función cambie: sin dependencias, es la misma en cada render.
  const onViewable = useCallback<NonNullable<FlatListProps<TileCard>['onViewableItemsChanged']>>(({ viewableItems }) => {
    setShownIds(viewableItems.map((item) => (item.item as TileCard).id).sort().join(','))
  }, [])

  const open = useCallback((card: TileCard) => {
    router.push({
      pathname: '/carta/[id]',
      params: {
        id: card.id,
        variant: card.variantId ?? '',
        name: card.name,
        numberLabel: card.numberLabel,
        setName: card.setName,
        price: card.priceMxn == null || card.pricePending ? '' : String(card.priceMxn),
        imageUrl: card.imageUrl ?? '',
        imageFallbackUrl: card.imageFallbackUrl ?? '',
        imageEs: card.imageEs ?? '',
        imageEn: card.imageEn ?? '',
      },
    })
  }, [])

  const loading = searching ? rows == null : featuredStatus === 'loading' && featured.length === 0
  const listExtra = useMemo(() => ({ deltas, money, language }), [deltas, money, language])
  const listHeader = (
    <View style={styles.listHeader}>
      <View style={styles.sectionRow}>
        <Text style={[type.label, styles.caps, { color: colors.textSecondary }]}>{searching ? 'Resultados' : 'Destacadas'}</Text>
        <View style={styles.sectionActions}>
          <ActiveFolderBar />
          {!searching ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setSeed(freshSeed())}
              hitSlop={6}
              style={[styles.shuffle, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSurface }]}
            >
              <Ionicons name="shuffle" size={15} color={colors.textPrimary} />
              <Text style={[type.caption, { color: colors.textPrimary, fontFamily: fonts.semibold }]}>Mezclar</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {hitsError && searching ? (
        <LoadError
          message={hitsError}
          onRetry={() => {
            setFound(null)
            setRetryTick((tick) => tick + 1)
          }}
        />
      ) : null}
      {!searching && featuredStatus === 'error' ? <LoadError message="No pude cargar Destacadas. Revisa tu conexión." onRetry={() => setSeed(freshSeed())} /> : null}
    </View>
  )

  return (
    <FlatList
      data={loading ? NO_CARDS : tiles}
      extraData={listExtra}
      key="cards"
      numColumns={2}
      keyExtractor={(card) => card.id}
      columnWrapperStyle={styles.column}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={listHeader}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={{ itemVisiblePercentThreshold: 20, minimumViewTime: 250 }}
      initialNumToRender={8}
      windowSize={7}
      renderItem={({ item }) => (
        <View style={cell}>
          <CardTile card={item} language={language} delta={deltas.get(item.id)} money={money} onPress={() => open(item)} />
        </View>
      )}
      ListEmptyComponent={
        loading ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.accentText} />
          </View>
        ) : (searching && hitsError) || (!searching && featuredStatus === 'error') ? undefined : (
          <Text style={[type.body, styles.emptyText, { color: colors.textSecondary }]}>
            {searching ? 'Ninguna carta coincide con esa búsqueda.' : 'Sin cartas por ahora.'}
          </Text>
        )
      }
    />
  )
}

function SetsView({ term, language, money }: ViewProps) {
  const { colors } = useTheme()
  const { cards } = useBinders()
  const quotes = useBinderQuotes(cards)
  const [series, setSeries] = useState<SetSerie[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [era, setEra] = useState('todas')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    listSetSeries()
      .then((rows) => {
        if (!active) return
        setSeries(rows)
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    const stop = subscribeSetCatalog((rows) => {
      if (!active) return
      setSeries(rows)
      setStatus('ready')
    })
    return () => {
      active = false
      stop()
    }
  }, [attempt])

  const rows: Row[] = useMemo(() => {
    const allowed = ERA_FILTERS.find((item) => item.id === era)?.series ?? []
    const next: Row[] = []
    for (const serie of series) {
      if (allowed.length > 0 && !allowed.includes(serie.id)) continue
      const shown = serie.sets.filter((set) => !term || matchesSearchQuery(term, [...set.searchTerms, set.nameSpain, set.nameEn, set.nameLatam, set.id]))
      if (shown.length === 0) continue
      next.push({ key: `h:${serie.id}`, kind: 'header', title: language === 'EN' ? serie.nameEn : serie.nameLatam })
      for (const pair of pairs(shown)) next.push({ key: `p:${pair[0]!.id}`, kind: 'pair', sets: pair })
    }
    return next
  }, [era, language, series, term])
  // Lo guardado y lo recién cotizado pueden diferir: el valor se muestra cuando ya no va a cambiar.
  const valuesPending = quotes.loading || quotes.refreshing
  const listExtra = useMemo(() => ({ cards, lines: quotes.lines, valuesPending, money }), [cards, quotes.lines, valuesPending, money])

  const listHeader = (
    <View style={styles.listHeader}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.eras}>
        {ERA_FILTERS.map((item) => (
          <Chip key={item.id} label={item.label} active={era === item.id} onPress={() => setEra(item.id)} />
        ))}
      </ScrollView>
    </View>
  )

  return (
    <FlatList
      data={rows}
      extraData={listExtra}
      key="sets"
      keyExtractor={(row) => row.key}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      ListHeaderComponent={listHeader}
      initialNumToRender={8}
      renderItem={({ item }) =>
        item.kind === 'header' ? (
          <Text style={[type.label, styles.caps, styles.serie, { color: colors.textSecondary }]}>{item.title}</Text>
        ) : (
          <View style={styles.column}>
            {item.sets.map((set) => {
              const owned = setOwnership(cards, quotes.lines, set.id, language, 'western')
              const target = collectionTarget(set)
              return (
                <View key={set.id} style={styles.cell}>
                  <SetTile
                    set={set}
                    title={language === 'EN' ? set.nameEn : set.nameLatam}
                    language={language}
                    owned={owned.unique}
                    target={target}
                    percent={setProgress(owned.unique, target)}
                    value={valuesPending && owned.unique > 0 ? '…' : money(owned.valueMxn)}
                    release={releaseText(set.releaseDate)}
                    onPress={() => router.push({ pathname: '/expansiones/[id]', params: { id: set.id } })}
                  />
                </View>
              )
            })}
            {item.sets.length === 1 ? <View style={styles.cell} /> : null}
          </View>
        )
      }
      ListEmptyComponent={
        status === 'loading' ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.accentText} />
          </View>
        ) : status === 'error' ? (
          <LoadError
            message="No pude abrir las expansiones. Revisa tu conexión."
            onRetry={() => {
              setStatus('loading')
              setAttempt((value) => value + 1)
            }}
          />
        ) : (
          <Text style={[type.body, styles.emptyText, { color: colors.textSecondary }]}>Ninguna expansión coincide con esa búsqueda.</Text>
        )
      }
    />
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stickyHeader: { paddingHorizontal: space.lg, paddingTop: space.lg },
  list: { gap: space.sm, paddingBottom: space.xxl, paddingHorizontal: space.lg },
  listHeader: { gap: space.sm, paddingTop: space.sm },
  header: { gap: space.sm },
  prefs: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  search: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: space.sm, minHeight: 44, paddingHorizontal: space.lg },
  input: { flex: 1, paddingVertical: 6 },
  sectionRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  sectionActions: { alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: space.sm, justifyContent: 'flex-end' },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  shuffle: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: 32, paddingHorizontal: space.md },
  column: { flexDirection: 'row', gap: space.md },
  cell: { flex: 1 },
  empty: { alignItems: 'center', paddingVertical: space.xxl },
  emptyText: { paddingVertical: space.xl, textAlign: 'center' },
  eras: { gap: space.sm, paddingRight: space.lg },
  serie: { marginTop: space.sm },
})
