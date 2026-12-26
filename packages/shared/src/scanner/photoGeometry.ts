import type { Region } from './pageBox.ts'

export const CARD_RATIO = 2.5 / 3.5
/** Por debajo no se lee ni el nombre de una carta. */
const MIN_SIDE = 200
const CORNER_LONG_SIDE = 512
const CORNER_SPAN = 0.5
const CORNER_INSET = 0.04

export function sizeProblem(width: number, height: number): string | null {
  return Math.min(width, height) < MIN_SIDE ? 'La foto es muy pequeña para leer las cartas. Usa la original.' : null
}

/** El rectángulo más grande con forma de carta, al centro de la foto. */
export function centerRegion(width: number, height: number): Region {
  if (width / height > CARD_RATIO) {
    const sw = height * CARD_RATIO
    return { sx: (width - sw) / 2, sy: 0, sw, sh: height }
  }
  const sh = width / CARD_RATIO
  return { sx: 0, sy: (height - sh) / 2, sw: width, sh }
}

/** Esquina inferior izquierda de una carta, donde va el número, y el tamaño con que se envía. */
export function cornerRegion(width: number, height: number): Region & { width: number; height: number } {
  const sx = clamp(width * CORNER_INSET, 0, width - 1)
  const sy = clamp(height - height * CORNER_SPAN - height * CORNER_INSET, 0, height - 1)
  const sw = clamp(width * CORNER_SPAN, 1, width - sx)
  const sh = clamp(height * CORNER_SPAN, 1, height - sy)
  const scale = CORNER_LONG_SIDE / Math.max(sw, sh)
  return { sx, sy, sw, sh, width: Math.max(1, Math.round(sw * scale)), height: Math.max(1, Math.round(sh * scale)) }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
