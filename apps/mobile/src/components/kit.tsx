import Ionicons from '@expo/vector-icons/Ionicons'
import { cardImageList, type CardImageSource } from '@kardexia/shared/catalog/cardImages'
import { formatPercent } from '@kardexia/shared/pricing/currency'
import { CHIP_DAYS, isNotableChange, type PriceChange } from '@kardexia/shared/pricing/priceChange'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { Image } from 'expo-image'
import { useState, type ReactNode } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path, Rect } from 'react-native-svg'
import { fonts, numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/** Arte de catálogo con los mismos respaldos que la web; si ninguna URL carga, el nombre de la carta. */
export function CardArt({
  card,
  language,
  size = 'grid',
  label,
  style,
  extra = [],
}: {
  card: CardImageSource
  language: CardLanguage
  size?: 'grid' | 'high'
  label: string
  style: StyleProp<ImageStyle>
  /** Más URLs al final, p. ej. la foto del escaneo. */
  extra?: string[]
}) {
  const { colors } = useTheme()
  const urls = [...cardImageList(card, language, size), ...extra.filter(Boolean)]
  const artKey = `${language}:${urls[0] ?? ''}`
  const [failedState, setFailedState] = useState<{ key: string; failed: ReadonlySet<string> }>({ key: artKey, failed: new Set() })
  const failed = failedState.key === artKey ? failedState.failed : new Set<string>()
  const current = urls.find((url) => !failed.has(url))
  if (!current) {
    return (
      <View accessibilityRole="image" accessibilityLabel={label} style={[style as object, styles.blank, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
        <Text style={[type.caption, { color: colors.textSecondary, textAlign: 'center' }]} numberOfLines={3}>
          {label}
        </Text>
      </View>
    )
  }
  return (
    <Image
      key={current}
      source={{ uri: current }}
      accessibilityLabel={label}
      contentFit="contain"
      cachePolicy="memory-disk"
      transition={120}
      onError={() =>
        setFailedState((value) => ({
          key: artKey,
          failed: new Set(value.key === artKey ? value.failed : []).add(current),
        }))
      }
      style={[{ backgroundColor: colors.bgSubtle }, style]}
    />
  )
}

/**
 * `- 1 +` de copias sin gradear. Va encima del arte o al pie de la tarjeta: el anillo fino la separa de cualquier
 * fondo. Menos de una quita la fila.
 */
export function QuantityPill({ quantity, onChange, pending = false }: { quantity: number; onChange: (next: number) => void; pending?: boolean }) {
  const { colors, scheme } = useTheme()
  const ring = scheme === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(17,22,19,0.14)'
  const button = (icon: 'remove' | 'add', next: number, label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={pending} onPress={() => onChange(next)} hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }} style={({ pressed }) => [styles.pillButton, { opacity: pending ? 0.5 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={15} color={colors.textPrimary} />
    </Pressable>
  )
  return (
    <View style={[styles.pill, { backgroundColor: colors.bgSurface, borderColor: ring }]}>
      {button('remove', quantity - 1, 'Quitar una copia')}
      <Text accessibilityLabel={`${quantity} copias`} style={[type.label, numeric, styles.pillCount, { color: colors.textPrimary }]}>
        {quantity}
      </Text>
      {button('add', quantity + 1, 'Sumar una copia')}
    </View>
  )
}

/** `+` rápido: una copia NM a la carpeta activa. */
export function AddButton({ onPress, pending = false, label = 'Sumar una copia' }: { onPress: () => void; pending?: boolean; label?: string }) {
  const { colors, scheme } = useTheme()
  const ring = scheme === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(17,22,19,0.14)'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={pending}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.add, { backgroundColor: colors.bgSurface, borderColor: ring, opacity: pending ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      {pending ? <ActivityIndicator size="small" color={colors.textPrimary} /> : <Ionicons name="add" size={18} color={colors.textPrimary} />}
    </Pressable>
  )
}

/** Variación de 7 días. Menos de 1 % o de MX$ 1 no se muestra, igual que en la web. */
export function DeltaChip({ delta, days = CHIP_DAYS }: { delta: PriceChange | undefined; days?: number }) {
  const { colors } = useTheme()
  if (!delta || !isNotableChange(delta)) return null
  const tone = delta.deltaMxn > 0 ? colors.statusUp : colors.statusDown
  return (
    <View accessibilityLabel={`Cambio en ${days} días: ${formatPercent(delta.deltaPct)}`} style={[styles.delta, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}>
      <Text style={[type.caption, numeric, { color: tone, fontSize: 11 }]} numberOfLines={1}>{`${formatPercent(delta.deltaPct)} · ${days}d`}</Text>
    </View>
  )
}

/** Hoja que sube desde abajo, con título y «Cerrar». */
export function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme()
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.sheet, { backgroundColor: colors.bgBase }]}>
        <View style={styles.sheetHead}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, flex: 1 }]}>
            {title}
          </Text>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={8}>
            <Text style={[type.label, { color: colors.accentText }]}>Cerrar</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

