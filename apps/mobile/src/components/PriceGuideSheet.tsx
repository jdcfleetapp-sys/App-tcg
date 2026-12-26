import { PRICE_GUIDE } from '@kardexia/shared/pricing/priceGuide'
import { StyleSheet, Text, View } from 'react-native'
import { numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { Sheet } from './kit'

/** Lo mismo que `PriceGuideModal` de la web: ambos salen de `PRICE_GUIDE`. */
export function PriceGuideSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme()
  const box = [styles.box, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]
  const heading = [type.label, styles.caps, { color: colors.textPrimary }]
  const text = [type.body, { color: colors.textSecondary }]
  return (
    <Sheet visible={visible} title={PRICE_GUIDE.title} onClose={onClose}>
      {PRICE_GUIDE.sources.map((source) => (
        <View key={source.title} style={box}>
          <Text style={heading}>{source.title}</Text>
          <Text style={text}>{source.text}</Text>
        </View>
      ))}
      <View style={box}>
        <Text style={heading}>{PRICE_GUIDE.conditionTitle}</Text>
        <View style={styles.conditions}>
          {PRICE_GUIDE.conditions.map((item) => (
            <View key={item.condition} style={[styles.condition, { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle }]}>
              <Text style={[type.label, { color: colors.textPrimary }]}>{item.condition}</Text>
              <Text style={[type.caption, numeric, { color: colors.textSecondary }]}>{item.share}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={box}>
        <Text style={heading}>{PRICE_GUIDE.levelsTitle}</Text>
        {PRICE_GUIDE.levels.map((level) => (
          <View key={level.name} style={styles.level}>
            <Text style={[type.label, { color: colors.textPrimary }]}>{level.name}</Text>
            <Text style={text}>{level.text}</Text>
          </View>
        ))}
      </View>
      <View style={box}>
        <Text style={heading}>{PRICE_GUIDE.graded.title}</Text>
        <Text style={text}>{PRICE_GUIDE.graded.text}</Text>
      </View>
      <Text style={[type.caption, { color: colors.textSecondary }]}>{PRICE_GUIDE.footer}</Text>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.card, borderWidth: 1, gap: space.sm, padding: space.lg },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  conditions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  condition: { alignItems: 'center', borderRadius: radius.card, borderWidth: 1, minWidth: 56, paddingHorizontal: space.sm, paddingVertical: space.xs },
  level: { gap: 2 },
})
