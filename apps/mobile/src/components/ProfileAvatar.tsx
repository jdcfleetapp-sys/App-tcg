import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { refreshProfileAccount, useProfileAccount } from '../account/profileAccount'
import { useAuth } from '../auth/AuthProvider'
import { type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/** Avatar circular del encabezado. Abre Perfil a pantalla completa. */
export function ProfileAvatar() {
  const router = useRouter()
  const { colors } = useTheme()
  const { session } = useAuth()
  const account = useProfileAccount()
  const email = session?.user.email ?? ''
  const profile = account.profile
  const displayName = profile?.displayName?.trim() || ''
  const named = Boolean(displayName) && displayName.toLowerCase() !== email.toLowerCase()
  const initial = (named ? displayName : email || 'P').slice(0, 1).toUpperCase()
  const photo = profile?.avatarUrl

  useEffect(() => {
    if (session?.user.id && !account.roleReady) void refreshProfileAccount(session.user.id)
  }, [account.roleReady, session?.user.id])

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Perfil"
      hitSlop={6}
      onPress={() => router.push('/perfil')}
      style={[styles.hit, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={styles.photo} cachePolicy="memory-disk" />
      ) : (
        <Text style={[type.label, { color: colors.textPrimary }]}>{initial}</Text>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  hit: { alignItems: 'center', borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', overflow: 'hidden', width: 36 },
  photo: { height: 36, width: 36 },
})
