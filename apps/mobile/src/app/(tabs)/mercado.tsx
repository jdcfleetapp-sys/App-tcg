import { friendlyError } from '@kardexia/shared/text/friendlyError'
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
import { formatMarketPrice, formatMxn } from '@kardexia/shared/pricing/currency'
import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useAuth } from '../../auth/AuthProvider'
import { Sheet } from '../../components/kit'
import { SignInPrompt } from '../../components/SignInPrompt'
import { TabHeader } from '../../components/TabHeader'
import { useOpenLink } from '../../components/useOpenLink'
import { Body, Button, Card, EmptyState, LoadError, Notice, Screen, TextLink } from '../../components/ui'
import { listMarketListings, listSealedProducts, listStoreListings, listStores, MARKET_AVAILABILITY, trackListingEvent } from '../../market/api'
import { useCountry } from '../../prefs/preferences'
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
        <MarketHeader />
        <Body muted>Revisando tu sesión…</Body>
      </Screen>
    )
  }
  return (
    <Screen scroll={false}>
      <MarketHeader lead={marketEnabled(country) ? MARKET_AVAILABILITY : undefined} />
      <Segmented
        options={[
          { value: 'sealed', label: 'Sellado' },
          { value: 'cards', label: 'Cartas' },
          { value: 'stores', label: 'Tiendas' },
        ]}
        value={section}
        onChange={setSection}
      />
      {marketEnabled(country) ? null : <Notice tone="info">Mercado está disponible solo en México por ahora.</Notice>}
      {section === 'sealed' ? <SealedSection key={session ? 'cuenta' : 'visita'} country={country} guest={!session} /> : null}
      {/* Las publicaciones y las tiendas solo se leen con cuenta; el catálogo de sellado es público. */}
      {section !== 'sealed' && !session ? (
        <ScrollView contentContainerStyle={styles.signIn}>
          <SignInPrompt place="mercado" />
        </ScrollView>
      ) : null}
      {section === 'cards' && session ? <CardsSection country={country} /> : null}
      {section === 'stores' && session ? <StoresSection /> : null}
    </Screen>
  )
}

function MarketHeader({ lead }: { lead?: string }) {
  return <TabHeader title="Mercado" lead={lead} />
}

