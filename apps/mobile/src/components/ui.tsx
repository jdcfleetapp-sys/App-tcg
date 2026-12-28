import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { palette, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/**
 * Sube el contenido cuando aparece el teclado. Android dibuja de borde a borde y ya no encoge la ventana, así que
 * también necesita `padding`. En una hoja de iOS (`sheet`) la posición del teclado no coincide con la de la ventana:
 * ahí lo resuelve el propio `ScrollView` con `SHEET_SCROLL`.
 */
export function KeyboardSpace({ children, sheet = false }: { children: ReactNode; sheet?: boolean }) {
  return (
    <KeyboardAvoidingView behavior="padding" enabled={!(sheet && Platform.OS === 'ios')} style={styles.screen}>
      {children}
    </KeyboardAvoidingView>
  )
}

/** Para el `ScrollView` de una hoja: en iOS deja a la vista el campo que se está escribiendo. */
export const SHEET_SCROLL = { automaticallyAdjustKeyboardInsets: Platform.OS === 'ios', keyboardShouldPersistTaps: 'handled' } as const

/** Fondo base y márgenes seguros. Las pestañas ya reservan el espacio de abajo. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { colors } = useTheme()
  const body = <View style={styles.body}>{children}</View>
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.bgBase }]}>
      <KeyboardSpace>{scroll ? <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">{body}</ScrollView> : body}</KeyboardSpace>
    </SafeAreaView>
  )
}

/** `← Volver` de 44 px. Sin pantalla anterior (se abrió por un enlace), lleva a Explorar. */
export function BackLink({ onPress, disabled = false }: { onPress?: () => void; disabled?: boolean }) {
  const router = useRouter()
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Volver"
      disabled={disabled}
      hitSlop={{ left: 12, right: 12 }}
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      style={styles.back}
    >
      <Text style={[type.label, styles.backText, { color: disabled ? colors.textSecondary : colors.accentText }]}>← Volver</Text>
    </Pressable>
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
  /** `danger` es para borrar o descartar algo que no se recupera; `exit`, rojo suave, para cerrar sesión. */
  variant?: 'primary' | 'ghost' | 'danger' | 'exit'
  busy?: boolean
  disabled?: boolean
  singleLine?: boolean
  icon?: ReactNode
}

export function Button({ label, onPress, variant = 'primary', busy = false, disabled = false, singleLine = false, icon }: ButtonProps) {
  const { colors } = useTheme()
  const off = disabled || busy
  // Apagado: superficie gris con texto gris. Bajar la opacidad dejaba texto negro sobre verde apagado.
  const tone = off
    ? { bg: colors.bgSubtle, border: colors.borderSubtle, text: colors.textSecondary }
    : variant === 'primary'
      ? { bg: colors.accentBg, border: colors.accentBg, text: colors.accentFg }
      : variant === 'danger'
        ? { bg: DANGER_BG, border: DANGER_BG, text: '#FFFFFF' }
        : variant === 'exit'
          ? { bg: 'transparent', border: `${colors.statusDown}66`, text: colors.statusDown }
          : { bg: 'transparent', border: colors.borderSubtle, text: colors.textPrimary }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: tone.bg, borderColor: tone.border, opacity: pressed ? 0.85 : 1 }]}
    >
      {busy ? <ActivityIndicator color={tone.text} /> : icon}
      <Text
        style={[type.label, { color: tone.text, flexShrink: 1, textAlign: 'center' }]}
        numberOfLines={singleLine ? 1 : undefined}
        adjustsFontSizeToFit={singleLine}
        minimumFontScale={singleLine ? 0.75 : undefined}
      >
        {label}
      </Text>
    </Pressable>
  )
}

/** `Cerrar` (o `Listo`) de una hoja, con 44 px de alto. */
export function CloseLink({ label = 'Cerrar', onPress, disabled = false }: { label?: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} hitSlop={{ left: 8, right: 8 }} onPress={onPress} style={styles.close}>
      <Text style={[type.label, { color: disabled ? colors.textSecondary : colors.accentText, fontSize: 15, lineHeight: 20 }]}>{label}</Text>
    </Pressable>
  )
}

/** Enlace de ancho completo y 44 px: responde en toda su fila, no solo sobre las letras. */
export function TextLink({ label, onPress, align = 'left', disabled = false }: { label: string; onPress: () => void; align?: 'left' | 'center'; disabled?: boolean }) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.link, { alignItems: align === 'center' ? 'center' : 'flex-start', opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[type.label, { color: disabled ? colors.textSecondary : colors.accentText, fontSize: 14, lineHeight: 20 }]}>{label}</Text>
    </Pressable>
  )
}

/** Tarjeta de «todavía no hay nada»: ícono, título, explicación y, si aplica, qué hacer. */
export function EmptyState({ icon, title, body, action }: { icon: ComponentProps<typeof Ionicons>['name']; title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.empty, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.bgSubtle }]}>
        <Ionicons name={icon} size={28} color={colors.textSecondary} />
      </View>
      <Text style={[type.title, styles.center, { color: colors.textPrimary }]}>{title}</Text>
      {body ? <Text style={[type.body, styles.center, { color: colors.textSecondary }]}>{body}</Text> : null}
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
    </View>
  )
}

/** Algo no cargó: por qué, y `Reintentar`. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.loadError}>
      <Notice tone="error">{message}</Notice>
      <Button label="Reintentar" variant="ghost" onPress={onRetry} />
    </View>
  )
}

/**
 * Confirmación con el tema de la app, en vez de la alerta del sistema. Se monta solo mientras está abierta. Si la
 * acción falla, se queda abierta con `error`.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  danger = false,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const { colors } = useTheme()
  const cancel = () => {
    if (!busy) onCancel()
  }
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={cancel}>
      <View style={styles.backdrop}>
        <Pressable accessibilityLabel={cancelLabel} onPress={cancel} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
            {title}
          </Text>
          <Body muted>{message}</Body>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <View style={styles.dialogActions}>
            <Button label={confirmLabel} variant={danger ? 'danger' : 'primary'} busy={busy} onPress={onConfirm} />
            <Button label={cancelLabel} variant="ghost" disabled={busy} onPress={cancel} />
          </View>
        </View>
      </View>
    </Modal>
  )
}

export function Field({ label, ...input }: TextInputProps & { label: string; ref?: Ref<ComponentRef<typeof TextInput>> }) {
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

/** El rojo de Claro en los dos temas: el de Oscuro no da contraste con texto blanco. */
const DANGER_BG = palette.light.statusDown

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
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: space.xl,
  },
  back: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingRight: space.md },
  backText: { fontSize: 15, lineHeight: 20 },
  close: { justifyContent: 'center', minHeight: 44, paddingLeft: space.md },
  link: { alignSelf: 'stretch', justifyContent: 'center', minHeight: 44 },
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.xl },
  emptyIcon: { alignItems: 'center', borderRadius: radius.pill, height: 56, justifyContent: 'center', width: 56 },
  loadError: { gap: space.sm },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.6)', flex: 1, justifyContent: 'center', padding: space.xl },
  dialog: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.xl },
  dialogActions: { gap: space.sm, paddingTop: space.xs },
  field: { gap: space.xs },
  input: { borderRadius: radius.card, borderWidth: 1, minHeight: 48, paddingHorizontal: space.md },
})
