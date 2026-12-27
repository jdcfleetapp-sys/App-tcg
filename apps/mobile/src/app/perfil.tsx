import { COUNTRY_OPTIONS } from '@kardexia/shared/account/country'
import { DISPLAY_CURRENCIES, formatMarketPrice } from '@kardexia/shared/pricing/currency'
import { friendlyAuthError } from '@kardexia/shared'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState, type ElementRef } from 'react'
import { Alert, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useProfileAccount, refreshProfileAccount, refreshStoreAccount, type ProfileAccount } from '../account/profileAccount'
import { useProPaywall } from '../account/proPaywall'
import { proManageKind, proTabButton, proTabDetail, proTabTitle, storeSubscriptionsUrl } from '../account/proStatus'
import { useAuth } from '../auth/AuthProvider'
import { SignInPrompt } from '../components/SignInPrompt'
import { DeleteAccount } from '../components/DeleteAccount'
import { Body, Button, Card, Field, Notice, Title } from '../components/ui'
import { deleteListing, renewListing, setListingPaused, updateListingPrice } from '../market/api'
import { parseListingPrice } from '../market/listingDraft'
import { NewListingForm } from '../market/NewListingForm'
import { setCardLang, setCountry, setCurrency, useCountry, usePreferences } from '../prefs/preferences'
import { countryLabel } from '../prefs/settingsRows'
import { setThemePreference, themePreference, type ThemePreference } from '../theme/themePreference'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { Segmented } from '../scanner/parts'
import { fonts, numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import type { MarketListing } from '@kardexia/shared'

type Section = 'resumen' | 'tienda' | 'ajustes' | 'pro'

export default function ProfileScreen() {
  const { session, loading } = useAuth()
  const { colors } = useTheme()
  const [section, setSection] = useState<Section>('resumen')
  const account = useProfileAccount()
  const router = useRouter()
  const scrollRef = useRef<ElementRef<typeof ScrollView>>(null)

  useEffect(() => {
    if (!session?.user.id) return
    void refreshProfileAccount(session.user.id)
    void refreshStoreAccount(session.user.id)
  }, [session?.user.id])

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.screen}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver"
            hitSlop={10}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          >
            <Text style={[type.label, { color: colors.accentText }]}>← Volver</Text>
          </Pressable>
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
        <ScrollView ref={scrollRef} style={styles.bodyScroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {loading ? <Body muted>Revisando tu sesión…</Body> : null}
          {!loading && !session ? <SignInPrompt lead="Entra para guardar carpetas, cambios y publicaciones." /> : null}
          {session && section === 'resumen' ? <Summary email={session.user.email ?? 'Cuenta sin correo'} account={account} /> : null}
          {session && section === 'tienda' ? (
            <MyStore userId={session.user.id} account={account} onFieldFocus={() => scrollRef.current?.scrollToEnd({ animated: true })} />
          ) : null}
          {session && section === 'ajustes' ? <Settings /> : null}
          {session && section === 'pro' ? <ProSection account={account} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>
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
      <Pressable accessibilityRole="button" accessibilityLabel="Mi perfil" onPress={() => router.push('/mi-perfil')}>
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
            <Text style={[type.title, { color: colors.textSecondary }]}>›</Text>
          </View>
        </Card>
      </Pressable>
      <Card>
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

function AccessRow({ icon, title, subtitle, onPress }: { icon: 'eye-outline'; title: string; subtitle: string; onPress: () => void }) {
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

function listingStatusLabel(status: MarketListing['status']): string {
  if (status === 'paused') return 'Pausada'
  if (status === 'expired') return 'Vencida'
  if (status === 'sold') return 'Vendida'
  return 'Activa'
}

function MyStore({ userId, account, onFieldFocus }: { userId: string; account: ProfileAccount; onFieldFocus: () => void }) {
  const { colors } = useTheme()
  const listings = account.listings
  const totals = account.totals
  const canPublish = account.canPublish
  const ready = account.storeReady
  const [price, setPrice] = useState('')
  const [editing, setEditing] = useState<MarketListing | null>(null)

  async function reload() {
    await refreshStoreAccount(userId)
  }

  function confirmDelete(listing: MarketListing) {
    Alert.alert('Eliminar publicación', `Se borrará «${listing.title}» con sus fotos.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => void deleteListing(listing).then(reload) },
    ])
  }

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
      {account.storeError ? <Notice tone="error">{account.storeError}</Notice> : null}
      {ready && !canPublish ? <Notice tone="info">Publicar requiere una cuenta de vendedor verificado.</Notice> : null}
      {ready && canPublish ? <NewListingForm userId={userId} onCreated={reload} onFieldFocus={onFieldFocus} /> : null}
      {ready && listings.length === 0 ? <Body muted>Todavía no tienes publicaciones.</Body> : null}
      {ready && listings.length > 0 ? <Body>Tus publicaciones</Body> : null}
      {listings.map((listing) => (
        <Card key={listing.id}>
          <Body>{listing.title}</Body>
          <Body muted>{`${listingStatusLabel(listing.status)} · ${listing.language} · ${listing.condition ?? (listing.isGraded ? 'Gradeada' : listing.sealedType ?? '')} · ${formatMarketPrice(listing.priceMxn)} · ${listing.stock} disp.`}</Body>
          {listing.status === 'paused' ? (
            <Button label="Activar" variant="ghost" onPress={() => void setListingPaused(listing.id, false).then(reload)} />
          ) : listing.status === 'active' ? (
            <Button label="Pausar" variant="ghost" onPress={() => void setListingPaused(listing.id, true).then(reload)} />
          ) : null}
          <Button label="Editar precio" variant="ghost" onPress={() => setEditing(listing)} />
          {listing.status === 'expired' || listing.status === 'paused' ? (
            <Button label="Renovar" variant="ghost" onPress={() => void renewListing(listing.id).then(reload)} />
          ) : null}
          <Button label="Eliminar" variant="ghost" onPress={() => confirmDelete(listing)} />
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
  const { colors } = useTheme()
  const prefs = usePreferences()
  const country = useCountry()
  const [theme, setTheme] = useState<ThemePreference>(themePreference())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState<'currency' | 'country' | null>(null)

  async function signOut() {
    setBusy(true)
    const { error: authError } = await supabase.auth.signOut()
    if (authError) setError(friendlyAuthError(authError))
    setBusy(false)
  }

  return (
    <>
      <Card>
        <CompactChoice
          label="Tema"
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
        <CompactChoice
          label="Idioma de la carta"
          options={[
            ['ES-LATAM', 'ES-LATAM'],
            ['EN', 'EN'],
          ]}
          value={prefs.cardLang}
          onChange={(value) => setCardLang(value as 'ES-LATAM' | 'EN')}
        />
        <SelectorRow label="Moneda" value={prefs.currency} onPress={() => setPicker('currency')} />
        <SelectorRow label="País" value={countryLabel(country)} onPress={() => setPicker('country')} />
      </Card>
      <Card>
        <LinkRow label="Términos" onPress={() => void Linking.openURL('https://kardexia.app/terminos')} />
        <View style={[styles.sep, { backgroundColor: colors.borderSubtle }]} />
        <LinkRow label="Privacidad" onPress={() => void Linking.openURL('https://kardexia.app/privacidad')} />
        <Body muted>{`Versión ${Application.nativeApplicationVersion ?? '0.1.0'}`}</Body>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button label="Cerrar sesión" variant="ghost" busy={busy} onPress={() => void signOut()} />
      </Card>
      <DeleteAccount onDeleted={() => router.replace('/acceso')} />
      <OptionSheet
        visible={picker === 'currency'}
        title="Moneda"
        options={DISPLAY_CURRENCIES.map((code) => [code, code])}
        value={prefs.currency}
        onPick={(value) => {
          setCurrency(value as typeof prefs.currency)
          setPicker(null)
        }}
        onClose={() => setPicker(null)}
      />
      <OptionSheet
        visible={picker === 'country'}
        title="País"
        options={COUNTRY_OPTIONS.map((item) => [item.code, item.label])}
        value={country}
        onPick={(value) => {
          setCountry(value)
          setPicker(null)
        }}
        onClose={() => setPicker(null)}
      />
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

function CompactChoice({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: [string, string][]
  value: string
  onChange: (value: string) => void
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.compactRow}>
      <Text style={[type.label, styles.compactLabel, { color: colors.textPrimary }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.compactChoices}>
        {options.map(([id, name]) => {
          const active = id === value
          return (
            <Pressable key={id} onPress={() => onChange(id)} style={[styles.compactTab, { backgroundColor: active ? colors.accentBg : colors.bgSubtle }]}>
              <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary }]} numberOfLines={1}>
                {name}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function SelectorRow({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.selector}>
      <Text style={[type.label, { color: colors.textPrimary }]}>{label}</Text>
      <View style={styles.selectorValue}>
        <Text style={[type.body, { color: colors.textSecondary }]}>{value}</Text>
        <Text style={[type.title, { color: colors.textSecondary }]}>›</Text>
      </View>
    </Pressable>
  )
}

function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={styles.selector}>
      <Text style={[type.label, { color: colors.textPrimary }]}>{label}</Text>
      <Text style={[type.title, { color: colors.textSecondary }]}>›</Text>
    </Pressable>
  )
}

function OptionSheet({
  visible,
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  visible: boolean
  title: string
  options: [string, string][]
  value: string
  onPick: (value: string) => void
  onClose: () => void
}) {
  const { colors } = useTheme()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Cerrar" style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]} onPress={() => undefined}>
          <Text style={[type.label, { color: colors.textSecondary }]}>{title}</Text>
          {options.map(([id, name]) => {
            const active = id === value
            return (
              <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => onPick(id)} style={styles.sheetItem}>
                <Text style={[type.body, { color: colors.textPrimary, fontFamily: active ? fonts.bold : fonts.body }]}>{name}</Text>
                {active ? <Ionicons name="checkmark" size={18} color={colors.accentText} /> : null}
              </Pressable>
            )
          })}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexGrow: 0, gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  bodyScroll: { flex: 1 },
  body: { flexGrow: 1, gap: space.lg, justifyContent: 'flex-start', padding: space.lg, paddingBottom: space.xxl },
  compactRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 44 },
  compactLabel: { flexShrink: 0 },
  compactChoices: { flex: 1, flexDirection: 'row', flexWrap: 'nowrap', gap: 6, justifyContent: 'flex-end' },
  compactTab: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  selector: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  selectorValue: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  sheetBackdrop: { backgroundColor: 'rgba(0,0,0,0.45)', flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.container, borderTopRightRadius: radius.container, borderWidth: 1, gap: space.sm, padding: space.lg, paddingBottom: space.xxl },
  sheetItem: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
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
