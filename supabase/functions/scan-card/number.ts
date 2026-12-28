/**
 * Prefijos que son parte del número: `TG19`, `GG35`, `SV001`, `SWSH301`, `SM210`, `MEP081`. Cualquier otra sigla
 * delante (`CRLA 100/086`) es el código de la expansión. Igual que `packages/shared/src/scanner/printedNumber.ts`.
 */
const NUMBER_PREFIX = /^(?:TG|GG|SV|SVP|MEP|SWSH|SM|XY|BW|DP|HGSS|RC|AR|SH|SL)$/i
const EMPTY = /^(?:null|none|n\/a|unknown|unk|desconocido|\?)$/i

export type PrintedNumber = { number: string | null; totalInSet: number | null; setCode: string | null }

/** Separa lo impreso (`TG19/TG30`, `CRLA 100/086`, `F 186/195`) sin perder el prefijo ni pegarle otra cosa. */
export function readPrintedNumber(rawNumber: unknown, rawTotal: unknown): PrintedNumber {
  const text = textOf(rawNumber).replace(/^#\s*/, '')
  const totalText = textOf(rawTotal)
  const [head = '', tail = ''] = EMPTY.test(text) ? [] : text.split('/').map((part) => part.trim())
  const total = /^([A-Za-z]*)\s*0*(\d+)$/.exec(totalText || tail)
  const totalInSet = total && Number(total[2]) > 0 ? Number(total[2]) : null
  if (!head || head === '?') return { number: null, totalInSet, setCode: null }

  const words = head.split(/[\s·:.-]+/).filter(Boolean)
  const last = words.at(-1) ?? head
  const before = words.at(-2) ?? ''
  const [, letters = '', digits = ''] = /^([A-Za-z]*)(\d+)$/.exec(last) ?? []
  // `PROMO` o `VMAX` no traen cifras: quedan como se leyeron.
  if (!digits) return { number: head, totalInSet, setCode: null }
  if (letters.length > 1 && !NUMBER_PREFIX.test(letters)) return { number: String(Number(digits)), totalInSet, setCode: letters }
  if (letters) return { number: `${letters.toUpperCase()}${digits}`, totalInSet, setCode: codeIn(words.slice(0, -1)) }
  if (NUMBER_PREFIX.test(before)) return { number: `${before.toUpperCase()}${digits}`, totalInSet, setCode: codeIn(words.slice(0, -2)) }
  // `19/TG30`: el prefijo solo se leyó en el total.
  const gallery = /^(?:TG|GG)$/i.test(total?.[1] ?? '') ? total![1]!.toUpperCase() : ''
  return { number: gallery ? `${gallery}${digits}` : String(Number(digits)), totalInSet, setCode: codeIn(words.slice(0, -1)) }
}

/** Una letra sola es la marca de regulación, y `ES` o `EN` el idioma: ninguna es la expansión. */
function codeIn(words: string[]): string | null {
  return words.find((word) => /^[A-Za-z0-9]{2,10}$/.test(word) && !/^(?:es|en|jp|no)$/i.test(word)) ?? null
}

function textOf(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return typeof value === 'string' && !EMPTY.test(value.trim()) ? value.trim() : ''
}
