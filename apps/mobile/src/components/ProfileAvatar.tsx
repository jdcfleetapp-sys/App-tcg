import Ionicons from '@expo/vector-icons/Ionicons'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { avatarView } from '../account/avatarView'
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
  const view = avatarView(session?.user ?? null, account)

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
      {view.kind === 'photo' ? <Image source={{ uri: view.uri }} style={styles.photo} cachePolicy="memory-disk" /> : null}
      {view.kind === 'initial' ? <Text style={[type.label, { color: colors.textPrimary }]}>{view.text}</Text> : null}
      {view.kind === 'icon' ? <Ionicons name="person-outline" size={18} color={colors.textSecondary} /> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  hit: { alignItems: 'center', borderRadius: 18, borderWidth: 1, height: 36, justifyContent: 'center', overflow: 'hidden', width: 36 },
  photo: { height: 36, width: 36 },
})
