import Ionicons from '@expo/vector-icons/Ionicons'
import { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { useAuth } from '../auth/AuthProvider'
import { openBinder, useBinders } from '../collection/binderStore'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Sheet } from './kit'

/** A qué carpeta van el `+` y el `- 1 +` de las cartas. Con más de una, se cambia desde aquí. */
export function ActiveFolderBar() {
  const { session } = useAuth()
  const { binders, active } = useBinders()
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  if (!session || !active) return null
  const many = binders.length > 1
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={many ? `Carpeta activa: ${active.name}. Cambiar` : `Carpeta activa: ${active.name}`}
        disabled={!many}
        hitSlop={6}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.bar, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, opacity: pressed ? 0.75 : 1 }]}
      >
        <Ionicons name="folder-open-outline" size={15} color={colors.textSecondary} />
        <Text style={[type.caption, { color: colors.textSecondary }]}>Agregando a</Text>
        <Text style={[type.label, styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
          {active.name}
        </Text>
        {many ? <Ionicons name="chevron-down" size={14} color={colors.textSecondary} /> : null}
      </Pressable>
      <Sheet visible={open} title="Carpeta activa" onClose={() => setOpen(false)}>
        {binders.map((binder) => {
          const chosen = binder.id === active.id
          return (
            <Pressable
              key={binder.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: chosen }}
              onPress={() => {
                setOpen(false)
                if (!chosen) void openBinder(binder.id)
              }}
              style={[styles.option, { backgroundColor: chosen ? colors.bgSubtle : colors.bgSurface, borderColor: chosen ? colors.accentText : colors.borderSubtle }]}
            >
              <Text style={[type.body, styles.name, { color: colors.textPrimary }]} numberOfLines={2}>
                {binder.name}
              </Text>
              {chosen ? <Ionicons name="checkmark" size={18} color={colors.accentText} /> : null}
            </Pressable>
          )
        })}
      </Sheet>
    </>
  )
}

const styles = StyleSheet.create({
  bar: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.xs,
    maxWidth: '100%',
    minHeight: 32,
    paddingHorizontal: space.md,
  },
  name: { flexShrink: 1 },
  option: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, flexDirection: 'row', gap: space.sm, minHeight: 52, padding: space.md },
})
