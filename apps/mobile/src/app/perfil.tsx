import { COUNTRY_OPTIONS } from '@kardexia/shared/account/country'
import { DISPLAY_CURRENCIES, formatMarketPrice } from '@kardexia/shared/pricing/currency'
import { friendlyAuthError } from '@kardexia/shared'
import { friendlyError } from '@kardexia/shared/text/friendlyError'
import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useProfileAccount, refreshProfileAccount, refreshStoreAccount, type ProfileAccount } from '../account/profileAccount'
import { useProPaywall } from '../account/proPaywall'
import { proManageKind, proTabButton, proTabDetail, proTabTitle, storeSubscriptionsUrl } from '../account/proStatus'
import { useAuth } from '../auth/AuthProvider'
import { SignInPrompt } from '../components/SignInPrompt'
import { DeleteAccount } from '../components/DeleteAccount'
import { Sheet } from '../components/kit'
import { BackLink, Body, Button, Card, ConfirmDialog, EmptyState, Field, KeyboardSpace, LoadError, Notice, SHEET_SCROLL, Title } from '../components/ui'
import { useOpenLink } from '../components/useOpenLink'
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

  useEffect(() => {
    if (!session?.user.id) return
    void refreshProfileAccount(session.user.id)
    void refreshStoreAccount(session.user.id)
  }, [session?.user.id])

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <KeyboardSpace sheet>
        {/* Fondo sólido y borde: al bajar, las tarjetas pasan por debajo sin mezclarse con la cápsula. */}
        <View style={[styles.header, { backgroundColor: colors.bgBase, borderBottomColor: colors.borderSubtle }]}>
          <BackLink />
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
        <ScrollView {...SHEET_SCROLL} style={styles.bodyScroll} contentContainerStyle={styles.body}>
          {loading ? <Body muted>Revisando tu sesión…</Body> : null}
          {session && account.roleFailed ? (
            <LoadError message="No pude revisar tu plan. Revisa tu conexión." onRetry={() => void refreshProfileAccount(session.user.id)} />
          ) : null}
          {!loading && !session ? <SignInPrompt lead="Entra para guardar carpetas, cambios y publicaciones." /> : null}
          {session && section === 'resumen' ? <Summary email={session.user.email ?? 'Cuenta sin correo'} account={account} /> : null}
          {session && section === 'tienda' ? (
            <MyStore userId={session.user.id} account={account} />
          ) : null}
          {session && section === 'ajustes' ? <Settings /> : null}
          {session && section === 'pro' ? <ProSection account={account} /> : null}
        </ScrollView>
      </KeyboardSpace>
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
  const planDetail = proTabDetail(admin, account.pro)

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

function MyStore({ userId, account }: { userId: string; account: ProfileAccount }) {
  const { colors } = useTheme()
  const listings = account.listings
  const totals = account.totals
  const canPublish = account.canPublish
  const ready = account.storeReady
  const [removing, setRemoving] = useState<MarketListing | null>(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  async function reload() {
    await refreshStoreAccount(userId)
  }

  async function confirmDelete() {
    if (!removing || removeBusy) return
    setRemoveBusy(true)
    setRemoveError(null)
    try {
      await deleteListing(removing)
      setRemoving(null)
      await reload()
    } catch (reason) {
      setRemoveError(friendlyError(reason, 'No pude eliminar la publicación.'))
    } finally {
      setRemoveBusy(false)
    }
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
        ) : account.storeError ? null : (
          [0, 1, 2, 3].map((item) => <View key={item} style={[styles.stat, styles.statSkeleton, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]} />)
        )}
      </View>
      {account.storeError ? <LoadError message={account.storeError} onRetry={() => void reload()} /> : null}
      {ready && !account.storeError && !canPublish ? <Notice tone="info">Publicar requiere una cuenta de vendedor verificado.</Notice> : null}
      {ready && canPublish ? <NewListingForm userId={userId} contact={account.contact} onCreated={reload} /> : null}
      {ready && !account.storeError && listings.length === 0 ? <EmptyState icon="pricetag-outline" title="Todavía no tienes publicaciones" /> : null}
      {ready && listings.length > 0 ? <Body>Tus publicaciones</Body> : null}
      {listings.map((listing) => (
        <ListingRow
          key={listing.id}
          listing={listing}
          onChanged={reload}
          onDelete={() => {
            setRemoveError(null)
            setRemoving(listing)
          }}
        />
      ))}
      {removing ? (
        <ConfirmDialog
          danger
          title="¿Eliminar la publicación?"
          message={`Se borrará «${removing.title}» con sus fotos. No se puede deshacer.`}
          confirmLabel="Eliminar"
          busy={removeBusy}
          error={removeError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setRemoving(null)}
        />
      ) : null}
    </>
  )
}

