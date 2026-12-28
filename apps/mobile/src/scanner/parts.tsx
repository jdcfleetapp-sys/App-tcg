import Ionicons from '@expo/vector-icons/Ionicons'
import { cardImageList } from '@kardexia/shared/catalog/cardImages'
import type { CardHit } from '@kardexia/shared/catalog/tcgdex'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { Image } from 'expo-image'
import { useState, type ComponentProps } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { scanArtUrls } from './scanArt'

type IconName = ComponentProps<typeof Ionicons>['name']

/** Opciones excluyentes en píldora, como `1 carta` / `Página`. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  options: { value: T; label: string; locked?: boolean }[]
  value: T
  onChange: (value: T) => void
  compact?: boolean
}) {
  const { colors } = useTheme()
  return (
    <View accessibilityRole="tablist" style={[styles.segmented, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option.locked ? `${option.label}, solo con PRO` : option.label}
            onPress={() => onChange(option.value)}
            style={[styles.segment, compact && styles.segmentCompact, active && { backgroundColor: colors.accentBg }]}
          >
            <Text style={[type.label, { color: active ? colors.accentFg : colors.textPrimary }]}>{option.label}</Text>
            {option.locked ? <Ionicons name="lock-closed" size={13} color={active ? colors.accentFg : colors.textSecondary} /> : null}
          </Pressable>
        )
      })}
    </View>
  )
}

export function Chip({ label, active = false, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const { colors } = useTheme()
  const body = (
    <Text style={[type.caption, { color: active ? colors.accentFg : colors.textSecondary }]} numberOfLines={1}>
      {label}
    </Text>
  )
  const style = [styles.chip, { borderColor: active ? colors.accentBg : colors.borderSubtle }, active && { backgroundColor: colors.accentBg }]
  if (!onPress) return <View style={style}>{body}</View>
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} hitSlop={4} style={[style, styles.chipButton]}>
      {body}
    </Pressable>
  )
}

/** Aviso de revisión: la carta no quedó confirmada por el catálogo. */
export function ReviewBadge() {
  const { colors } = useTheme()
  return (
    <View style={[styles.badge, { backgroundColor: colors.chart3 }]}>
      <Text style={[type.caption, { color: '#FFFFFF' }]}>Revisar</Text>
    </View>
  )
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled = false,
  active = false,
}: {
  icon: IconName
  label: string
  onPress: () => void
  disabled?: boolean
  active?: boolean
}) {
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: active ? colors.accentBg : 'rgba(0,0,0,0.45)', opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
      ]}
    >
      <Ionicons name={icon} size={22} color={active ? colors.accentFg : '#FFFFFF'} />
    </Pressable>
  )
}

/** La imagen de catálogo con los mismos respaldos que la web; si ninguna carga, la foto o el nombre. */
export function CardPicture({
  hit,
  language,
  photoUri = '',
  size = 'grid',
  label,
  style,
}: {
  hit: CardHit | null
  language: CardLanguage
  photoUri?: string
  size?: 'grid' | 'high'
  label: string
  style: StyleProp<ImageStyle>
}) {
  const { colors } = useTheme()
  const urls = [...(hit ? scanArtUrls(cardImageList(hit, language, size), language) : []), ...(photoUri ? [photoUri] : [])]
  // Un fallo de red solo cuenta para esa carta en ese idioma: al volver a elegirlo se prueba otra vez desde el principio.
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
      contentFit="cover"
      cachePolicy="memory-disk"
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
 * La coincidencia en grande. Debajo va la misma miniatura de `Revisar lote`, que ya está en caché y sale al instante;
 * encima se carga la versión nítida. Mientras no haya ninguna se ve el hueco de la carta, nunca un cuadro negro.
 */
export function MatchPicture({ hit, language, label, style }: { hit: CardHit | null; language: CardLanguage; label: string; style: StyleProp<ViewStyle> }) {
  const { colors } = useTheme()
  const sharp = hit ? scanArtUrls(cardImageList(hit, language, 'high'), language)[0] : undefined
  return (
    <View style={[style, styles.match, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
      <Ionicons name="image-outline" size={28} color={colors.textSecondary} style={styles.matchIcon} />
      <CardPicture hit={hit} language={language} label={label} style={styles.matchLayer} />
      {sharp ? <Image key={sharp} source={{ uri: sharp }} accessible={false} contentFit="cover" cachePolicy="memory-disk" transition={120} style={StyleSheet.absoluteFill} /> : null}
    </View>
  )
}

/** Píldora de abajo: lo que se analiza y lo que ya hay en el lote. */
export function ProgressPill({ progress, batch }: { progress: string; batch: string }) {
  const { colors } = useTheme()
  if (!progress && !batch) return null
  return (
    <View accessibilityLiveRegion="polite" style={[styles.pill, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      {progress ? (
        <View style={styles.spinnerWrap}>
          <ActivityIndicator size="small" color={colors.accentText} />
        </View>
      ) : null}
      <Text style={[type.label, numeric, styles.pillText, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {[progress, batch].filter(Boolean).join(' · ')}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  segmented: { borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', padding: 3 },
  segment: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flex: 1,
    flexDirection: 'row',
    gap: space.xs,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: space.sm,
  },
  segmentCompact: { minHeight: 36, paddingHorizontal: space.sm },
  chip: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 3 },
  chipButton: { alignItems: 'center', justifyContent: 'center', minHeight: 36, paddingHorizontal: space.md },
  blank: { alignItems: 'center', borderWidth: 1, justifyContent: 'center', padding: space.xs },
  badge: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  iconButton: { alignItems: 'center', borderRadius: radius.pill, height: 48, justifyContent: 'center', width: 48 },
  match: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', overflow: 'hidden' },
  matchIcon: { opacity: 0.4 },
  matchLayer: { backgroundColor: 'transparent', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  pill: {
    alignItems: 'center',
    alignSelf: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: space.sm,
    maxWidth: '100%',
    overflow: 'visible',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  spinnerWrap: { alignItems: 'center', flexShrink: 0, height: 24, justifyContent: 'center', width: 24 },
  pillText: { flexShrink: 1, textAlign: 'center' },
})
