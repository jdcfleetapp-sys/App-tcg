import { COUNTRY_OPTIONS } from '@kardexia/shared/account/country'
import { DISPLAY_CURRENCIES, formatMarketPrice } from '@kardexia/shared/pricing/currency'
import { friendlyAuthError } from '@kardexia/shared'
import { sellerStoreTotals } from '@kardexia/shared/market/sellerStats'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Application from 'expo-application'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { usePlan } from '../../account/usePlan'
import { useProPaywall } from '../../account/proPaywall'
import { useAuth } from '../../auth/AuthProvider'
import { SignInPrompt } from '../../components/SignInPrompt'
import { Body, Button, Card, Field, Notice, Screen, Title } from '../../components/ui'
import {
  canPublishListings,
  createListing,
  getMyProfile,
  getSellerStatsSummary,
  isAdminAccount,
  listMyListings,
  renewListing,
  setListingPaused,
  updateListingPrice,
  type MyProfile,
} from '../../market/api'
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
  const [section, setSection] = useState<Section>('resumen')

  return (
    <Screen>
      <Title>Perfil</Title>
      {supabaseConfigError ? <Notice tone="error">{supabaseConfigError}</Notice> : null}
      {loading ? <Body muted>Revisando tu sesión…</Body> : null}
      {!loading && !session ? <SignInPrompt lead="Entra para guardar carpetas, cambios y publicaciones." /> : null}
      {session ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segmentWrap}>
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
          {section === 'resumen' ? <Summary userId={session.user.id} email={session.user.email ?? 'Cuenta sin correo'} /> : null}
          {section === 'tienda' ? <MyStore userId={session.user.id} /> : null}
          {section === 'ajustes' ? <Settings /> : null}
          {section === 'pro' ? <ProSection /> : null}
        </>
      ) : null}
    </Screen>
  )
}

