import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { ProfileAvatar } from './ProfileAvatar'

/** Título de una pestaña con el avatar de Perfil a la derecha. Todas lo usan, así queda siempre en el mismo sitio. */
export function TabHeader({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[type.display, styles.title, { color: colors.textPrimary }]} numberOfLines={1}>
          {title}
        </Text>
        {action}
        <ProfileAvatar />
      </View>
      {lead ? <Text style={[type.body, { color: colors.textSecondary }]}>{lead}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: space.xs },
  row: { alignItems: 'center', flexDirection: 'row', gap: space.lg, minHeight: 44 },
  title: { flex: 1 },
})
