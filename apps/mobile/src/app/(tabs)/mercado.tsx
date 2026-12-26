import {
  activeFilterCount,
  fromListing,
  isHotDeal,
  listingAction,
  listingGrade,
  listingMatches,
  matchesPlaceFilter,
  NO_PLACE_FILTER,
  NO_STORE_FILTER,
  placeLabel,
  pricePerPack,
  storeStateOptions,
  visibleSealedOffers,
  visibleStores,
  type MarketListing,
  type PlaceFilter,
  type SealedOffer,
  type StoreSummary,
} from '@kardexia/shared'
import { marketEnabled } from '@kardexia/shared/account/country'
import { useEffect, useMemo, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useAuth } from '../../auth/AuthProvider'
import { Sheet } from '../../components/kit'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Button, Card, Notice, Screen, Title } from '../../components/ui'
import { listMarketListings, listSealedProducts, listStoreListings, listStores, MARKET_AVAILABILITY, trackListingEvent } from '../../market/api'
import { useCountry, useMoney } from '../../prefs/preferences'
import { Segmented } from '../../scanner/parts'
import { fonts, numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

type Section = 'sealed' | 'cards' | 'stores'

const TYPE_FILTERS = [
  ['all', 'Todos los tipos'],
  ['ETB', 'ETB'],
  ['Booster Box', 'Booster Box'],
  ['Booster Bundle', 'Booster Bundle'],
  ['UPC', 'UPC'],
  ['tin', 'Tin / Colección'],
  ['Blister', 'Blister'],
  ['Mystery Box', 'Mystery Box'],
] as const

export default function MarketScreen() {
  const { session, loading } = useAuth()
  const country = useCountry()
  const [section, setSection] = useState<Section>('sealed')

  if (loading) {
    return (
      <Screen>
        <Title>Mercado</Title>
        <Body muted>Revisando tu sesión…</Body>
      </Screen>
    )
  }
  if (!session) {
    return (
      <Screen>
        <Title lead="Compra y vende cartas con tiendas y coleccionistas de México.">Mercado</Title>
        <SignInPrompt lead="Entra para ver Mercado." />
      </Screen>
    )
  }

  return (
    <Screen scroll={false}>
      <Title>Mercado</Title>
      <Segmented
        options={[
          { value: 'sealed', label: 'Producto Cerrado' },
          { value: 'cards', label: 'Cartas' },
          { value: 'stores', label: 'Tiendas' },
        ]}
        value={section}
        onChange={setSection}
      />
      {marketEnabled(country) ? <Body muted>{MARKET_AVAILABILITY}</Body> : <Notice tone="info">Mercado está disponible solo en México por ahora.</Notice>}
      {section === 'sealed' ? <SealedSection country={country} /> : null}
      {section === 'cards' ? <CardsSection country={country} /> : null}
      {section === 'stores' ? <StoresSection /> : null}
    </Screen>
  )
}

function SearchBar({ query, onQuery, count, onFilters }: { query: string; onQuery: (value: string) => void; count: number; onFilters: () => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.searchRow}>
      <TextInput
        accessibilityLabel="Buscar"
        placeholder="Buscar"
        placeholderTextColor={colors.textSecondary}
        value={query}
        onChangeText={onQuery}
        style={[styles.search, type.body, { color: colors.textPrimary, backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}
      />
      <Pressable accessibilityRole="button" onPress={onFilters} style={[styles.filterBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSurface }]}>
        <Text style={[type.label, { color: colors.textPrimary }]}>{count > 0 ? `Filtros (${count})` : 'Filtros'}</Text>
      </Pressable>
    </View>
  )
}

function ChoiceList({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (value: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{label}</Text>
      <View style={styles.wrap}>
        {options.map(([id, name]) => {
          const active = id === value
          return (
            <Pressable key={id} onPress={() => onChange(id)} style={[styles.chip, { backgroundColor: active ? colors.accentBg : colors.bgSubtle, borderColor: colors.borderSubtle }]}>
              <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary }]}>{name}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function SealedSection({ country }: { country: string }) {
  const money = useMoney()
  const [rows, setRows] = useState<SealedOffer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [store, setStore] = useState('all')
  const [kind, setKind] = useState('all')
  const [language, setLanguage] = useState('all')
  const [place, setPlace] = useState<PlaceFilter>(NO_PLACE_FILTER)
  const [sort, setSort] = useState<'per-pack' | 'price-asc' | 'price-desc' | 'recent'>('per-pack')
  const [showSoldOut, setShowSoldOut] = useState(false)

  useEffect(() => {
    let live = true
    void Promise.all([listSealedProducts(country), listMarketListings('sealed', country).catch(() => [])])
      .then(([offers, listings]) => {
        if (live) setRows([...listings.map(fromListing), ...offers])
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar el producto cerrado.')
      })
    return () => {
      live = false
    }
  }, [country])

  const stores = useMemo(() => {
    const names = new Map<string, string>()
    for (const row of rows ?? []) {
      if (row.listing) names.set(`vendedor:${row.listing.userId}`, row.listing.storeName)
      else if (row.storeName) names.set(`fuente:${row.storeName}`, row.storeName)
    }
    return [['all', 'Todas las tiendas'] as [string, string], ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'es'))]
  }, [rows])

  const visible = useMemo(
    () => visibleSealedOffers(rows ?? [], { query, store, type: kind, language, state: place.state, delivery: place.delivery, showSoldOut, sort }),
    [rows, query, store, kind, language, place, showSoldOut, sort],
  )
  const count = activeFilterCount([store, kind, language, place.state, place.delivery, sort === 'per-pack' ? 'all' : sort], [showSoldOut])

  return (
    <View style={styles.section}>
      <SearchBar query={query} onQuery={setQuery} count={count} onFilters={() => setFiltersOpen(true)} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {rows == null ? <Body muted>Cargando producto cerrado…</Body> : null}
      {rows && visible.length === 0 && !error ? <Body muted>No hay productos con esos filtros.</Body> : null}
      <ScrollView contentContainerStyle={styles.list}>
        {visible.map((product) => (
          <SealedCard key={product.id} product={product} money={money} />
        ))}
      </ScrollView>
      <Sheet visible={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <ChoiceList label="Tienda" options={stores} value={store} onChange={setStore} />
        <ChoiceList label="Tipo" options={TYPE_FILTERS.map(([id, label]) => [id, label])} value={kind} onChange={setKind} />
        <ChoiceList
          label="Idioma"
          options={[
            ['all', 'Todos los idiomas'],
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
            ['JP', 'JP'],
          ]}
          value={language}
          onChange={setLanguage}
        />
        <ChoiceList label="Estado" options={[['all', 'Todo México']]} value={place.state} onChange={(state) => setPlace({ ...place, state })} />
        <ChoiceList
          label="Entrega"
          options={[
            ['all', 'Todas'],
            ['personal', 'Entrega personal'],
            ['shipping', 'Envío nacional'],
            ['pickup', 'Recoger en tienda'],
          ]}
          value={place.delivery}
          onChange={(delivery) => setPlace({ ...place, delivery: delivery as PlaceFilter['delivery'] })}
        />
        <ChoiceList
          label="Ordenar"
          options={[
            ['per-pack', 'Mejor precio por sobre'],
            ['price-asc', 'Menor a mayor precio'],
            ['price-desc', 'Mayor a menor precio'],
            ['recent', 'Más recientes'],
          ]}
          value={sort}
          onChange={(value) => setSort(value as typeof sort)}
        />
        <Pressable onPress={() => setShowSoldOut((value) => !value)}>
          <Body>{showSoldOut ? 'Ocultar agotados' : 'Ver agotados'}</Body>
        </Pressable>
      </Sheet>
    </View>
  )
}

function SealedCard({ product, money }: { product: SealedOffer; money: (mxn: number | null | undefined) => string }) {
  const { colors } = useTheme()
  const listing = product.listing
  const action = listing
    ? listingAction(listing)
    : product.affiliateUrl && product.inStock
      ? { label: 'Ir al enlace ↗', href: product.affiliateUrl, event: null }
      : null
  const perPack = pricePerPack(product)
  return (
    <Card>
      <View style={styles.row}>
        {product.imageUrl ? <Image source={{ uri: product.imageUrl }} style={styles.thumb} /> : <View style={[styles.thumb, { backgroundColor: colors.bgSubtle }]} />}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.wrap}>
            <Badge text={product.language} />
            {isHotDeal(product) ? <Badge text="Hot" hot /> : null}
            {listing ? <Badge text="Tienda verificada" /> : null}
            {!product.inStock ? <Badge text="Agotado" /> : null}
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{product.productName}</Text>
          <Text style={[numeric, { color: colors.textPrimary, fontSize: 18 }]}>{product.bestPriceMxn == null ? 'Sin precio' : money(product.bestPriceMxn)}</Text>
          {perPack != null ? <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{`${money(perPack)} / sobre`}</Text> : null}
        </View>
      </View>
      {action ? (
        <Button
          label={action.label}
          variant="ghost"
          onPress={() => {
            if (listing && action.event) trackListingEvent(listing.id, action.event)
            void Linking.openURL(action.href)
          }}
        />
      ) : null}
    </Card>
  )
}

function CardsSection({ country }: { country: string }) {
  const money = useMoney()
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [store, setStore] = useState('all')
  const [condition, setCondition] = useState('all')
  const [language, setLanguage] = useState('all')
  const [place, setPlace] = useState<PlaceFilter>(NO_PLACE_FILTER)

  useEffect(() => {
    let live = true
    void listMarketListings('card', country)
      .then((next) => live && setRows(next))
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar las cartas.')
      })
    return () => {
      live = false
    }
  }, [country])

  const stores = useMemo(() => {
    const names = new Map<string, string>()
    for (const row of rows ?? []) names.set(row.userId, row.storeName)
    return [['all', 'Todas las tiendas'] as [string, string], ...[...names].sort((a, b) => a[1].localeCompare(b[1], 'es'))]
  }, [rows])

  const visible = useMemo(
    () =>
      (rows ?? []).filter((row) => {
        if (store !== 'all' && row.userId !== store) return false
        if (condition === 'graded' ? !row.isGraded : condition !== 'all' && row.condition !== condition) return false
        if (language !== 'all' && row.language !== language) return false
        if (!matchesPlaceFilter(row, place)) return false
        return listingMatches(row, query, row.storeName)
      }),
    [rows, store, condition, language, place, query],
  )
  const count = activeFilterCount([store, condition, language, place.state, place.delivery])

  return (
    <View style={styles.section}>
      <SearchBar query={query} onQuery={setQuery} count={count} onFilters={() => setFiltersOpen(true)} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {rows == null ? <Body muted>Cargando cartas…</Body> : null}
      {rows && visible.length === 0 && !error ? <Body muted>No hay publicaciones con esos filtros.</Body> : null}
      <ScrollView contentContainerStyle={styles.list}>
        {visible.map((listing) => (
          <ListingCard key={listing.id} listing={listing} money={money} />
        ))}
      </ScrollView>
      <Sheet visible={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <ChoiceList label="Tienda" options={stores} value={store} onChange={setStore} />
        <ChoiceList
          label="Estado"
          options={[
            ['all', 'Todas las condiciones'],
            ['NM', 'NM'],
            ['LP', 'LP'],
            ['MP', 'MP'],
            ['HP', 'HP'],
            ['DMG', 'DMG'],
            ['graded', 'Gradeadas'],
          ]}
          value={condition}
          onChange={setCondition}
        />
        <ChoiceList
          label="Idioma"
          options={[
            ['all', 'Todos los idiomas'],
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
            ['JP', 'JP'],
          ]}
          value={language}
          onChange={setLanguage}
        />
        <ChoiceList
          label="Entrega"
          options={[
            ['all', 'Todas'],
            ['personal', 'Entrega personal'],
            ['shipping', 'Envío nacional'],
            ['pickup', 'Recoger en tienda'],
          ]}
          value={place.delivery}
          onChange={(delivery) => setPlace({ ...place, delivery: delivery as PlaceFilter['delivery'] })}
        />
      </Sheet>
    </View>
  )
}

function ListingCard({ listing, money }: { listing: MarketListing; money: (mxn: number | null | undefined) => string }) {
  const { colors } = useTheme()
  const action = listingAction(listing)
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl
  return (
    <Card>
      <View style={styles.row}>
        {thumb ? <Image source={{ uri: thumb }} style={styles.cardThumb} /> : <View style={[styles.cardThumb, { backgroundColor: colors.bgSubtle }]} />}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.wrap}>
            <Badge text={listing.language} />
            <Badge text="Tienda verificada" />
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{listing.title}</Text>
          <Text style={[type.caption, { color: colors.textSecondary }]}>{[listing.setName, listingGrade(listing), listing.storeName, placeLabel(listing)].filter(Boolean).join(' · ')}</Text>
          <Text style={[numeric, { color: colors.textPrimary, fontSize: 18 }]}>{listing.priceMxn == null ? 'Sin precio' : money(listing.priceMxn)}</Text>
        </View>
      </View>
      {action ? (
        <Button
          label={action.label}
          variant="ghost"
          onPress={() => {
            trackListingEvent(listing.id, action.event)
            void Linking.openURL(action.href)
          }}
        />
      ) : null}
    </Card>
  )
}

function StoresSection() {
  const [rows, setRows] = useState<StoreSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState(NO_STORE_FILTER)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detail, setDetail] = useState<StoreSummary | null>(null)
  const [listings, setListings] = useState<MarketListing[] | null>(null)

  useEffect(() => {
    let live = true
    void listStores()
      .then((next) => live && setRows(next))
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(reason instanceof Error ? reason.message : 'No pude cargar las tiendas.')
      })
    return () => {
      live = false
    }
  }, [])

  const states = useMemo(() => storeStateOptions(rows ?? []), [rows])
  const visible = useMemo(() => visibleStores(rows ?? [], filter, 'listings'), [rows, filter])
  const count = activeFilterCount([filter.state, filter.delivery], [filter.active])

  async function openStore(store: StoreSummary) {
    setDetail(store)
    setListings(null)
    try {
      setListings(await listStoreListings(store.slug))
    } catch {
      setListings([])
    }
  }

  return (
    <View style={styles.section}>
      <SearchBar query={filter.query} onQuery={(query) => setFilter({ ...filter, query })} count={count} onFilters={() => setFiltersOpen(true)} />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {rows == null ? <Body muted>Cargando tiendas…</Body> : null}
      <ScrollView contentContainerStyle={styles.list}>
        {visible.map((store) => (
          <Pressable key={store.sellerId} onPress={() => void openStore(store)}>
            <Card>
              <Body>{store.name}</Body>
              <Body muted>{[store.city, store.state, `${store.listings} publicaciones`].filter(Boolean).join(' · ')}</Body>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
      <Sheet visible={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <ChoiceList label="Estado" options={states} value={filter.state} onChange={(state) => setFilter({ ...filter, state })} />
      </Sheet>
      <Sheet visible={detail != null} title={detail?.name ?? 'Tienda'} onClose={() => setDetail(null)}>
        {detail ? <Body muted>{[detail.city, detail.state].filter(Boolean).join(', ')}</Body> : null}
        {listings == null ? <Body muted>Cargando publicaciones…</Body> : null}
        {(listings ?? []).map((listing) => (
          <ListingCard key={listing.id} listing={listing} money={(value) => (value == null ? 'Sin precio' : `MX$${Math.round(value)}`)} />
        ))}
      </Sheet>
    </View>
  )
}

function Badge({ text, hot = false }: { text: string; hot?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.badge, { backgroundColor: hot ? colors.accentBg : colors.bgSubtle, borderColor: colors.borderSubtle }]}>
      <Text style={[type.caption, { color: hot ? colors.accentFg : colors.textSecondary, fontFamily: fonts.medium }]}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { flex: 1, gap: space.md },
  searchRow: { flexDirection: 'row', gap: space.sm },
  search: { borderRadius: radius.card, borderWidth: 1, flex: 1, minHeight: 44, paddingHorizontal: space.md },
  filterBtn: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center', minHeight: 44, paddingHorizontal: space.md },
  list: { gap: space.md, paddingBottom: space.xxl },
  row: { flexDirection: 'row', gap: space.md },
  thumb: { borderRadius: radius.card, height: 88, width: 72 },
  cardThumb: { borderRadius: radius.card, height: 96, width: 68 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm },
  badge: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
})