/** Una publicación propia. Editar el precio se abre aquí mismo, junto a la publicación que cambia. */
function ListingRow({ listing, onChanged, onDelete }: { listing: MarketListing; onChanged: () => Promise<void>; onDelete: () => void }) {
  const [price, setPrice] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const kind = listing.condition ?? (listing.isGraded ? 'Gradeada' : listing.sealedType)

  async function run(name: string, task: () => Promise<unknown>): Promise<void> {
    if (busy) return
    setBusy(name)
    setError(null)
    try {
      await task()
      setPrice(null)
      await onChanged()
    } catch (reason) {
      setError(friendlyError(reason, 'No pude actualizar la publicación.'))
    } finally {
      setBusy(null)
    }
  }

  function savePrice() {
    const next = parseListingPrice(price ?? '')
    if (next == null) {
      setError('Escribe un precio válido en MXN, mayor que 0.')
      return
    }
    void run('price', () => updateListingPrice(listing.id, next, listing.stock))
  }

  const action = (name: string, label: string, task: () => Promise<unknown>) => (
    <Button label={label} variant="ghost" busy={busy === name} disabled={busy != null} onPress={() => void run(name, task)} />
  )
  return (
    <Card>
      <Body>{listing.title}</Body>
      <Body muted>{[listingStatusLabel(listing.status), listing.language, kind, formatMarketPrice(listing.priceMxn), `${listing.stock} disp.`].filter(Boolean).join(' · ')}</Body>
      {price == null ? (
        <>
          {listing.status === 'paused' ? action('pause', 'Activar', () => setListingPaused(listing.id, false)) : null}
          {listing.status === 'active' ? action('pause', 'Pausar', () => setListingPaused(listing.id, true)) : null}
          <Button
            label="Editar precio"
            variant="ghost"
            disabled={busy != null}
            onPress={() => {
              setError(null)
              setPrice(String(listing.priceMxn))
            }}
          />
          {listing.status === 'expired' || listing.status === 'paused' ? action('renew', 'Renovar', () => renewListing(listing.id)) : null}
          <Button label="Eliminar" variant="ghost" disabled={busy != null} onPress={onDelete} />
        </>
      ) : (
        <>
          <Field label="Precio (MXN)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" autoFocus editable={busy == null} onSubmitEditing={savePrice} />
          <View style={styles.editActions}>
            <View style={styles.editAction}>
              <Button
                label="Cancelar"
                variant="ghost"
                disabled={busy != null}
                onPress={() => {
                  setError(null)
                  setPrice(null)
                }}
              />
            </View>
            <View style={styles.editAction}>
              <Button label="Guardar" busy={busy === 'price'} disabled={!price.trim()} onPress={savePrice} />
            </View>
          </View>
        </>
      )}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Card>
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
  const link = useOpenLink()
  const [picker, setPicker] = useState<'currency' | 'country' | null>(null)

  async function signOut() {
    setBusy(true)
    setError(null)
    try {
      const { error: authError } = await supabase.auth.signOut()
      if (authError) setError(friendlyAuthError(authError))
    } catch (reason) {
      setError(friendlyAuthError(reason))
    } finally {
      setBusy(false)
    }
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
        <LinkRow label="Términos" onPress={() => link.open('https://kardexia.app/terminos')} />
        <View style={[styles.sep, { backgroundColor: colors.borderSubtle }]} />
        <LinkRow label="Privacidad" onPress={() => link.open('https://kardexia.app/privacidad')} />
        <Body muted>{`Versión ${Application.nativeApplicationVersion ?? '1.0.0'}`}</Body>
        {error || link.error ? <Notice tone="error">{(error ?? link.error)!}</Notice> : null}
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
            <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: active }} hitSlop={{ top: 6, bottom: 6 }} onPress={() => onChange(id)} style={[styles.compactTab, { backgroundColor: active ? colors.accentBg : colors.bgSubtle }]}>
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
    <Sheet visible={visible} title={title} onClose={onClose}>
      {options.map(([id, name]) => {
        const active = id === value
        return (
          <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => onPick(id)} style={styles.sheetItem}>
            <Text style={[type.body, { color: colors.textPrimary, fontFamily: active ? fonts.bold : fonts.body }]}>{name}</Text>
            {active ? <Ionicons name="checkmark" size={18} color={colors.accentText} /> : null}
          </Pressable>
        )
      })}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { borderBottomWidth: 1, flexGrow: 0, gap: space.sm, paddingBottom: space.md, paddingHorizontal: space.lg, paddingTop: space.xs, zIndex: 1 },
  bodyScroll: { flex: 1 },
  body: { flexGrow: 1, gap: space.lg, justifyContent: 'flex-start', padding: space.lg, paddingBottom: space.xxl },
  compactRow: { alignItems: 'center', flexDirection: 'row', gap: space.sm, minHeight: 44 },
  compactLabel: { flexShrink: 0 },
  compactChoices: { flex: 1, flexDirection: 'row', flexWrap: 'nowrap', gap: 6, justifyContent: 'flex-end' },
  compactTab: { borderRadius: radius.pill, justifyContent: 'center', minHeight: 32, paddingHorizontal: 10 },
  selector: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  selectorValue: { alignItems: 'center', flexDirection: 'row', gap: 6 },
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
  editActions: { flexDirection: 'row', gap: space.sm },
  editAction: { flex: 1 },
})