function Summary({ userId, email }: { userId: string; email: string }) {
  const router = useRouter()
  const plan = usePlan()
  const paywall = useProPaywall()
  const { colors } = useTheme()
  const [profile, setProfile] = useState<MyProfile | null>(null)
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    void getMyProfile(userId).then(setProfile).catch(() => setProfile(null))
    void isAdminAccount().then(setAdmin)
  }, [userId])

  const badge = admin ? 'Admin' : plan.pro ? 'PRO' : 'Gratis'
  const displayName = profile?.displayName?.trim() || ''
  const named = Boolean(displayName) && displayName.toLowerCase() !== email.toLowerCase()
  const initial = (named ? displayName : email).slice(0, 1).toUpperCase()
  const planDetail = admin || plan.pro ? 'Escaneos ilimitados · Escaneo de página · Carpetas ilimitadas' : 'Página de carpeta, 50 lecturas diarias y carpetas ilimitadas.'

  return (
    <>
      <Card>
        <View style={styles.account}>
          {profile?.avatarUrl ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} /> : (
            <View style={[styles.avatar, styles.initial, { backgroundColor: colors.bgSubtle }]}>
              <Text style={[type.title, { color: colors.textPrimary }]}>{initial}</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.label, { color: colors.textPrimary }]}>{named ? displayName : email}</Text>
            {named ? <Body muted>{email}</Body> : null}
            <View style={[styles.planBadge, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
              <Text style={[type.caption, { color: colors.accentText }]}>{badge}</Text>
            </View>
          </View>
        </View>
      </Card>
      <Card>
        <AccessRow icon="swap-horizontal-outline" title="Cambios" subtitle="Arma un trato y compara Mercado y efectivo" onPress={() => router.push('/cambios')} />
        <View style={[styles.sep, { backgroundColor: colors.borderSubtle }]} />
        <AccessRow icon="eye-outline" title="Watchlist" subtitle="Sigue la variación de 30 días" onPress={() => router.push('/watchlist')} />
      </Card>
      {plan.ready && !plan.pro && !admin ? (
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

function MyStore({ userId }: { userId: string }) {
  const [listings, setListings] = useState<MarketListing[] | null>(null)
  const [totals, setTotals] = useState({ views: 0, whatsappClicks: 0, linkClicks: 0, active: 0 })
  const [canPublish, setCanPublish] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [editing, setEditing] = useState<MarketListing | null>(null)

  async function reload() {
    try {
      const [mine, stats, publish] = await Promise.all([listMyListings(userId), getSellerStatsSummary().catch(() => ({})), canPublishListings()])
      setListings(mine)
      setTotals(sellerStoreTotals(stats, mine))
      setCanPublish(publish)
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude cargar tu tienda.')
    }
  }

  useEffect(() => {
    let live = true
    void Promise.all([listMyListings(userId), getSellerStatsSummary().catch(() => ({})), canPublishListings()])
      .then(([mine, stats, publish]) => {
        if (!live) return
        setListings(mine)
        setTotals(sellerStoreTotals(stats, mine))
        setCanPublish(publish)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (live) setError(reason instanceof Error ? reason.message : 'No pude cargar tu tienda.')
      })
    return () => {
      live = false
    }
  }, [userId])

  async function saveNew() {
    try {
      await createListing({
        id: Crypto.randomUUID(),
        userId,
        category: 'card',
        title: title.trim(),
        cardId: null,
        setName: null,
        localId: null,
        officialImageUrl: null,
        binderCardId: null,
        language: 'ES-LATAM',
        condition: 'NM',
        variant: 'normal',
        isGraded: false,
        gradingCompany: null,
        grade: null,
        sealedType: null,
        packCount: null,
        description: null,
        priceMxn: Number(price) || null,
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
      await reload()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pude crear la publicación.')
    }
  }

  return (
    <>
      <View style={styles.stats}>
        <Stat label="Vistas" value={totals.views} />
        <Stat label="Clics a WhatsApp" value={totals.whatsappClicks} />
        <Stat label="Clics a enlace" value={totals.linkClicks} />
        <Stat label="Activas" value={totals.active} />
      </View>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!canPublish ? <Notice tone="info">Publicar requiere una cuenta de vendedor verificado.</Notice> : null}
      {canPublish ? (
        <Card>
          <Field label="Nueva publicación" value={title} onChangeText={setTitle} placeholder="Nombre de la carta" />
          <Field label="Precio (MXN)" value={price} onChangeText={setPrice} keyboardType="numeric" />
          <Button label="Crear publicación" onPress={() => void saveNew()} disabled={!title.trim()} />
        </Card>
      ) : null}
      {(listings ?? []).map((listing) => (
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
              void updateListingPrice(editing.id, Number(price) || editing.priceMxn, editing.stock).then(() => {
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
    </>
  )
}

function ProSection() {
  const plan = usePlan()
  const paywall = useProPaywall()
  return (
    <Card>
      <Body>{plan.pro ? 'Tu suscripción PRO está activa.' : 'Kardexia PRO'}</Body>
      <Body muted>Escaneo de Página, 50 lecturas diarias y carpetas ilimitadas.</Body>
      <Button label={plan.pro ? 'Administrar PRO' : 'Ver Kardexia PRO'} onPress={paywall.open} />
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
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tab: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.sm },
  segmentWrap: { flexGrow: 1 },
  segmentInner: { minWidth: '100%' },
  account: { alignItems: 'center', flexDirection: 'row', gap: space.md },
  avatar: { borderRadius: 24, height: 48, width: 48 },
  initial: { alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { borderRadius: radius.card, borderWidth: 1, flexGrow: 1, gap: 2, minWidth: '45%', padding: space.md },
  planBadge: { alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 2 },
  planHead: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  access: { alignItems: 'center', flexDirection: 'row', gap: space.md, minHeight: 52 },
  accessIcon: { alignItems: 'center', borderRadius: radius.pill, height: 36, justifyContent: 'center', width: 36 },
  sep: { height: StyleSheet.hairlineWidth },
})
