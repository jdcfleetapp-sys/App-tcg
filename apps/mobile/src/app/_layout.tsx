// Primero: configura el código compartido antes de que otro módulo lo use.
import { hydrateStorage } from '../lib/platform'
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular'
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium'
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold'
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold'
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk/600SemiBold'
import { SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk/700Bold'
import { useFonts } from 'expo-font'
import { NavigationBar } from 'expo-navigation-bar'
import { Stack } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect, useRef, useState } from 'react'
import { ProPaywallProvider } from '../account/proPaywall'
import { AuthProvider, useAuth } from '../auth/AuthProvider'
import { clearProfileAccount } from '../account/profileAccount'
import { clearBinders } from '../collection/binderStore'
import { startUserSession } from '../collection/prefetchUser'
import { clearQuoteMemory } from '../collection/useBinderQuotes'
import { clearUserSnapshot } from '../collection/userSnapshot'
import { syncPurchasesUser } from '../lib/purchases'
import { loadPreferences } from '../prefs/preferences'
import { bindScanUser, startScanSession } from '../scanner/scanSession'
import { loadThemePreference } from '../theme/themePreference'
import { useTheme } from '../theme/useTheme'
import { loadTrade } from '../trade/tradeStore'

// Sin esto se ve un cuadro con la fuente del sistema antes de Space Grotesk e Inter.
void SplashScreen.preventAutoHideAsync().catch(() => undefined)

function RootStack() {
  const { scheme, colors } = useTheme()
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const binderUser = useRef<string | null>(null)

  useEffect(() => {
    if (userId) void startUserSession(userId)
    else {
      const previous = binderUser.current
      clearBinders()
      clearQuoteMemory()
      clearProfileAccount()
      if (previous) void clearUserSnapshot(previous)
    }
    binderUser.current = userId
    bindScanUser(userId)
    void syncPurchasesUser(userId)
  }, [userId])

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bgBase).catch(() => undefined)
  }, [colors.bgBase])

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Android dibuja de borde a borde: la barra del sistema toma el fondo de la pantalla y aquí se elige el color de sus íconos. */}
      <NavigationBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgBase } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="revisar" options={{ gestureEnabled: false }} />
        <Stack.Screen
          name="carta/[id]"
          options={{
            presentation: 'fullScreenModal',
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: colors.bgBase },
          }}
        />
        <Stack.Screen name="expansiones/[id]" />
        <Stack.Screen name="carpetas/[id]" />
        <Stack.Screen name="perfil" />
        <Stack.Screen name="watchlist" />
        {/* La animación de Android mezcla las dos pantallas con transparencia; al deslizar, Mi perfil se mantiene opaca. */}
        <Stack.Screen name="mi-perfil" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="auth-callback" />
        <Stack.Screen name="restablecer-contrasena" />
        {/* Con sesión abierta, la pantalla de acceso regresa a las pestañas. */}
        <Stack.Protected guard={!session} redirectTo="(tabs)">
          <Stack.Screen name="acceso" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  })
  const [storageReady, setStorageReady] = useState(false)
  // Si una fuente no carga, la app abre con la del sistema en vez de quedarse en la portada.
  const ready = (fontsLoaded || fontError != null) && storageReady

  useEffect(() => {
    void hydrateStorage().then(() => {
      loadPreferences()
      loadThemePreference()
      loadTrade()
      startScanSession()
      setStorageReady(true)
    })
  }, [])

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined)
  }, [ready])

  if (!ready) return null
  return (
    <AuthProvider>
      <ProPaywallProvider>
        <RootStack />
      </ProPaywallProvider>
    </AuthProvider>
  )
}
