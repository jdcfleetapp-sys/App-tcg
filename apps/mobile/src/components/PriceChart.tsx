import { axisPadLeft, lineChart, nearestIndex, tickValues } from '@kardexia/shared/pricing/chartGeometry'
import { formatAxisLabels, formatPercent, withSign } from '@kardexia/shared/pricing/currency'
import type { FxRates } from '@kardexia/shared/pricing/fx'
import { formatHistoryDay, HISTORY_RANGES, historyCoverageNote, priceChange, uniqueHistoryDays, type HistoryRange, type PriceHistoryPoint } from '@kardexia/shared/pricing/priceChange'
import { amountInCurrency, type DisplayCurrency } from '@kardexia/shared/pricing/priceEngine'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg'
import { fonts, numeric, radius, space, type } from '../theme/tokens'
import { useTheme } from '../theme/useTheme'
import { LoadError, Notice } from './ui'

const HEIGHT = 180
const AXIS_FONT = 9
const AXIS_GAP = 4
const EDGES = { right: 10, top: 14, bottom: 22 }

type Props = {
  title: string
  points: PriceHistoryPoint[]
  status: 'loading' | 'ready' | 'error'
  range: HistoryRange
  onRange: (range: HistoryRange) => void
  currency: DisplayCurrency
  fx: FxRates
  money: (mxn: number | null | undefined) => string
  emptyNote: string
  note?: string
  subtitle?: string
  onRetry?: () => void
}

