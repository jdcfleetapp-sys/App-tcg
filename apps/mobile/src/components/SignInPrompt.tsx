import Ionicons from '@expo/vector-icons/Ionicons'
import { FREE_DAILY_SCANS } from '@kardexia/shared/account/proAccess'
import { FREE_BINDER_LIMIT } from '@kardexia/shared/collection/binders'
import { useRouter } from 'expo-router'
import type { ComponentProps } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useAuth } from '../auth/AuthProvider'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Body, Button } from './ui'

type Place = 'perfil' | 'carpetas' | 'cambios' | 'mercado' | 'escanear' | 'watchlist'

/** Qué se desbloquea en cada sección al entrar. */
const PLACES: Record<Place, { icon: ComponentProps<typeof Ionicons>['name']; title: string; bullets: [string, string, string] }> = {
  perfil: {
    icon: 'person-outline',
    title: 'Tu cuenta Kardexia',
    bullets: ['Guarda tu colección y ábrela también en la web', 'Sigue el precio de tus cartas favoritas', 'Edita tu nombre y tu foto'],
  },
  carpetas: {
    icon: 'albums-outline',
    title: 'Tu colección, valuada',
    bullets: [`Crea hasta ${FREE_BINDER_LIMIT} carpetas gratis`, 'Ve cuánto vale cada carpeta', 'Compártelas con un enlace si quieres'],
  },
  cambios: {
    icon: 'swap-horizontal-outline',
    title: 'Cambios justos',
    bullets: ['Suma lo que das y lo que recibes', 'Ve la diferencia al instante', 'Usa cartas de tus carpetas o de la búsqueda'],
  },
  mercado: {
    icon: 'storefront-outline',
    title: 'Compra directo a vendedores',
    bullets: ['Ve cartas publicadas por vendedores verificados', 'Encuentra tiendas de tu estado', 'Contacta por WhatsApp o por su enlace'],
  },
  escanear: {
    icon: 'scan-outline',
    title: 'Escanea tus cartas',
    bullets: [`${FREE_DAILY_SCANS} lecturas gratis al día`, 'Identifica la carta y su precio', 'Guárdala directo en tu carpeta'],
  },
  watchlist: {
    icon: 'eye-outline',
    title: 'Sigue tus cartas',
    bullets: ['Guarda las cartas que te interesan', 'Ve su variación de 30 días', 'Ábrelas desde aquí cuando quieras'],
  },
}

/** Tarjeta de una sección que necesita cuenta, centrada en el alto que quede libre. */
export function SignInPrompt({ place }: { place: Place }) {
  const router = useRouter()
  const { colors } = useTheme()
  const { loading } = useAuth()
  // Al abrir la app la sesión tarda un instante: pedir que entre a quien ya entró sería un estado falso.
  if (loading) return <Body muted>Revisando tu sesión…</Body>
  const { icon, title, bullets } = PLACES[place]
  return (
    <View style={styles.space}>
      <View style={[styles.card, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
        <View style={[styles.icon, { backgroundColor: `${colors.accentBg}24`, borderColor: `${colors.accentBg}66` }]}>
          <Ionicons name={icon} size={40} color={colors.accentText} />
        </View>
        <Text accessibilityRole="header" style={[type.title, styles.title, { color: colors.textPrimary }]}>
          {title}
        </Text>
        <View style={styles.bullets}>
          {bullets.map((bullet) => (
            <View key={bullet} style={styles.bullet}>
              <Ionicons name="checkmark-circle" size={20} color={colors.accentText} />
              <Text style={[type.body, styles.bulletText, { color: colors.textPrimary }]}>{bullet}</Text>
            </View>
          ))}
        </View>
        <View style={styles.actions}>
          <Button label="Iniciar sesión" onPress={() => router.push('/acceso')} />
          <Button label="Crear cuenta" variant="ghost" onPress={() => router.push({ pathname: '/acceso', params: { mode: 'signup' } })} />
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  space: { flexGrow: 1, justifyContent: 'center' },
  card: { borderRadius: radius.container, borderWidth: 1, gap: space.lg, padding: space.xl },
  icon: { alignItems: 'center', alignSelf: 'center', borderRadius: radius.pill, borderWidth: 1, height: 88, justifyContent: 'center', width: 88 },
  title: { textAlign: 'center' },
  bullets: { gap: space.md },
  bullet: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm },
  bulletText: { flex: 1 },
  actions: { gap: space.sm, paddingTop: space.xs },
})
