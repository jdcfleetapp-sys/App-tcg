import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { sessionFromRedirect } from '../auth/googleAuth'
import { useTheme } from '../theme/useTheme'

/** Si el sistema abre `kardexia://auth-callback` fuera del navegador de sesión, completa el acceso. */
export default function AuthCallbackScreen() {
  const router = useRouter()
  const { colors } = useTheme()
  const params = useLocalSearchParams<Record<string, string | string[]>>()
  const query = Object.entries(params)
    .flatMap(([key, value]) => (typeof value === 'string' ? [[key, value] as const] : []))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')

  useEffect(() => {
    const url = `kardexia://auth-callback${query ? `?${query}` : ''}`
    void sessionFromRedirect(url)
      .catch(() => undefined)
      .finally(() => router.replace('/'))
  }, [query, router])

  return (
    <View style={{ alignItems: 'center', backgroundColor: colors.bgBase, flex: 1, justifyContent: 'center' }}>
      <ActivityIndicator color={colors.accentText} />
    </View>
  )
}
