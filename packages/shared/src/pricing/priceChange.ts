import { mexicoDay } from './mexicoDay.ts'

/** Variación de precio. Encabezados y gráficas la calculan aquí, con los mismos puntos, para que nunca difieran. */
export type PriceHistoryPoint = {
  recordedAt: string
  mxn: number
}

export type PriceChange = {
  deltaMxn: number
  deltaPct: number
}

/** Días que compara el chip de las tarjetas. */
export const CHIP_DAYS = 7

/** Menos de 1 % o de MX$ 1 suele ser el tipo de cambio del día, no la carta. */
export function isNotableChange(change: PriceChange): boolean {
  return Math.abs(change.deltaPct) >= 1 && Math.abs(change.deltaMxn) >= 1
}

export const HISTORY_RANGES = [
  { id: '1M', days: 31 },
  { id: '3M', days: 92 },
  { id: '6M', days: 183 },
  { id: '1A', days: 366 },
] as const

export type HistoryRange = (typeof HISTORY_RANGES)[number]['id']

export function rangeStart(range: HistoryRange, now: number | Date = Date.now()): string {
  const days = HISTORY_RANGES.find((item) => item.id === range)?.days ?? 92
  const today = mexicoDay(now)
  const cutoff = new Date(`${today}T12:00:00Z`)
  cutoff.setUTCDate(cutoff.getUTCDate() - days)
  return cutoff.toISOString().slice(0, 10)
}

/** Fechas distintas con precio. Hace falta al menos 2 para trazar la línea. */
export function uniqueHistoryDays(points: PriceHistoryPoint[]): number {
  return new Set(points.map((point) => point.recordedAt).filter(Boolean)).size
}

export function formatHistoryDay(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date)
}

/** Si el rango pedido empieza antes que el primer dato, avisa desde cuándo hay historial. */
export function historyCoverageNote(points: PriceHistoryPoint[], range: HistoryRange, now: number | Date = Date.now()): string | null {
  if (uniqueHistoryDays(points) < 2) return null
  const first = points[0]?.recordedAt
  if (!first || first <= rangeStart(range, now)) return null
  return `Historial disponible desde el ${formatHistoryDay(first)}`
}

/** Del primer punto al último. Null si no hay dos que comparar. */
export function priceChange(points: PriceHistoryPoint[]): PriceChange | null {
  const first = points[0]?.mxn
  const last = points[points.length - 1]?.mxn
  if (points.length < 2 || first == null || last == null || first === 0) return null
  return { deltaMxn: last - first, deltaPct: ((last - first) / first) * 100 }
}

/** Historial de una carta en ese rango, con el precio de hoy como último punto. */
export function cardHistoryView(
  points: PriceHistoryPoint[],
  range: HistoryRange,
  currentMxn: number | null,
  now: number | Date = Date.now(),
): PriceHistoryPoint[] {
  const today = mexicoDay(now)
  const start = rangeStart(range, now)
  const shown = points.filter((point) => point.recordedAt >= start && point.recordedAt <= today)
  if (currentMxn == null || !Number.isFinite(currentMxn)) return shown
  const last = shown[shown.length - 1]
  if (last && last.recordedAt > today) return shown
  return [...shown.filter((point) => point.recordedAt !== today), { recordedAt: today, mxn: currentMxn }]
}

/** Precios guardados de una línea de la carpeta, del día más viejo al más nuevo. */
export type PortfolioSeries = {
  quantity: number
  points: PriceHistoryPoint[]
}

export type PortfolioView = {
  points: PriceHistoryPoint[]
  /** Líneas con precio al inicio y al final: las únicas que se suman. */
  compared: number
  total: number
}

/**
 * Historial de la carpeta con las mismas cartas de principio a fin. Sumar en cada día las que tuvieran precio
 * hacía pasar por ganancia el alta de una carta. El periodo empieza el primer día en que al menos la mitad de las
 * cartas con historial ya tenía precio; en un día sin registro vale el último anterior.
 */
export function portfolioHistoryView(series: PortfolioSeries[], range: HistoryRange, now: number | Date = Date.now()): PortfolioView {
  const today = mexicoDay(now)
  const start = rangeStart(range, now)
  const recorded = series.filter((line) => line.points.length > 0)
  const days = [...new Set(recorded.flatMap((line) => line.points.map((point) => point.recordedAt)))]
    .filter((day) => day >= start && day <= today)
    .sort()
  const first = days.find((day) => recorded.filter((line) => line.points[0]!.recordedAt <= day).length * 2 >= recorded.length)
  const empty = { points: [], compared: 0, total: series.length }
  if (!first) return empty
  const compared = recorded.filter((line) => line.points[0]!.recordedAt <= first && line.points[line.points.length - 1]!.recordedAt > first)
  if (compared.length === 0) return empty

  const cursors = compared.map(() => 0)
  const points = days
    .filter((day) => day >= first)
    .map((day) => ({
      recordedAt: day,
      mxn: compared.reduce((sum, line, index) => {
        while ((line.points[cursors[index]! + 1]?.recordedAt ?? '9999') <= day) cursors[index]! += 1
        return sum + line.points[cursors[index]!]!.mxn * line.quantity
      }, 0),
    }))
  return { points, compared: compared.length, total: series.length }
}
