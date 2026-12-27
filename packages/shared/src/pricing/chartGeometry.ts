export type ChartPad = { left: number; right: number; top: number; bottom: number }
export type ChartPoint<T> = { x: number; y: number; value: number; point: T }

/** Curva que pasa por cada punto sin picos: tramos Bézier con control a medio camino en x. */
export function smoothPath(coords: { x: number; y: number }[]): string {
  if (coords.length === 0) return ''
  if (coords.length === 1) return `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`
  let path = `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`
  for (let index = 0; index < coords.length - 1; index += 1) {
    const current = coords[index]!
    const next = coords[index + 1]!
    const midX = (current.x + next.x) / 2
    path += ` C ${midX.toFixed(1)} ${current.y.toFixed(1)}, ${midX.toFixed(1)} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`
  }
  return path
}

/**
 * Coordenadas de una gráfica de línea en un lienzo de `width × height`. Con todos los valores iguales la línea
 * queda arriba en vez de dividir entre cero. `ticks` son máximo, medio y mínimo con su altura.
 */
export function lineChart<T>(points: T[], values: number[], width: number, height: number, pad: ChartPad) {
  const [max, , min] = tickValues(values)
  const span = max - min || Math.max(Math.abs(max), 1)
  const yOf = (value: number) => pad.top + (1 - (value - min) / span) * (height - pad.top - pad.bottom)
  const coords: ChartPoint<T>[] = values.map((value, index) => ({
    x: pad.left + (index / Math.max(points.length - 1, 1)) * (width - pad.left - pad.right),
    y: yOf(value),
    value,
    point: points[index]!,
  }))
  const line = smoothPath(coords)
  const last = coords[coords.length - 1]
  const first = coords[0]
  const area = last && first ? `${line} L ${last.x.toFixed(1)} ${height - pad.bottom} L ${first.x.toFixed(1)} ${height - pad.bottom} Z` : ''
  const ticks = tickValues(values).map((value) => ({ value, y: yOf(value) }))
  return { coords, line, area, ticks }
}

/** Índice del punto más cercano a una posición horizontal (0–1) sobre la gráfica. */
export function nearestIndex(ratio: number, count: number): number {
  return Math.round(Math.min(1, Math.max(0, ratio)) * Math.max(count - 1, 0))
}

/** Hacia dónde se abre la etiqueta flotante de un punto: en el último 30 % va a la izquierda para no salirse. */
export function tooltipSide(x: number, width: number): 'left' | 'center' | 'right' {
  const ratio = width > 0 ? x / width : 0.5
  if (ratio >= 0.7) return 'left'
  return ratio <= 0.3 ? 'right' : 'center'
}

/** Valores del eje Y: máximo, medio y mínimo. Se conocen antes del margen, que depende de sus etiquetas. */
export function tickValues(values: number[]): [number, number, number] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  return [max, (min + max) / 2, min]
}

/** Ancho aproximado de un texto de números en px: SVG no mide antes de pintar. Cifras tabulares ≈ 0.6 em. */
export function labelWidth(text: string, fontSize: number): number {
  return Math.ceil(text.length * fontSize * 0.6)
}

/** Margen izquierdo justo para la etiqueta más larga, más `gap` hasta la curva. */
export function axisPadLeft(labels: string[], fontSize: number, gap = 4, minimum = 24): number {
  return Math.max(minimum, ...labels.map((label) => labelWidth(label, fontSize) + gap))
}