/** Bloque con título en mayúsculas, como los paneles de la ficha web. */
export function Panel({ title, action, children, style }: { title: string; action?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.panel, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }, style]}>
      <View style={styles.panelHead}>
        <Text style={[type.label, styles.caps, { color: colors.textPrimary, flex: 1 }]}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  )
}

/** Fila de opciones en píldora. */
export function Choices<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string; dimmed?: boolean }[]; value: T | null; onChange: (value: T) => void; label?: string }) {
  const { colors } = useTheme()
  return (
    <View style={styles.choiceBlock}>
      {label ? <Text style={[type.caption, styles.caps, { color: colors.textSecondary }]}>{label}</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {options.map((option) => {
          const active = option.value === value
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(option.value)}
              hitSlop={4}
              style={[styles.choice, { borderColor: active ? colors.accentBg : colors.borderSubtle, backgroundColor: active ? colors.accentBg : colors.bgSubtle, opacity: option.dimmed && !active ? 0.5 : 1 }]}
            >
              <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary, fontFamily: active ? fonts.bold : fonts.medium }]}>{option.label}</Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

/** Botón redondo `?` o `ⓘ` que abre una explicación. */
export function HelpButton({ label, onPress, icon = 'help' }: { label: string; onPress: () => void; icon?: 'help' | 'info' }) {
  const { colors } = useTheme()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10} style={[styles.help, { borderColor: colors.borderSubtle }]}>
      <Ionicons name={icon === 'help' ? 'help' : 'information'} size={14} color={colors.textSecondary} />
    </Pressable>
  )
}

/** Ancho de una columna en las cuadrículas de 2: así la última carta sola no se estira. */
export function useGridCell(): { width: number } {
  const { width } = useWindowDimensions()
  return { width: Math.floor((width - space.lg * 2 - space.md) / 2) }
}

/** Carta mínima en trazo, para el selector de idioma. */
export function CardGlyph({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size * 0.75} height={size} viewBox="0 0 12 16">
      <Rect x={0.75} y={0.75} width={10.5} height={14.5} rx={2} stroke={color} strokeWidth={1.5} fill="none" />
      <Path d="M3.5 5.5h5M3.5 8h5M3.5 10.5h3" stroke={color} strokeWidth={1.2} strokeLinecap="round" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  blank: { alignItems: 'center', borderWidth: 1, justifyContent: 'center', padding: space.xs },
  pill: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', height: 32, paddingHorizontal: 2 },
  pillButton: { alignItems: 'center', height: 28, justifyContent: 'center', width: 28 },
  pillCount: { minWidth: 18, textAlign: 'center' },
  add: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 32, justifyContent: 'center', width: 32 },
  delta: { alignSelf: 'flex-start', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  sheet: { flex: 1, paddingHorizontal: space.lg, paddingTop: space.md },
  sheetHead: { alignItems: 'center', flexDirection: 'row', gap: space.md, paddingBottom: space.md },
  sheetBody: { gap: space.lg, paddingBottom: space.xxl },
  panel: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.lg },
  panelHead: { alignItems: 'center', flexDirection: 'row', gap: space.sm },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  choiceBlock: { gap: space.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { borderRadius: radius.pill, borderWidth: 1, minHeight: 34, justifyContent: 'center', paddingHorizontal: space.md },
  help: { alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, height: 36, justifyContent: 'center', width: 36 },
})
