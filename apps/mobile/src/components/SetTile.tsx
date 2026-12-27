import { getSetLogoCandidates, type CatalogSet } from '@kardexia/shared/catalog/sets'
import type { CardLanguage } from '@kardexia/shared/pricing/priceEngine'
import { Image } from 'expo-image'
import { memo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'

/** Logo con los respaldos de la web. Uno diminuto o vertical no es un logo: se pasa al siguiente. */
export function SetLogo({ set, language, height = 64 }: { set: CatalogSet; language: CardLanguage; height?: number }) {
  const { colors } = useTheme()
  const urls = getSetLogoCandidates(set, language)
  const [step, setStep] = useState(0)
  const current = urls[step]
  if (!current) {
    return (
      <View style={[styles.code, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSurface }]}>
        {set.symbolUrl ? <Image source={{ uri: set.symbolUrl }} style={styles.symbol} contentFit="contain" cachePolicy="memory-disk" transition={120} /> : null}
        <Text style={[type.caption, { color: colors.textPrimary, letterSpacing: 1, textTransform: 'uppercase' }]}>{set.id}</Text>
      </View>
    )
  }
  return (
    <Image
      key={current}
      source={{ uri: current }}
      contentFit="contain"
      cachePolicy="memory-disk"
      transition={120}
      accessibilityIgnoresInvertColors
      onError={() => setStep((value) => value + 1)}
      onLoad={(event) => {
        const { width, height: tall } = event.source
        if (width < 8 || tall < 8 || (!/tcgplayer-cdn/i.test(current) && tall > width)) setStep((value) => value + 1)
      }}
      style={{ height, width: '85%' }}
    />
  )
}

type Props = {
  set: CatalogSet
  title: string
  language: CardLanguage
  owned: number
  target: number | null
  percent: number
  value: string
  release: string | null
  onPress: () => void
}

/** Expansión en la cuadrícula: `X/Y cartas` con la barra verde de progreso. */
export const SetTile = memo(function SetTile({ set, title, language, owned, target, percent, value, release, onPress }: Props) {
  const { colors, scheme } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${target ? `${owned} de ${target} cartas` : `${owned} cartas`}`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: colors.bgSurface, borderColor: pressed ? colors.accentText : colors.borderSubtle }]}
    >
      <Text style={[type.caption, numeric, styles.release, { color: colors.textSecondary }]}>{release ?? ' '}</Text>
      <View style={[styles.logo, { backgroundColor: scheme === 'dark' ? '#181E1A' : 'rgba(0,0,0,0.04)', borderColor: colors.borderSubtle }]}>
        <SetLogo set={set} language={language} />
      </View>
      <Text style={[type.label, { color: colors.textPrimary }]} numberOfLines={2}>
        {title}
      </Text>
      <View style={styles.meta}>
        <Text style={[type.caption, numeric, { color: colors.textSecondary }]} numberOfLines={1}>
          {target ? `${owned}/${target} cartas` : `${owned} ${owned === 1 ? 'carta' : 'cartas'}`}
        </Text>
        {target ? (
          <View style={[styles.track, { backgroundColor: colors.borderSubtle }]}>
            <View style={[styles.bar, { backgroundColor: colors.accentBg, width: `${percent}%`, minWidth: owned > 0 ? 4 : 0 }]} />
          </View>
        ) : null}
        <Text style={[type.caption, numeric, { color: colors.textPrimary }]} numberOfLines={1}>
          {owned > 0 ? value : ' '}
        </Text>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  tile: { borderRadius: radius.card, borderWidth: 1, flex: 1, gap: space.sm, padding: space.sm },
  release: { textAlign: 'right' },
  logo: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, height: 96, justifyContent: 'center', overflow: 'hidden' },
  meta: { gap: space.xs, marginTop: 'auto' },
  track: { borderRadius: radius.pill, height: 4, overflow: 'hidden' },
  bar: { borderRadius: radius.pill, height: '100%' },
  code: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, gap: 4, height: 64, justifyContent: 'center', width: 88 },
  symbol: { height: 24, width: 24 },
})
