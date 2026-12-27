import { useEffect, useRef, useState } from 'react'
import { amountInCurrency, type DisplayCurrency } from '../../engine/priceEngine'
import type { FxRates } from '../../services/fx'
import { formatAxisLabels, formatPercent, withSign } from '../../lib/currency'
import { formatHistoryDay, HISTORY_RANGES, historyCoverageNote, priceChange, uniqueHistoryDays, type HistoryRange, type PriceHistoryPoint } from '../../lib/priceChange'
import { axisPadLeft, lineChart, nearestIndex, tickValues, tooltipSide } from '@kardexia/shared/pricing/chartGeometry'

export function PriceHistoryCard({
  points,
  status,
  range,
  onRange,
  currency,
  fx,
  currentMxn,
  format,
  title = 'Historial de precios',
  emptyNote = 'Historial en construcción — se actualiza diariamente',
  label = 'Historial de precios',
  note,
  summary = false,
  className = '',
}: {
  /** Los puntos que se dibujan, ya con el rango aplicado: la variación sale de ellos. */
  points: PriceHistoryPoint[]
  status: 'loading' | 'ready' | 'error'
  range: HistoryRange
  onRange: (range: HistoryRange) => void
  currency: DisplayCurrency
  fx: FxRates
  currentMxn: number | null
  format: (mxn: number | null | undefined) => string
  title?: string
  emptyNote?: string
  label?: string
  note?: string
  /** La variación va junto al título y la gráfica llena el alto de la tarjeta. */
  summary?: boolean
  className?: string
}) {
  const current = amountInCurrency(currentMxn, currency, fx)
  const enough = uniqueHistoryDays(points) >= 2
  const coverage = historyCoverageNote(points, range)

  return (
    <section aria-label={label} className={`w-full min-w-0 rounded-2xl border border-line bg-surface p-4 ${summary ? 'flex flex-col' : ''} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold tracking-wide text-paper uppercase">{title}</h3>
          {summary && status === 'ready' && enough ? <HistoryDelta points={points} format={format} compact /> : null}
        </div>
        <div className="flex rounded-full border border-line bg-raised p-0.5" role="group" aria-label="Rango del historial">
          {HISTORY_RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => onRange(item.id)}
              className={`min-h-9 rounded-full px-2.5 py-1 font-sans text-[11px] ${
                range === item.id ? 'bg-lime font-bold text-accent-fg' : 'text-paper hover:bg-subtle-hover'
              }`}
            >
              {item.id}
            </button>
          ))}
        </div>
      </div>
      {currentMxn != null ? (
        <p className="mt-4 font-display text-3xl leading-none font-bold text-paper tabular-nums">{format(currentMxn)}</p>
      ) : null}
      {!summary && status === 'ready' && enough ? <HistoryDelta points={points} format={format} /> : null}
      {status === 'loading' ? <ChartSkeleton fill={summary} /> : null}
      {status === 'error' ? <p className="mt-4 text-sm text-muted">No pude leer el historial.</p> : null}
      {status === 'ready' && !enough ? (
        <div className={`mt-4 rounded-xl border border-dashed border-line px-4 py-8 text-center ${summary ? 'grid min-h-44 flex-1 place-items-center' : ''}`}>
          <p className="text-sm text-muted">{emptyNote}</p>
        </div>
      ) : null}
      {status === 'ready' && enough ? (
        <PriceChart points={points} currency={currency} fx={fx} format={format} fill={summary} />
      ) : null}
      {status === 'ready' && current != null && enough ? (
        <p className="mt-2 text-right font-sans text-[11px] text-muted tabular-nums">Hoy {format(currentMxn)}</p>
      ) : null}
      {status === 'ready' && coverage ? <p className="mt-2 text-[11px] text-muted">{coverage}</p> : null}
      {status === 'ready' && note ? <p className="mt-2 text-[11px] text-muted">{note}</p> : null}
    </section>
  )
}

function HistoryDelta({
  points,
  format,
  compact = false,
}: {
  points: PriceHistoryPoint[]
  format: (mxn: number | null | undefined) => string
  compact?: boolean
}) {
  const change = priceChange(points)
  if (!change) return null
  return (
    <p className={`${compact ? 'mt-0.5 font-semibold' : 'mt-2'} text-sm tabular-nums ${change.deltaMxn > 0 ? 'text-up' : change.deltaMxn < 0 ? 'text-down' : 'text-muted'}`}>
      {withSign(change.deltaMxn, format)} {compact ? `· ${formatPercent(change.deltaPct)}` : `(${formatPercent(change.deltaPct)})`}
    </p>
  )
}

/** Mismo alto que la variación y la gráfica, para que nada se mueva al llegar los datos. */
function ChartSkeleton({ fill }: { fill: boolean }) {
  return (
    <div role="status" aria-label="Cargando historial" className={`animate-pulse motion-reduce:animate-none ${fill ? 'mt-3 flex min-h-48 flex-1 flex-col' : 'mt-2'}`}>
      {fill ? null : <div className="h-5 w-32 rounded-md bg-line" />}
      <svg viewBox="0 0 360 188" preserveAspectRatio="none" className={`block w-full ${fill ? 'min-h-0 flex-1' : 'mt-3 h-48'}`} aria-hidden="true">
        {[16, 90, 164].map((y) => (
          <g key={y}>
            <rect x="0" y={y - 4} width="44" height="8" rx="4" className="fill-line" />
            <line x1="56" x2="348" y1={y} y2={y} className="stroke-line" strokeDasharray="3 5" />
          </g>
        ))}
        <path
          d="M 56 128 C 92 128, 92 96, 129 96 C 165 96, 165 112, 202 112 C 238 112, 238 60, 275 60 C 311 60, 311 74, 348 74"
          fill="none"
          className="stroke-muted"
          strokeOpacity="0.45"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  )
}

const CHART_HEIGHT = 188
const AXIS_FONT = 9

function PriceChart({
  points,
  currency,
  fx,
  format,
  fill,
}: {
  points: PriceHistoryPoint[]
  currency: DisplayCurrency
  fx: FxRates
  format: (mxn: number | null | undefined) => string
  /** Usa todo el alto disponible en vez de uno fijo. */
  fill: boolean
}) {
  const [hover, setHover] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(360)
  const [height, setHeight] = useState(CHART_HEIGHT)

  useEffect(() => {
    const node = frame.current
    if (!node) return
    const update = () => {
      const next = Math.max(280, Math.round(node.clientWidth))
      setWidth((current) => (current === next ? current : next))
      if (fill) setHeight(Math.max(CHART_HEIGHT, Math.round(node.clientHeight)))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [fill])
  const values = points.map((point) => amountInCurrency(point.mxn, currency, fx) ?? point.mxn)
  const labels = formatAxisLabels(tickValues(values), currency)
  const pad = { left: axisPadLeft(labels, AXIS_FONT, 12), right: 12, top: 16, bottom: 24 }
  const { coords, line, area, ticks } = lineChart(points, values, width, height, pad)
  const active = hover == null ? null : coords[hover]
  const side = active ? tooltipSide(active.x, width) : 'center'
  const gradientId = `portfolio-fill-${points[0]?.recordedAt ?? 'chart'}`

  function move(clientX: number, bounds: DOMRect) {
    setHover(nearestIndex((clientX - bounds.left) / bounds.width, coords.length))
  }

  return (
    <div ref={frame} className={`relative mt-3 w-full ${fill ? 'min-h-48 flex-1' : ''}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMinYMin meet"
        className={`block w-full touch-none ${fill ? 'absolute inset-0 h-full' : 'h-48'}`}
        role="img"
        aria-label="Gráfica de precio"
        onPointerDown={(event) => move(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerMove={(event) => move(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#A3E635" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#A3E635" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map(({ y }, index) => {
          return (
            <g key={index}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                className="stroke-line"
                strokeDasharray="3 5"
                strokeOpacity="0.7"
              />
              <text x={pad.left - 6} y={y + 3} textAnchor="end" className="fill-muted text-[9px] tabular-nums">
                {labels[index]}
              </text>
            </g>
          )
        })}
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" className="stroke-accent-text" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {coords.map((point, index) =>
          index === 0 || index === coords.length - 1 ? (
            <text key={point.point.recordedAt} x={point.x} y={height - 6} textAnchor={index === 0 ? 'start' : 'end'} className="fill-muted text-[10px]">
              {shortDate(point.point.recordedAt)}
            </text>
          ) : null,
        )}
        {active ? (
          <g>
            <line x1={active.x} x2={active.x} y1={pad.top} y2={height - pad.bottom} className="stroke-line" strokeDasharray="3 3" />
            <circle cx={active.x} cy={active.y} r="4" className="fill-accent-text" />
          </g>
        ) : null}
      </svg>
      {active ? (
        <div
          className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-line bg-subtle px-2 py-1 text-paper shadow-sm"
          style={{
            left: `${(active.x / width) * 100}%`,
            transform: side === 'left' ? 'translateX(calc(-100% - 10px))' : side === 'right' ? 'translateX(10px)' : 'translateX(-50%)',
          }}
        >
          <p className="font-sans text-[10px] text-muted">{fullDate(active.point.recordedAt)}</p>
          <p className="font-sans text-sm tabular-nums">{format(active.point.mxn)}</p>
        </div>
      ) : null}
    </div>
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
