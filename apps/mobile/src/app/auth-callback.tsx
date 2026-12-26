import * as Linking from 'expo-linking'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { sessionFromRedirect } from '../auth/googleAuth'
import { useTheme } from '../theme/useTheme'

WebBrowser.maybeCompleteAuthSession()

/** Recibe `/auth-callback` (Expo Go `exp://` o `kardexia://`) y vuelve a la app al guardar la sesión. */
export default function AuthCallbackScreen() {
  const router = useRouter()
  const { colors } = useTheme()
  const linkingUrl = Linking.useLinkingURL()
  const params = useLocalSearchParams<Record<string, string | string[]>>()
  const query = Object.entries(params)
    .flatMap(([key, value]) => (typeof value === 'string' ? [[key, value] as const] : []))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')

  useEffect(() => {
    let active = true
    const fallback = query ? `kardexia://auth-callback?${query}` : null
    const url = linkingUrl && linkingUrl.includes('auth-callback') ? linkingUrl : fallback
    void (async () => {
      try {
        if (url) await sessionFromRedirect(url)
      } catch {
        // `signInWithGoogle` puede haber canjeado ya el mismo código.
      }
      if (active) router.replace('/')
    })()
    return () => {
      active = false
    }
  }, [linkingUrl, query, router])

  return (
    <View style={{ alignItems: 'center', backgroundColor: colors.bgBase, flex: 1, justifyContent: 'center' }}>
      <ActivityIndicator color={colors.accentText} />
    </View>
  )
}