/** Historial con los rangos 1M 3M 6M 1A. La variación sale de los mismos puntos que se dibujan. */
export function PriceChart({ title, points, status, range, onRange, currency, fx, money, emptyNote, note, subtitle, onRetry }: Props) {
  const { colors } = useTheme()
  const enough = uniqueHistoryDays(points) >= 2
  const change = status === 'ready' && enough ? priceChange(points) : null
  const coverage = historyCoverageNote(points, range)
  return (
    <View style={[styles.card, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={[type.label, styles.caps, { color: colors.textPrimary }]}>{title}</Text>
          {subtitle ? <Text style={[type.caption, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
          {change ? (
            <Text style={[type.label, numeric, { color: change.deltaMxn > 0 ? colors.statusUp : change.deltaMxn < 0 ? colors.statusDown : colors.textSecondary }]}>
              {`${withSign(change.deltaMxn, (mxn) => money(mxn))} · ${formatPercent(change.deltaPct)}`}
            </Text>
          ) : null}
        </View>
        <View accessibilityRole="radiogroup" style={[styles.ranges, { borderColor: colors.borderSubtle, backgroundColor: colors.bgSubtle }]}>
          {HISTORY_RANGES.map((item) => {
            const active = item.id === range
            return (
              <Pressable
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => onRange(item.id)}
                hitSlop={{ top: 7, bottom: 7 }}
                style={[styles.range, active ? { backgroundColor: colors.accentBg } : null]}
              >
                <Text style={[type.caption, { color: active ? colors.accentFg : colors.textPrimary, fontFamily: active ? fonts.bold : fonts.medium }]}>{item.id}</Text>
              </Pressable>
            )
          })}
        </View>
      </View>
      {status === 'loading' ? (
        <View style={[styles.empty, { backgroundColor: colors.bgSubtle }]}>
          <ActivityIndicator color={colors.accentText} />
        </View>
      ) : status === 'error' ? (
        onRetry ? <LoadError message="No pude leer el historial." onRetry={onRetry} /> : <Notice tone="error">No pude leer el historial.</Notice>
      ) : !enough ? (
        <View style={[styles.empty, styles.dashed, { borderColor: colors.borderSubtle }]}>
          <Text style={[type.label, { color: colors.textSecondary, textAlign: 'center' }]}>{emptyNote}</Text>
        </View>
      ) : (
        <Chart points={points} currency={currency} fx={fx} money={money} rangeKey={range} />
      )}
      {status === 'ready' && coverage ? <Text style={[type.caption, { color: colors.textSecondary }]}>{coverage}</Text> : null}
      {status === 'ready' && note ? <Text style={[type.caption, { color: colors.textSecondary }]}>{note}</Text> : null}
    </View>
  )
}

function Chart({
  points,
  currency,
  fx,
  money,
  rangeKey,
}: {
  points: PriceHistoryPoint[]
  currency: DisplayCurrency
  fx: FxRates
  money: (mxn: number | null | undefined) => string
  rangeKey: string
}) {
  const { colors } = useTheme()
  const [width, setWidth] = useState(320)
  const values = points.map((point) => amountInCurrency(point.mxn, currency, fx) ?? point.mxn)
  const pointKey = `${rangeKey}:${points.map((point) => point.recordedAt).join(',')}`
  const [hover, setHover] = useState<{ key: string; index: number } | null>(null)
  const labels = formatAxisLabels(tickValues(values), currency)
  const pad = { ...EDGES, left: axisPadLeft(labels, AXIS_FONT, AXIS_GAP + 4) }
  const { coords, line, area, ticks } = lineChart(points, values, width, HEIGHT, pad)
  const activeIndex = hover?.key === pointKey ? hover.index : null
  const active = activeIndex == null ? null : coords[activeIndex]

  function scrub(x: number) {
    const last = coords[coords.length - 1]
    // El último punto queda pegado al borde: tocar o arrastrar hasta la derecha siempre lo elige.
    if (last && x >= Math.min(width - 1, last.x - 18)) {
      setHover({ key: pointKey, index: coords.length - 1 })
      return
    }
    setHover({ key: pointKey, index: nearestIndex((x - pad.left) / Math.max(1, width - pad.left - pad.right), coords.length) })
  }

  return (
    <View
      onLayout={(event: LayoutChangeEvent) => setWidth(Math.max(240, Math.round(event.nativeEvent.layout.width)))}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={(event) => scrub(event.nativeEvent.locationX)}
      onResponderMove={(event) => scrub(event.nativeEvent.locationX)}
      accessibilityLabel="Gráfica de precio"
    >
      <Svg width={width} height={HEIGHT}>
        <Defs>
          <LinearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor={colors.accentText} stopOpacity={0.3} />
            <Stop offset="1" stopColor={colors.accentText} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        {ticks.map((tick) => (
          <Line key={tick.y} x1={pad.left} x2={width - pad.right} y1={tick.y} y2={tick.y} stroke={colors.borderSubtle} strokeDasharray="3 5" />
        ))}
        {ticks.map((tick, index) => (
          <SvgText key={`t${tick.y}`} x={pad.left - AXIS_GAP} y={tick.y + 3} fontSize={AXIS_FONT} fill={colors.textSecondary} textAnchor="end" fontFamily={fonts.medium}>
            {labels[index]}
          </SvgText>
        ))}
        <Path d={area} fill="url(#chartFill)" />
        <Path d={line} fill="none" stroke={colors.accentText} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        <SvgText x={coords[0]!.x} y={HEIGHT - 6} fontSize={10} fill={colors.textSecondary} fontFamily={fonts.medium}>
          {shortDate(points[0]!.recordedAt)}
        </SvgText>
        <SvgText x={coords[coords.length - 1]!.x} y={HEIGHT - 6} fontSize={10} fill={colors.textSecondary} textAnchor="end" fontFamily={fonts.medium}>
          {shortDate(points[points.length - 1]!.recordedAt)}
        </SvgText>
        {active ? (
          <>
            <Line x1={active.x} x2={active.x} y1={pad.top} y2={HEIGHT - pad.bottom} stroke={colors.borderSubtle} strokeDasharray="3 3" />
            <Circle cx={active.x} cy={active.y} r={4} fill={colors.accentText} />
          </>
        ) : null}
      </Svg>
      {active ? (
        <View
          pointerEvents="none"
          style={[
            styles.tip,
            { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle, left: Math.min(width - 120, Math.max(0, active.x - 60)) },
          ]}
        >
          <Text style={[type.caption, { color: colors.textSecondary }]}>{fullDate(active.point.recordedAt)}</Text>
          <Text style={[type.label, numeric, { color: colors.textPrimary }]}>{money(active.point.mxn)}</Text>
        </View>
      ) : null}
    </View>
  )
}

function shortDate(value: string): string {
  return formatHistoryDay(value)
}

function fullDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.container, borderWidth: 1, gap: space.md, padding: space.lg },
  head: { alignItems: 'flex-start', flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  headText: { flex: 1, gap: 2, minWidth: 0 },
  caps: { letterSpacing: 0.6, textTransform: 'uppercase' },
  ranges: { borderRadius: radius.pill, borderWidth: 1, flexDirection: 'row', padding: 2 },
  range: { alignItems: 'center', borderRadius: radius.pill, justifyContent: 'center', minHeight: 30, minWidth: 34, paddingHorizontal: space.sm },
  empty: { alignItems: 'center', borderRadius: radius.card, height: HEIGHT, justifyContent: 'center', padding: space.lg },
  dashed: { borderStyle: 'dashed', borderWidth: 1 },
  tip: { borderRadius: 8, borderWidth: 1, paddingHorizontal: space.sm, paddingVertical: 4, position: 'absolute', top: 0, width: 120 },
})
