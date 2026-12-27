import { COUNTRY_OPTIONS } from '@kardexia/shared/account/country'
import { CONDITIONS } from '@kardexia/shared/catalog/conditions'
import { findPrintedCards } from '@kardexia/shared/catalog/catalogSearch'
import { getBilingualSets, type CardHit } from '@kardexia/shared/catalog/tcgdex'
import { DISPLAY_CURRENCIES, formatMarketPrice } from '@kardexia/shared/pricing/currency'
import { friendlyAuthError } from '@kardexia/shared'
import type { CardCondition, CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useProfileAccount, refreshProfileAccount, refreshStoreAccount, type ProfileAccount } from '../../account/profileAccount'
import { useProPaywall } from '../../account/proPaywall'
import { proManageKind, proTabButton, proTabDetail, proTabTitle, storeSubscriptionsUrl } from '../../account/proStatus'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { DeleteAccount } from '../../components/DeleteAccount'
import { Body, Button, Card, Field, Notice, Title } from '../../components/ui'
import { createListing, renewListing, setListingPaused, updateListingPrice } from '../../market/api'
import { LISTING_FORM_HINT, listingFormIssue, parseListingPrice } from '../../market/listingDraft'
import { setCardLang, setCountry, setCurrency, useCountry, usePreferences } from '../../prefs/preferences'
import { setThemePreference, themePreference, type ThemePreference } from '../../theme/themePreference'
import { supabase, supabaseConfigError } from '../../lib/supabase'
import { Segmented } from '../../scanner/parts'
import { numeric, radius, space, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'
import type { MarketListing } from '@kardexia/shared'
import * as Crypto from 'expo-crypto'

type Section = 'resumen' | 'tienda' | 'ajustes' | 'pro'

export default function ProfileScreen() {
  const { session, loading } = useAuth()
  const { colors } = useTheme()
  const [section, setSection] = useState<Section>('resumen')
  const account = useProfileAccount()

  useEffect(() => {
    if (!session?.user.id) return
    void refreshProfileAccount(session.user.id)
    void refreshStoreAccount(session.user.id)
  }, [session?.user.id])

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.header}>
        <Title>Perfil</Title>
        {supabaseConfigError ? <Notice tone="error">{supabaseConfigError}</Notice> : null}
        {session ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.segmentScroll} contentContainerStyle={styles.segmentWrap}>
            <View style={styles.segmentInner}>
              <Segmented
                options={[
                  { value: 'resumen', label: 'Resumen' },
                  { value: 'tienda', label: 'Mi tienda' },
                  { value: 'ajustes', label: 'Ajustes' },
                  { value: 'pro', label: 'PRO' },
                ]}
                value={section}
                onChange={setSection}
              />
            </View>
          </ScrollView>
        ) : null}
      </View>
      <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {loading ? <Body muted>Revisando tu sesión…</Body> : null}
        {!loading && !session ? <SignInPrompt lead="Entra para guardar carpetas, cambios y publicaciones." /> : null}
        {session && section === 'resumen' ? <Summary email={session.user.email ?? 'Cuenta sin correo'} account={account} /> : null}
        {session && section === 'tienda' ? <MyStore userId={session.user.id} account={account} /> : null}
        {session && section === 'ajustes' ? <Settings /> : null}
        {session && section === 'pro' ? <ProSection account={account} /> : null}
      </ScrollView>
    </SafeAreaView>
  )
}

