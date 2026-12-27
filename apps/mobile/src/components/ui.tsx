import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/** Fondo base y márgenes seguros. Las pestañas ya reservan el espacio de abajo. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { colors } = useTheme()
  const body = <View style={styles.body}>{children}</View>
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      {scroll ? <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}
    </SafeAreaView>
  )
}

export function Title({ children, lead }: { children: string; lead?: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.titleBlock}>
      <Text accessibilityRole="header" style={[type.display, { color: colors.textPrimary }]}>
        {children}
      </Text>
      {lead ? <Text style={[type.body, { color: colors.textSecondary }]}>{lead}</Text> : null}
    </View>
  )
}

export function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  return <View style={[styles.card, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>{children}</View>
}

export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  const { colors } = useTheme()
  return <Text style={[type.body, { color: muted ? colors.textSecondary : colors.textPrimary }]}>{children}</Text>
}

/** `info` es el aviso neutro de `DESIGN.md`: bloque `bg-subtle` con texto secundario. El rojo es solo para errores. */
export function Notice({ children, tone }: { children: string; tone: 'error' | 'ok' | 'info' }) {
  const { colors } = useTheme()
  if (tone === 'info') {
    return (
      <View style={[styles.info, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
        <Text accessibilityLiveRegion="polite" style={[type.label, { color: colors.textSecondary }]}>
          {children}
        </Text>
      </View>
    )
  }
  return (
    <Text accessibilityLiveRegion="polite" style={[type.label, { color: tone === 'error' ? colors.statusDown : colors.accentText }]}>
      {children}
    </Text>
  )
}

type ButtonProps = {
  label: string
  onPress: () => void
  variant?: 'primary' | 'ghost'
  busy?: boolean
  disabled?: boolean
  singleLine?: boolean
  icon?: ReactNode
}

export function Button({ label, onPress, variant = 'primary', busy = false, disabled = false, singleLine = false, icon }: ButtonProps) {
  const { colors } = useTheme()
  const primary = variant === 'primary'
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? { backgroundColor: colors.accentBg } : { borderColor: colors.borderSubtle, borderWidth: 1 },
        { opacity: off ? 0.55 : pressed ? 0.85 : 1 },
      ]}
    >
      {busy ? <ActivityIndicator color={primary ? colors.accentFg : colors.textPrimary} /> : icon}
      <Text
        style={[type.label, { color: primary ? colors.accentFg : colors.textPrimary, flexShrink: 1 }]}
        numberOfLines={singleLine ? 1 : undefined}
        adjustsFontSizeToFit={singleLine}
        minimumFontScale={singleLine ? 0.75 : undefined}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={8}>
      <Text style={[type.label, { color: colors.accentText }]}>{label}</Text>
    </Pressable>
  )
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.field}>
      <Text style={[type.label, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, type.body, { color: colors.textPrimary, backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}
        {...input}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  body: { flex: 1, gap: space.lg, padding: space.lg },
  titleBlock: { gap: space.xs, marginBottom: space.sm },
  card: { borderRadius: radius.card, borderWidth: 1, gap: space.sm, padding: space.lg },
  info: { borderRadius: radius.card, borderWidth: 1, paddingHorizontal: space.md, paddingVertical: space.sm },
  button: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.xl,
  },
  field: { gap: space.xs },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 48, paddingHorizontal: space.md },
})
