export type DayPoint = {
  /** `AAAA-MM-DD`, en hora de México como los contadores de la base. */
  day: string
  newUsers: number
  scans: number
  gradedLookups: number
  listingViews: number
  whatsappClicks: number
  linkClicks: number
}

export type DayMetric = Exclude<keyof DayPoint, 'day'>

const DAY_MS = 86_400_000

function count(value: unknown): number {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric > 0 ? Math.trunc(numeric) : 0
}

function dayTime(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(time) ? null : time
}

/** `daily_series` de `get_admin_stats`: ordenada y con ceros en los días que falten, para no dejar huecos en la gráfica. */
export function dailySeriesFrom(value: unknown): DayPoint[] {
  const rows = new Map<number, Record<string, unknown>>()
  for (const row of Array.isArray(value) ? value : []) {
    const time = dayTime((row as { day?: unknown } | null)?.day)
    if (time != null) rows.set(time, row as Record<string, unknown>)
  }
  if (rows.size === 0) return []
  const times = [...rows.keys()]
  const last = Math.max(...times)
  // La base manda 365 días como máximo; una fecha suelta y lejana no debe crear miles de columnas.
  const first = Math.max(Math.min(...times), last - 364 * DAY_MS)
  const points: DayPoint[] = []
  for (let time = first; time <= last; time += DAY_MS) {
    const row = rows.get(time) ?? {}
    points.push({
      day: new Date(time).toISOString().slice(0, 10),
      newUsers: count(row.new_users),
      scans: count(row.scans),
      gradedLookups: count(row.graded_lookups),
      listingViews: count(row.listing_views),
      whatsappClicks: count(row.whatsapp_clicks),
      linkClicks: count(row.link_clicks),
    })
  }
  return points
}

/** Marcas del eje desde 0, enteras y redondas, hasta cubrir `max`. */
export function axisTicks(max: number): number[] {
  const raw = Math.max(max, 3) / 3
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((unit) => unit * power).find((unit) => unit >= raw) ?? raw
  return Array.from({ length: Math.ceil(Math.max(max, 3) / step) + 1 }, (_, index) => index * step)
}

export function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('es-MX', { timeZone: 'UTC', day: 'numeric', month: 'short' })
}