function Summary({ email, account }: { email: string; account: ProfileAccount }) {
  const router = useRouter()
  const paywall = useProPaywall()
  const { colors } = useTheme()
  const profile = account.profile
  const admin = account.admin
  const badge = !account.roleReady ? '' : admin ? 'Admin' : account.pro ? 'PRO' : 'Gratis'
  const displayName = profile?.displayName?.trim() || ''
  const named = Boolean(displayName) && displayName.toLowerCase() !== email.toLowerCase()
  const initial = (named ? displayName : email).slice(0, 1).toUpperCase()
  const planDetail = admin || account.pro ? 'Escaneos ilimitados · Escaneo de página · Carpetas ilimitadas' : 'Página de carpeta, 50 lecturas diarias y carpetas ilimitadas.'

  return (
    <>
      <Card>
        <View style={styles.account}>
          {profile?.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} cachePolicy="memory-disk" transition={120} /> : (
            <View style={[styles.avatar, styles.initial, { backgroundColor: colors.bgSubtle }]}>
              <Text style={[type.title, { color: colors.textPrimary }]}>{initial}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.label, { color: colors.textPrimary }]}>{named ? displayName : email}</Text>
            {named ? <Body muted>{email}</Body> : null}
            {badge ? (
              <View style={[styles.planBadge, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
                <Text style={[type.caption, { color: colors.accentText }]}>{badge}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Card>
      <Card>
        <AccessRow icon="swap-horizontal-outline" title="Cambios" subtitle="Arma un trato y compara Mercado y efectivo" onPress={() => router.push('/cambios')} />
        <View style={[styles.sep, { backgroundColor: colors.borderSubtle }]} />
        <AccessRow icon="eye-outline" title="Watchlist" subtitle="Sigue la variación de 30 días" onPress={() => router.push('/watchlist')} />
      </Card>
      {!account.roleReady ? null : !account.pro && !admin ? (
        <Card>
          <Body>Kardexia PRO</Body>
          <Body muted>{planDetail}</Body>
          <Button label="Ver Kardexia PRO" onPress={paywall.open} />
        </Card>
      ) : (
        <Card>
          <View style={styles.planHead}>
            <View style={[styles.planBadge, { backgroundColor: colors.accentBg, borderColor: colors.accentBg }]}>
              <Text style={[type.caption, { color: colors.accentFg }]}>{admin ? 'Admin' : 'PRO'}</Text>
            </View>
            <Text style={[type.label, { color: colors.textPrimary }]}>{admin ? 'Cuenta de administrador' : 'Suscripción PRO activa'}</Text>
          </View>
          <Body muted>{planDetail}</Body>
        </Card>
      )}
    </>
  )
}

function AccessRow({ icon, title, subtitle, onPress }: { icon: 'swap-horizontal-outline' | 'eye-outline'; title: string; subtitle: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.access}>
      <View style={[styles.accessIcon, { backgroundColor: colors.bgSubtle }]}>
        <Ionicons name={icon} size={18} color={colors.textPrimary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.label, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[type.caption, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
    </Pressable>
  )
}

function MyStore({ userId, account }: { userId: string; account: ProfileAccount }) {
  const { colors } = useTheme()
  const listings = account.listings
  const totals = account.totals
  const canPublish = account.canPublish
  const ready = account.storeReady
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [language, setLanguage] = useState<CardLanguage>('ES-LATAM')
  const [condition, setCondition] = useState<CardCondition>('NM')
  const [editing, setEditing] = useState<MarketListing | null>(null)
  const [hits, setHits] = useState<CardHit[]>([])
  const [picked, setPicked] = useState<CardHit | null>(null)
  const [saving, setSaving] = useState(false)
  const issue = listingFormIssue(title, price)
  const formError = error ?? account.storeError

  useEffect(() => {
    const term = title.trim()
    if (term.length < 2) return
    let live = true
    void getBilingualSets()
      .then((sets) => findPrintedCards(term, sets, language))
      .then((rows) => {
        if (live) setHits(rows.slice(0, 6))
      })
      .catch(() => {
        if (live) setHits([])
      })
    return () => {
      live = false
    }
  }, [title, language])

  async function reload() {
    await refreshStoreAccount(userId)
  }

  async function saveNew() {
    setOk(null)
    const problem = listingFormIssue(title, price)
    if (problem) {
      setError(problem)
      return
    }
    if (!picked) {
      setError('Elige la carta del catálogo para publicar.')
      return
    }
    const priceMxn = parseListingPrice(price)
    if (priceMxn == null) {
      setError(LISTING_FORM_HINT)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await createListing({
        id: Crypto.randomUUID(),
        userId,
        category: 'card',
        title: title.trim(),
        cardId: picked.id,
        setName: picked.setName,
        localId: picked.localId,
        officialImageUrl: picked.imageUrl,
        binderCardId: null,
        language,
        condition,
        variant: 'normal',
        isGraded: false,
        gradingCompany: null,
        grade: null,
        sealedType: null,
        packCount: null,
        description: null,
        priceMxn,
        stock: 1,
        purchaseUrl: null,
        photos: [],
        state: null,
        city: null,
        deliveryPersonal: true,
        deliveryShipping: true,
        deliveryPickup: false,
      })
      setTitle('')
      setPrice('')
      setPicked(null)
      setHits([])
      setOk('Publicación creada.')
      await reload()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude crear la publicación.')
    } finally {
      setSaving(false)
    }
  }

  const active = listings.filter((listing) => listing.status === 'active')
  const rest = listings.filter((listing) => listing.status !== 'active')

  return (
    <>
      <View style={styles.stats}>
        {ready ? (
          <>
            <Stat label="Vistas" value={totals.views} />
            <Stat label="Clics a WhatsApp" value={totals.whatsappClicks} />
            <Stat label="Clics a enlace" value={totals.linkClicks} />
            <Stat label="Activas" value={totals.active} />
          </>
        ) : (
          [0, 1, 2, 3].map((item) => <View key={item} style={[styles.stat, styles.statSkeleton, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]} />)
        )}
      </View>
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      {ok ? <Notice tone="ok">{ok}</Notice> : null}
      {ready && !canPublish ? <Notice tone="info">Publicar requiere una cuenta de vendedor verificado.</Notice> : null}
      {ready && canPublish ? (
        <Card>
          <Field
            label="Nueva publicación"
            value={title}
            onChangeText={(value) => {
              setTitle(value)
              setPicked(null)
              setError(null)
            }}
            placeholder="Nombre de la carta"
          />
          {picked ? <Body muted>{`${picked.name} · ${picked.numberLabel} · ${picked.setName}`}</Body> : null}
          {title.trim().length >= 2 && hits.length > 0 && !picked
            ? hits.map((hit) => (
                <Pressable key={hit.id} accessibilityRole="button" onPress={() => setPicked(hit)} style={styles.hit}>
                  <Body>{`${hit.name} · ${hit.numberLabel}`}</Body>
                  <Body muted>{hit.setName}</Body>
                </Pressable>
              ))
            : null}
          <Field label="Precio (MXN)" value={price} onChangeText={setPrice} keyboardType="numeric" />
          <Body muted>Idioma</Body>
          <ChoiceRow options={[['ES-LATAM', 'ES-LATAM'], ['EN', 'EN'], ['JP', 'JP']]} value={language} onChange={(value) => setLanguage(value as CardLanguage)} />
          <Body muted>Condición</Body>
          <ChoiceRow options={CONDITIONS.map((item) => [item, item])} value={condition} onChange={(value) => setCondition(value as CardCondition)} />
          <View style={{ opacity: issue ? 0.45 : 1 }}>
            <Button label="Crear publicación" busy={saving} onPress={() => void saveNew()} />
          </View>
          {issue ? <Notice tone="info">{issue}</Notice> : null}
          <Pressable onPress={() => void Linking.openURL('https://kardexia.app')}>
            <Body muted>Fotos, WhatsApp y el resto de la ficha se editan en la web.</Body>
          </Pressable>
        </Card>
      ) : null}
      {ready && listings.length === 0 ? <Body muted>Todavía no tienes publicaciones.</Body> : null}
      {ready && active.length > 0 ? <Body>Publicaciones activas</Body> : null}
      {active.map((listing) => (
        <Card key={listing.id}>
          <Body>{listing.title}</Body>
          <Body muted>{`${listing.language} · ${listing.condition} · ${formatMarketPrice(listing.priceMxn)} · ${listing.stock} disp.`}</Body>
          <Button label="Pausar" variant="ghost" onPress={() => void setListingPaused(listing.id, true).then(reload)} />
          <Button label="Editar precio" variant="ghost" onPress={() => setEditing(listing)} />
        </Card>
      ))}
      {rest.map((listing) => (
        <Card key={listing.id}>
          <Body>{listing.title}</Body>
          <Body muted>{`${listing.status} · ${formatMarketPrice(listing.priceMxn)} · ${listing.stock} disp.`}</Body>
          <Button label={listing.status === 'paused' ? 'Activar' : 'Pausar'} variant="ghost" onPress={() => void setListingPaused(listing.id, listing.status !== 'paused').then(reload)} />
          <Button label="Editar precio" variant="ghost" onPress={() => setEditing(listing)} />
          {listing.status !== 'active' ? <Button label="Renovar" variant="ghost" onPress={() => void renewListing(listing.id).then(reload)} /> : null}
        </Card>
      ))}
      {editing ? (
        <Card>
          <Field label="Precio (MXN)" value={price} onChangeText={setPrice} keyboardType="numeric" />
          <Button
            label="Guardar"
            onPress={() =>
              void updateListingPrice(editing.id, parseListingPrice(price) ?? editing.priceMxn, editing.stock).then(() => {
                setEditing(null)
                return reload()
              })
            }
          />
        </Card>
      ) : null}
    </>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.stat, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <Text style={[numeric, { color: colors.textPrimary, fontSize: 18 }]}>{value}</Text>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  )
}

function Settings() {
  const router = useRouter()
  const prefs = usePreferences()
  const country = useCountry()
  const [theme, setTheme] = useState<ThemePreference>(themePreference())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signOut() {
    setBusy(true)
    const { error: authError } = await supabase.auth.signOut()
    if (authError) setError(friendlyAuthError(authError))
    setBusy(false)
  }

  return (
    <>
      <Card>
        <Body>Tema</Body>
        <ChoiceRow
          options={[
            ['system', 'Sistema'],
            ['light', 'Claro'],
            ['dark', 'Oscuro'],
          ]}
          value={theme}
          onChange={(value) => {
            const next = value as ThemePreference
            setTheme(next)
            setThemePreference(next)
          }}
        />
        <Body>Idioma de la carta</Body>
        <ChoiceRow
          options={[
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
          ]}
          value={prefs.cardLang}
          onChange={(value) => setCardLang(value as 'ES-LATAM' | 'EN')}
        />
        <Body>Moneda</Body>
        <ChoiceRow options={DISPLAY_CURRENCIES.map((code) => [code, code])} value={prefs.currency} onChange={(value) => setCurrency(value as typeof prefs.currency)} />
        <Body>País</Body>
        <ChoiceRow options={COUNTRY_OPTIONS.map((item) => [item.code, item.label])} value={country} onChange={setCountry} />
      </Card>
      <Card>
        <Pressable onPress={() => void Linking.openURL('https://kardexia.app/terminos')}><Body>Términos</Body></Pressable>
        <Pressable onPress={() => void Linking.openURL('https://kardexia.app/privacidad')}><Body>Privacidad</Body></Pressable>
        <Body muted>{`Versión ${Application.nativeApplicationVersion ?? '0.1.0'}`}</Body>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button label="Cerrar sesión" variant="ghost" busy={busy} onPress={() => void signOut()} />
      </Card>
      <DeleteAccount onDeleted={() => router.replace('/acceso')} />
    </>
  )
}

function ProSection({ account }: { account: ProfileAccount }) {
  const paywall = useProPaywall()
  const admin = account.admin
  const [adminOpen, setAdminOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  async function manage() {
    const kind = proManageKind(admin, account.pro)
    if (kind === 'admin') {
      setAdminOpen(true)
      setNotice(null)
      return
    }
    if (kind === 'paywall') {
      paywall.open()
      return
    }
    const url = storeSubscriptionsUrl(Platform.OS)
    try {
      await Linking.openURL(url)
    } catch {
      paywall.open()
      setNotice('No pude abrir la tienda. Puedes restaurar compras desde Kardexia PRO.')
    }
  }

  return (
    <Card>
      <Body>{account.roleReady ? proTabTitle(admin, account.pro) : 'Kardexia PRO'}</Body>
      <Body muted>{account.roleReady ? proTabDetail(admin, account.pro) : 'Revisando tu acceso…'}</Body>
      {adminOpen ? <Notice tone="info">Tu acceso de administrador no tiene cobro. Lecturas, Página y carpetas quedan ilimitadas en esta cuenta.</Notice> : null}
      {notice ? <Notice tone="info">{notice}</Notice> : null}
      <Button label={account.roleReady ? proTabButton(admin, account.pro) : 'Ver Kardexia PRO'} onPress={() => void manage()} />
    </Card>
  )
}

function ChoiceRow({ options, value, onChange }: { options: (readonly [string, string])[] | [string, string][]; value: string; onChange: (value: string) => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.tabs}>
      {options.map(([id, label]) => (
        <Pressable key={id} onPress={() => onChange(id)} style={[styles.tab, { backgroundColor: id === value ? colors.accentBg : colors.bgSubtle }]}>
          <Text style={[type.caption, { color: id === value ? colors.accentFg : colors.textPrimary }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexGrow: 0, gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  bodyScroll: { flex: 1 },
  body: { flexGrow: 1, gap: space.lg, justifyContent: 'flex-start', padding: space.lg, paddingBottom: space.xxl },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.sm },
  segmentScroll: { flexGrow: 0 },
  segmentWrap: { flexGrow: 0 },
  segmentInner: { minWidth: '100%' },
  account: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  avatar: { borderRadius: 24, height: 48, width: 48 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { borderRadius: radius.card, borderWidth: 1, flexGrow: 1, gap: 2, minWidth: '45%', padding: space.md },
  statSkeleton: { minHeight: 64 },
  planBadge: { alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
  planHead: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  access: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 52 },
  accessIcon: { alignItems: 'center', borderRadius: radius.pill, height: 36, justifyContent: 'center', width: 36 },
  sep: { height: StyleSheet.hairlineWidth },
  hit: { gap: 2, paddingVertical: 6 },
})
