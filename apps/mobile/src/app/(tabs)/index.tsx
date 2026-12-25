import {
  calculateCardPrices,
  foldText,
  formatCurrency,
  FX_FALLBACK,
  LATAM_CEILING,
  plural,
  PRICE_LEVEL_LABEL,
  priceChange,
} from '@kardexia/shared'
import { StyleSheet, Text, View } from 'react-native'
import { Body, Card, Screen, Title } from '../../components/ui'
import { space, tabularNums, type } from '../../theme/tokens'
import { useTheme } from '../../theme/useTheme'

/** Carta de ejemplo con las dos fuentes: el ES-LATAM sale de la mezcla y queda bajo el techo. */
const SAMPLE = calculateCardPrices({ tcgUsd: 12.4, cmEur: 9.8, rarity: 'Double Rare', condition: 'NM', language: 'ES-LATAM' })
const TREND = priceChange([
  { recordedAt: '2026-11-25', mxn: 230 },
  { recordedAt: '2026-12-25', mxn: SAMPLE.intercambio ?? 230 },
])

const money = (mxn: number | null) => formatCurrency(mxn, 'MXN', FX_FALLBACK)

export default function ExploreScreen() {
  const { colors } = useTheme()
  const rows = [
    { label: PRICE_LEVEL_LABEL.mercado, value: money(SAMPLE.intercambio) },
    { label: PRICE_LEVEL_LABEL.trato, value: money(SAMPLE.efectivo) },
    { label: PRICE_LEVEL_LABEL.tienda, value: money(SAMPLE.tienda) },
  ]
  return (
    <Screen>
      <Title lead="Busca cartas y consulta su precio en MXN. El buscador llega en la siguiente fase.">Explorar</Title>
      <Card>
        <Text style={[type.title, { color: colors.textPrimary }]}>Motor de precios compartido</Text>
        <Body muted>
          {`Ejemplo ES-LATAM con TCGplayer y Cardmarket · ${plural(3, 'nivel', 'niveles')} · techo ${Math.round(LATAM_CEILING * 100)} % del EN`}
        </Body>
        {rows.map((row) => (
          <View key={row.label} style={styles.row}>
            <Body>{row.label}</Body>
            <Text style={[type.label, tabularNums, { color: colors.textPrimary }]}>{row.value}</Text>
          </View>
        ))}
        {TREND ? (
          <Text style={[type.label, tabularNums, { color: TREND.deltaMxn >= 0 ? colors.statusUp : colors.statusDown }]}>
            {`${TREND.deltaPct >= 0 ? '+' : ''}${TREND.deltaPct.toFixed(1)} % en 30 días`}
          </Text>
        ) : null}
        <Body muted>{`Búsqueda sin acentos: «Pokémon Éxito» → «${foldText('Pokémon Éxito')}»`}</Body>
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', flexDirection: 'row', gap: space.md, justifyContent: 'space-between' },
})
