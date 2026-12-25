import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { axisTicks, formatDay, type DayMetric, type DayPoint } from '../../lib/dailySeries'

type Color = 1 | 2 | 3
type Series = { metric: DayMetric; label: string; color: Color }
/** Cada panel tiene su propia escala: mezclar vistas y clics en una sola aplanaría los clics. */
export type ChartPanel = { title?: string; series: Series[]; limit?: number | null }

const FILL: Record<Color, string> = { 1: 'fill-chart-1', 2: 'fill-chart-2', 3: 'fill-chart-3' }
const STROKE: Record<Color, string> = { 1: 'stroke-chart-1', 2: 'stroke-chart-2', 3: 'stroke-chart-3' }
const SWATCH: Record<Color, string> = { 1: 'bg-chart-1', 2: 'bg-chart-2', 3: 'bg-chart-3' }

const LEFT = 44
const RIGHT = 8
const TOP = 18
const AXIS = 20
const number = (value: number) => value.toLocaleString('es-MX')
const axisNumber = (value: number) => (value >= 10_000 ? `${number(value / 1000)}K` : number(value))

/** Gráfica por día en SVG. Una serie va en columnas y varias en líneas; el cursor lee todos los paneles a la vez. */
export function DailyChart({ title, points, panels }: { title: string; points: DayPoint[]; panels: ChartPanel[] }) {
  const plotRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const series = panels.flatMap((panel) => panel.series)
  const limit = panels.find((panel) => panel.limit != null)?.limit ?? null
  const band = Math.max(0, width - LEFT - RIGHT) / Math.max(1, points.length)
  const center = (index: number) => LEFT + band * (index + 0.5)
  const point = active == null ? null : (points[active] ?? null)

  useEffect(() => {
    const element = plotRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Con el dedo el dato se queda visible al soltar; se cierra al tocar fuera.
  const open = active != null
  useEffect(() => {
    if (!open) return
    function onPointer(event: globalThis.PointerEvent) {
      if (!plotRef.current?.contains(event.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  function pick(event: PointerEvent<HTMLDivElement>) {
    if (band <= 0 || points.length === 0) return
    const x = event.clientX - event.currentTarget.getBoundingClientRect().left
    setActive(Math.min(points.length - 1, Math.max(0, Math.floor((x - LEFT) / band))))
  }

  function onKey(event: KeyboardEvent) {
    const last = points.length - 1
    const from = active ?? last
    const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: last }[event.key]
    if (event.key === 'Escape') setActive(null)
    if (next == null) return
    event.preventDefault()
    setActive(Math.min(last, Math.max(0, next)))
  }

  return (
    <section aria-label={title} className="min-w-0 rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-display text-lg font-semibold tracking-tight text-paper">{title}</h2>
      {series.length > 1 ? (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {series.map((item) => (
            <li key={item.metric} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${SWATCH[item.color]}`} />
              {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div
        ref={plotRef}
        role="group"
        tabIndex={0}
        aria-label={`${title}. Usa las flechas para recorrer los días.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') setActive(null)
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setActive((value) => value ?? points.length - 1)
        }}
        onBlur={() => setActive(null)}
        onKeyDown={onKey}
        className="relative mt-3 touch-pan-y rounded-lg outline-offset-4"
      >
        {panels.map((panel, index) => (
          <Panel
            key={panel.title ?? index}
            panel={panel}
            points={points}
            width={width}
            height={panels.length === 1 ? 236 : 118}
            band={band}
            center={center}
            active={active}
            showDays={index === panels.length - 1}
          />
        ))}
        {point && active != null ? (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 min-w-32 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-lg"
            style={active < points.length / 2 ? { left: center(active) + 10 } : { right: width - center(active) + 10 }}
          >
            <p className="text-muted">{formatDay(point.day)}</p>
            <ul className="mt-1 space-y-0.5">
              {series.map((item) => (
                <li key={item.metric} className="flex items-center gap-1.5 whitespace-nowrap text-muted">
                  <span aria-hidden="true" className={`h-0.5 w-3 rounded-full ${SWATCH[item.color]}`} />
                  <span className="font-semibold text-paper tabular-nums">{number(point[item.metric])}</span>
                  {item.label}
                </li>
              ))}
              {limit != null ? <li className="text-muted tabular-nums">Tope de escaneos: {number(limit)}</li> : null}
            </ul>
          </div>
        ) : null}
      </div>
      <details className="mt-2 text-xs">
        <summary className="inline-flex min-h-8 cursor-pointer items-center text-muted hover:text-paper">Ver datos</summary>
        <div className="mt-1 max-h-60 overflow-auto">
          <table className="w-full text-right tabular-nums">
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th scope="col" className="py-1.5 pr-2 text-left font-normal">Día (México)</th>
                {series.map((item) => (
                  <th key={item.metric} scope="col" className="py-1.5 pl-2 font-normal">{item.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-paper">
              {[...points].reverse().map((row) => (
                <tr key={row.day}>
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal whitespace-nowrap">{formatDay(row.day)}</th>
                  {series.map((item) => (
                    <td key={item.metric} className="py-1.5 pl-2">{number(row[item.metric])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

function Panel({
  panel,
  points,
  width,
  height,
  band,
  center,
  active,
  showDays,
}: {
  panel: ChartPanel
  points: DayPoint[]
  width: number
  height: number
  band: number
  center: (index: number) => number
  active: number | null
  showDays: boolean
}) {
  const ticks = axisTicks(Math.max(panel.limit ?? 0, ...points.flatMap((point) => panel.series.map((item) => point[item.metric]))))
  const top = ticks.at(-1) ?? 1
  const base = height - 6
  const y = (value: number) => base - (value / top) * (base - TOP)
  const columns = panel.series.length === 1
  const barWidth = Math.min(24, Math.max(1, band - 2))
  // Cada etiqueta de día ocupa unos 64 px.
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor((width - LEFT) / 64))))

  return (
    <svg
      aria-hidden="true"
      width={width}
      height={height + (showDays ? AXIS : 0)}
      className="block overflow-visible text-[11px] tabular-nums"
    >
      {panel.title ? (
        <text x={LEFT} y={10} className="fill-muted">
          {panel.title}
        </text>
      ) : null}
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} className="stroke-line" />
          <text x={LEFT - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted">
            {axisNumber(tick)}
          </text>
        </g>
      ))}
      {active != null ? (
        <line x1={center(active)} x2={center(active)} y1={TOP} y2={base} className="stroke-muted" strokeOpacity={0.5} />
      ) : null}
      {columns
        ? points.map((point, index) => {
            const item = panel.series[0]!
            const value = point[item.metric]
            if (value === 0) return null
            const left = center(index) - barWidth / 2
            // Un día con poca actividad junto al tope no debe desaparecer.
            const head = Math.min(y(value), base - 2)
            const radius = Math.min(4, barWidth / 2, base - head)
            return (
              <path
                key={point.day}
                d={`M${left},${base}V${head + radius}q0,${-radius} ${radius},${-radius}h${barWidth - 2 * radius}q${radius},0 ${radius},${radius}V${base}Z`}
                className={FILL[item.color]}
                opacity={active == null || active === index ? 1 : 0.55}
              />
            )
          })
        : panel.series.map((item) => (
            <g key={item.metric}>
              <polyline
                points={points.map((point, index) => `${center(index)},${y(point[item.metric])}`).join(' ')}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                className={STROKE[item.color]}
              />
              {active != null && points[active] ? (
                <circle
                  cx={center(active)}
                  cy={y(points[active][item.metric])}
                  r={4}
                  strokeWidth={2}
                  className={`${FILL[item.color]} stroke-surface`}
                />
              ) : null}
            </g>
          ))}
      {panel.limit != null ? (
        <g>
          <line
            x1={LEFT}
            x2={width - RIGHT}
            y1={y(panel.limit)}
            y2={y(panel.limit)}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            className="stroke-muted"
          />
          <text x={width - RIGHT} y={y(panel.limit) - 6} textAnchor="end" className="fill-muted">
            Tope {number(panel.limit)}
          </text>
        </g>
      ) : null}
      {showDays
        ? points.map((point, index) =>
            (points.length - 1 - index) % every === 0 && center(index) > LEFT + 14 ? (
              <text
                key={point.day}
                x={Math.min(center(index), width - RIGHT - 18)}
                y={height + 13}
                textAnchor="middle"
                className="fill-muted"
              >
                {formatDay(point.day)}
              </text>
            ) : null,
          )
        : null}
    </svg>
  )
}
