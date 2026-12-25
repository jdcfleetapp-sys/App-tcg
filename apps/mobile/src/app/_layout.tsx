import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { AuthProvider, useAuth } from '../auth/AuthProvider'
import { useTheme } from '../theme/useTheme'

function RootStack() {
  const { scheme, colors } = useTheme()
  const { session } = useAuth()

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bgBase).catch(() => undefined)
  }, [colors.bgBase])

  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bgBase } }}>
        <Stack.Screen name="(tabs)" />
        {/* Con sesión abierta, la pantalla de acceso regresa a las pestañas. */}
        <Stack.Protected guard={!session} redirectTo="(tabs)">
          <Stack.Screen name="acceso" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
    </>
  )
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootStack />
    </AuthProvider>
  )
}
