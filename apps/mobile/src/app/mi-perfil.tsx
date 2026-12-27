import * as ImagePicker from 'expo-image-picker'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { patchProfileAccount, refreshProfileAccount, useProfileAccount } from '../account/profileAccount'
import { cleanDisplayName, DISPLAY_NAME_MAX, isDisplayName } from '../account/displayName'
import { useAuth } from '../auth/AuthProvider'
import { Body, Button, Card, Field, Notice, Title } from '../components/ui'
import { saveDisplayName, uploadAvatar } from '../market/api'
import { space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

export default function MyProfileScreen() {
  const router = useRouter()
  const { colors } = useTheme()
  const { session } = useAuth()
  const account = useProfileAccount()
  const email = session?.user.email ?? 'Cuenta sin correo'
  const profile = account.profile
  const [name, setName] = useState<string | null>(null)
  const shownName = name ?? profile?.displayName ?? ''
  const [busy, setBusy] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const avatar = profile?.personalAvatarUrl || profile?.avatarUrl
  const initial = (shownName.trim() || email).slice(0, 1).toUpperCase()
  const dirty = shownName.trim() !== (profile?.displayName ?? '').trim()

  async function saveName() {
    if (!session?.user.id) return
    const next = cleanDisplayName(shownName)
    if (next && !isDisplayName(next)) {
      setNotice({ tone: 'error', text: `Usa de 2 a ${DISPLAY_NAME_MAX} caracteres: letras, números, espacios, puntos o guiones.` })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      await saveDisplayName(session.user.id, next || null)
      if (profile) patchProfileAccount({ ...profile, displayName: next || null })
      await refreshProfileAccount(session.user.id)
      setNotice({ tone: 'ok', text: 'Guardado.' })
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'No pude guardarlo.' })
    } finally {
      setBusy(false)
    }
  }

  async function changePhoto() {
    if (!session?.user.id) return
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (!permission.granted) {
      setNotice({ tone: 'error', text: 'Activa el permiso de galería para cambiar la foto.' })
      return
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: true, aspect: [1, 1] })
    const uri = result.canceled ? null : result.assets[0]?.uri
    if (!uri) return
    setPhotoBusy(true)
    setNotice(null)
    try {
      const url = await uploadAvatar(session.user.id, uri)
      if (profile) patchProfileAccount({ ...profile, avatarUrl: url, personalAvatarUrl: url })
      await refreshProfileAccount(session.user.id)
      setNotice({ tone: 'ok', text: 'Foto actualizada.' })
    } catch (reason) {
      setNotice({ tone: 'error', text: reason instanceof Error ? reason.message : 'No pude subir la foto.' })
    } finally {
      setPhotoBusy(false)
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => router.back()} hitSlop={10}>
          <Text style={[type.label, { color: colors.accentText }]}>← Volver</Text>
        </Pressable>
        <Title>Mi perfil</Title>
      </View>
      <View style={styles.body}>
        <Card>
          <Pressable accessibilityRole="button" accessibilityLabel="Cambiar foto" onPress={() => void changePhoto()} style={styles.photo}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} cachePolicy="memory-disk" />
            ) : (
              <View style={[styles.avatar, styles.initial, { backgroundColor: colors.bgSubtle }]}>
                <Text style={[type.title, { color: colors.textPrimary }]}>{initial}</Text>
              </View>
            )}
            <Body muted>{photoBusy ? 'Guardando…' : 'Cambiar foto'}</Body>
          </Pressable>
          <Field label="Nombre visible" value={shownName} onChangeText={setName} placeholder="Cómo quieres aparecer" />
          <Body muted>Correo</Body>
          <Body>{email}</Body>
          {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
          <View pointerEvents={dirty ? 'auto' : 'none'} style={{ opacity: dirty ? 1 : 0.45 }}>
            <Button label="Guardar" busy={busy} onPress={() => void saveName()} />
          </View>
        </Card>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md },
  body: { gap: space.lg, padding: space.lg },
  photo: { alignItems: 'center', gap: space.sm },
  avatar: { borderRadius: 40, height: 80, width: 80 },
  initial: { alignItems: 'center', justifyContent: 'center' },
})