function SearchBar({
  query,
  onQuery,
  count,
  onFilters,
  showFilters = true,
}: {
  query: string
  onQuery: (value: string) => void
  count: number
  onFilters: () => void
  showFilters?: boolean
}) {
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
      {showFilters ? (
        <Pressable accessibilityRole="button" onPress={onFilters} style={[styles.filterBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSurface }]}>
          <Text style={[type.label, { color: colors.textPrimary }]}>{count > 0 ? `Filtros (${count})` : 'Filtros'}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function ChoiceList({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (value: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choices}>
        {options.map(([id, name]) => {
          const active = id === value
          return (
            <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: active }} hitSlop={4} onPress={() => onChange(id)} style={[styles.chip, { backgroundColor: active ? colors.accentBg : colors.bgSubtle, borderColor: colors.borderSubtle }]}>
              <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary }]}>{name}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function SealedSection({ country, guest }: { country: string; guest: boolean }) {
  const router = useRouter()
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
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    void Promise.all([listSealedProducts(country), guest ? [] : listMarketListings('sealed', country).catch(() => [])])
      .then(([offers, listings]) => {
        if (!live) return
        setError(null)
        setRows([...listings.map(fromListing), ...offers])
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(friendlyError(reason, 'No pude cargar el producto cerrado.'))
      })
    return () => {
      live = false
    }
  }, [country, attempt, guest])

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
  const filtered = Boolean(query.trim()) || count > 0

  function retry() {
    setError(null)
    setRows(null)
    setAttempt((value) => value + 1)
  }

  function clearFilters() {
    setQuery('')
    setStore('all')
    setKind('all')
    setLanguage('all')
    setPlace(NO_PLACE_FILTER)
    setSort('per-pack')
    setShowSoldOut(false)
  }

  return (
    <View style={styles.section}>
      <SearchBar query={query} onQuery={setQuery} count={count} onFilters={() => setFiltersOpen(true)} />
      {guest ? <TextLink label="Inicia sesión para ver también a los vendedores" onPress={() => router.push('/acceso')} /> : null}
      {error ? <LoadError message={error} onRetry={retry} /> : null}
      {rows == null ? <SealedSkeleton /> : null}
      {rows && visible.length === 0 && !error ? (
        filtered ? (
          <NoMatches what="productos" onClear={clearFilters} />
        ) : (
          <EmptyState icon="cube-outline" title="Todavía no hay producto sellado" body="Aquí verás ETB, booster box y más en cuanto haya existencias." />
        )
      ) : null}
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {visible.map((product) => (
          <SealedCard key={product.id} product={product} />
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
        <ChoiceList
          label="Existencias"
          options={[
            ['available', 'Solo disponibles'],
            ['all', 'También agotados'],
          ]}
          value={showSoldOut ? 'all' : 'available'}
          onChange={(value) => setShowSoldOut(value === 'all')}
        />
      </Sheet>
    </View>
  )
}

function sourceBadge(product: SealedOffer): string | null {
  if (product.listing) return `✓ ${product.listing.storeName}`
  if (product.fulfillmentType === 'amazon_mx' || /amazon/i.test(product.storeName ?? '')) return 'Amazon MX'
  return product.storeName
}

function SealedPlaceholder() {
  const { colors } = useTheme()
  return (
    <View style={[styles.thumb, styles.placeholder, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
      <Ionicons name="cube-outline" size={26} color={colors.textSecondary} />
    </View>
  )
}

function SealedCard({ product }: { product: SealedOffer }) {
  const { colors } = useTheme()
  const link = useOpenLink()
  const listing = product.listing
  const action = listing
    ? listingAction(listing)
    : product.affiliateUrl && product.inStock
      ? { label: /amazon\./i.test(product.affiliateUrl) ? 'Ver en Amazon ↗' : 'Ir al enlace ↗', href: product.affiliateUrl, event: null }
      : null
  const perPack = pricePerPack(product)
  const source = sourceBadge(product)
  return (
    <Card>
      <View style={styles.row}>
        {product.imageUrl ? <Image source={{ uri: product.imageUrl }} style={styles.thumb} cachePolicy="memory-disk" transition={120} contentFit="cover" /> : <SealedPlaceholder />}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.wrap}>
            <Badge text={product.language} />
            {isHotDeal(product) ? <Badge text="Hot" hot /> : null}
            {source ? <Badge text={source} /> : null}
            {!product.inStock ? <Badge text="Agotado" /> : null}
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{product.productName}</Text>
          <Text style={[numeric, { color: colors.textPrimary, fontSize: 18 }]}>{formatMarketPrice(product.bestPriceMxn)}</Text>
          {perPack != null ? <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{`${formatMxn(perPack)} / sobre`}</Text> : null}
        </View>
      </View>
      {action ? (
        <Button
          label={action.label}
          variant="ghost"
          onPress={() => {
            if (listing && action.event) trackListingEvent(listing.id, action.event)
            link.open(action.href)
          }}
        />
      ) : null}
      {link.error ? <Notice tone="error">{link.error}</Notice> : null}
    </Card>
  )
}

function CardsSection({ country }: { country: string }) {
  const [rows, setRows] = useState<MarketListing[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [store, setStore] = useState('all')
  const [condition, setCondition] = useState('all')
  const [language, setLanguage] = useState('all')
  const [place, setPlace] = useState<PlaceFilter>(NO_PLACE_FILTER)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    void listMarketListings('card', country)
      .then((next) => {
        if (!live) return
        setError(null)
        setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(friendlyError(reason, 'No pude cargar las cartas.'))
      })
    return () => {
      live = false
    }
  }, [country, attempt])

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
  const filtered = Boolean(query.trim()) || count > 0

  function retry() {
    setError(null)
    setRows(null)
    setAttempt((value) => value + 1)
  }

  function clearFilters() {
    setQuery('')
    setStore('all')
    setCondition('all')
    setLanguage('all')
    setPlace(NO_PLACE_FILTER)
  }

  const showSearch = rows == null || rows.length > 0 || filtered

  return (
    <View style={styles.section}>
      {showSearch ? <SearchBar query={query} onQuery={setQuery} count={count} onFilters={() => setFiltersOpen(true)} /> : null}
      {error ? <LoadError message={error} onRetry={retry} /> : null}
      {rows == null ? <SealedSkeleton /> : null}
      {rows && visible.length === 0 && !error ? (
        filtered ? (
          <NoMatches what="publicaciones" onClear={clearFilters} />
        ) : (
          <EmptyState icon="albums-outline" title="Todavía no hay cartas publicadas" body="Los vendedores verificados publican desde Perfil → Mi tienda." />
        )
      ) : null}
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {visible.map((listing) => (
          <ListingCard key={listing.id} listing={listing} />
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

function ListingCard({ listing }: { listing: MarketListing }) {
  const { colors } = useTheme()
  const link = useOpenLink()
  const action = listingAction(listing)
  const thumb = listing.photos[0]?.thumbUrl || listing.officialImageUrl
  return (
    <Card>
      <View style={styles.row}>
        {thumb ? <Image source={{ uri: thumb }} style={styles.cardThumb} cachePolicy="memory-disk" transition={120} contentFit="cover" /> : <View style={[styles.cardThumb, styles.placeholder, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}><Ionicons name="image-outline" size={22} color={colors.textSecondary} /></View>}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.wrap}>
            <Badge text={listing.language} />
            <Badge text={`✓ ${listing.storeName}`} />
          </View>
          <Text style={[type.label, { color: colors.textPrimary }]}>{listing.title}</Text>
          <Text style={[type.caption, { color: colors.textSecondary }]}>{[listing.setName, listingGrade(listing), listing.storeName, placeLabel(listing)].filter(Boolean).join(' · ')}</Text>
          <Text style={[numeric, { color: colors.textPrimary, fontSize: 18 }]}>{formatMarketPrice(listing.priceMxn)}</Text>
        </View>
      </View>
      {action ? (
        <Button
          label={action.label}
          variant="ghost"
          onPress={() => {
            trackListingEvent(listing.id, action.event)
            link.open(action.href)
          }}
        />
      ) : null}
      {link.error ? <Notice tone="error">{link.error}</Notice> : null}
    </Card>
  )
}

function StoresSection() {
  const { colors } = useTheme()
  const [rows, setRows] = useState<StoreSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState(NO_STORE_FILTER)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detail, setDetail] = useState<StoreSummary | null>(null)
  const [listings, setListings] = useState<MarketListing[] | null>(null)
  const [listingsError, setListingsError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const opened = useRef(0)

  useEffect(() => {
    let live = true
    void listStores()
      .then((next) => {
        if (!live) return
        setError(null)
        setRows(next)
      })
      .catch((reason: unknown) => {
        if (!live) return
        setRows([])
        setError(friendlyError(reason, 'No pude cargar las tiendas.'))
      })
    return () => {
      live = false
    }
  }, [attempt])

  const states = useMemo(() => storeStateOptions(rows ?? []), [rows])
  const visible = useMemo(() => visibleStores(rows ?? [], filter, 'listings'), [rows, filter])
  const count = activeFilterCount([filter.state, filter.delivery], [filter.active])
  const catalog = visibleStores(rows ?? [], NO_STORE_FILTER, 'listings')
  const filtered = Boolean(filter.query.trim()) || count > 0
  const showSearch = rows == null || catalog.length > 0 || filtered

  async function openStore(store: StoreSummary) {
    // Si se abre otra tienda mientras carga la primera, la respuesta vieja no debe pintarse en la nueva.
    const mine = ++opened.current
    setDetail(store)
    setListings(null)
    setListingsError(null)
    try {
      const next = await listStoreListings(store.slug)
      if (mine === opened.current) setListings(next)
    } catch (reason) {
      if (mine === opened.current) setListingsError(friendlyError(reason, 'No pude cargar las publicaciones de la tienda.'))
    }
  }

  return (
    <View style={styles.section}>
      {showSearch ? (
        <SearchBar
          query={filter.query}
          onQuery={(query) => setFilter({ ...filter, query })}
          count={count}
          onFilters={() => setFiltersOpen(true)}
          showFilters={(rows?.length ?? 0) > 1}
        />
      ) : null}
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
      {rows == null ? <StoreSkeleton /> : null}
      {rows && visible.length === 0 && !error ? (
        catalog.length === 0 ? (
          <EmptyState icon="storefront-outline" title="Todavía no hay tiendas" body="Cuando una tienda verificada tenga publicaciones activas, aparecerá aquí." />
        ) : (
          <NoMatches what="tiendas" onClear={() => setFilter(NO_STORE_FILTER)} />
        )
      ) : null}
      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {visible.map((store) => (
          <Pressable key={store.sellerId} accessibilityRole="button" accessibilityLabel={`Abrir la tienda ${store.name}`} onPress={() => void openStore(store)}>
            <Card>
              <View style={styles.storeRow}>
                {store.photoUrl ? (
                  <Image source={{ uri: store.photoUrl }} style={styles.storeAvatar} cachePolicy="memory-disk" transition={120} contentFit="cover" />
                ) : (
                  <View style={[styles.storeAvatar, styles.storeInitial, { backgroundColor: colors.bgSubtle }]}>
                    <Text style={[type.label, { color: colors.textPrimary }]}>{store.name.replace(/^@/, '').slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.wrap}>
                    <Text style={[type.label, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1}>
                      {store.name}
                    </Text>
                    <Badge text="✓ Verificada" />
                  </View>
                  <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
                    {[store.city, store.state].filter(Boolean).join(', ') || 'México'}
                  </Text>
                  <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{`${store.listings} ${store.listings === 1 ? 'publicación' : 'publicaciones'}`}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
      <Sheet visible={filtersOpen} title="Filtros" onClose={() => setFiltersOpen(false)}>
        <ChoiceList label="Estado" options={states} value={filter.state} onChange={(state) => setFilter({ ...filter, state })} />
      </Sheet>
      <StoreModal store={detail} listings={listings} error={listingsError} onRetry={() => detail && void openStore(detail)} onClose={() => setDetail(null)} />
    </View>
  )
}

function StoreModal({
  store,
  listings,
  error,
  onRetry,
  onClose,
}: {
  store: StoreSummary | null
  listings: MarketListing[] | null
  error: string | null
  onRetry: () => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  const link = useOpenLink()
  const whatsapp = (listings ?? []).map((listing) => listingAction(listing)).find((action) => action?.event === 'whatsapp')
  const shopLink = (listings ?? []).map((listing) => listing.purchaseUrl).find((url) => url && /^https?:\/\//i.test(url)) ?? null
  return (
    <Modal visible={store != null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView edges={['top', 'left', 'right']} style={[styles.modal, { backgroundColor: colors.bgBase }]}>
        <View style={[styles.modalHead, { borderBottomColor: colors.borderSubtle, backgroundColor: colors.bgBase }]}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]} numberOfLines={1}>
              {store?.name ?? 'Tienda'}
            </Text>
            <View style={styles.wrap}>
              <Badge text="✓ Verificada" />
              {store ? <Text style={[type.caption, { color: colors.textSecondary }]}>{[store.city, store.state].filter(Boolean).join(', ') || 'México'}</Text> : null}
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={onClose} style={[styles.close, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
            <Ionicons name="close" size={18} color={colors.textPrimary} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.modalBody}>
          <View style={styles.storeActions}>
            {whatsapp ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => link.open(whatsapp.href)}
                style={[styles.whatsapp, { backgroundColor: colors.accentBg }]}
              >
                <Ionicons name="logo-whatsapp" size={18} color={colors.accentFg} />
                <Text style={[type.label, { color: colors.accentFg }]}>Pedir por WhatsApp</Text>
              </Pressable>
            ) : null}
            {shopLink ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => link.open(shopLink)}
                style={[styles.linkBtn, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSurface }]}
              >
                <Ionicons name="open-outline" size={16} color={colors.textSecondary} />
                <Text style={[type.label, { color: colors.textPrimary }]}>Ir al enlace ↗</Text>
              </Pressable>
            ) : null}
          </View>
          {link.error ? <Notice tone="error">{link.error}</Notice> : null}
          {error ? <LoadError message={error} onRetry={onRetry} /> : null}
          {listings == null && !error ? <SealedSkeleton /> : null}
          {listings && listings.length === 0 ? <EmptyState icon="storefront-outline" title="Sin publicaciones" body="Esta tienda no tiene publicaciones activas por ahora." /> : null}
          {(listings ?? []).map((listing) => (
            <ListingCard key={listing.id} listing={listing} />
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

/** Hay catálogo, pero la búsqueda o los filtros no dejan nada. */
function NoMatches({ what, onClear }: { what: string; onClear: () => void }) {
  return <EmptyState icon="search-outline" title="Sin resultados" body={`No hay ${what} con esa búsqueda o esos filtros.`} action={{ label: 'Quitar filtros', onPress: onClear }} />
}

function StoreSkeleton() {
  const { colors } = useTheme()
  return (
    <View style={styles.list}>
      {[0, 1].map((item) => (
        <View key={item} style={[styles.skeletonCard, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <View style={[styles.storeAvatar, { backgroundColor: colors.bgSubtle }]} />
          <View style={{ flex: 1, gap: space.sm }}>
            <View style={[styles.skeletonLine, { backgroundColor: colors.bgSubtle, width: '62%' }]} />
            <View style={[styles.skeletonLine, { backgroundColor: colors.bgSubtle, width: '44%' }]} />
          </View>
        </View>
      ))}
    </View>
  )
}

function SealedSkeleton() {
  const { colors } = useTheme()
  return (
    <View style={styles.list}>
      {[0, 1, 2].map((item) => (
        <View key={item} style={[styles.skeletonCard, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <View style={[styles.thumb, { backgroundColor: colors.bgSubtle }]} />
          <View style={{ flex: 1, gap: space.sm }}>
            <View style={[styles.skeletonLine, { backgroundColor: colors.bgSubtle, width: '38%' }]} />
            <View style={[styles.skeletonLine, { backgroundColor: colors.bgSubtle, width: '72%' }]} />
            <View style={[styles.skeletonLine, { backgroundColor: colors.bgSubtle, width: '44%' }]} />
          </View>
        </View>
      ))}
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
  signIn: { flexGrow: 1, paddingBottom: space.lg },
  row: { flexDirection: 'row', gap: space.md },
  thumb: { borderRadius: radius.card, height: 88, width: 72 },
  cardThumb: { borderRadius: radius.card, height: 96, width: 68 },
  placeholder: { alignItems: 'center', borderWidth: 1, justifyContent: 'center' },
  wrap: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },

  chip: { borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: space.md },
  badge: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
  storeRow: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  storeAvatar: { borderRadius: 22, height: 44, width: 44 },
  storeInitial: { alignItems: 'center', justifyContent: 'center' },
  modal: { flex: 1, overflow: 'hidden' },
  modalHead: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  modalBody: { gap: space.md, padding: space.lg, paddingBottom: space.xxl },
  close: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 44, justifyContent: 'center', width: 44 },
  storeActions: { gap: space.sm },
  skeletonCard: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.md, padding: space.lg },
  skeletonLine: { borderRadius: 6, height: 12 },
  whatsapp: { alignItems: 'center', borderRadius: radius.pill, flexDirection: 'row', gap: space.sm, justifyContent: 'center', minHeight: 48, paddingHorizontal: space.lg },
  linkBtn: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', gap: space.sm, justifyContent: 'center', minHeight: 48, paddingHorizontal: space.lg },
})
