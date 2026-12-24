import type { CardCondition, CardLanguage, DisplayCurrency } from '../../engine/priceEngine'
import { gradesFor, isGradingCompany, type GradingCompany } from '../../lib/grading'
import { canonicalVariantId, variantLabel } from '../../services/cardVariants'

/** Una línea del archivo o de la lista, ya interpretada pero sin buscar en el catálogo. */
export type ImportRow = {
  id: number
  /** Tal como venía, para devolverla si no se resuelve. */
  source: string
  /** Celdas originales, si vino de un CSV. */
  cells: string[] | null
  name: string
  number: string | null
  total: number | null
  setName: string | null
  setCode: string | null
  quantity: number
  variant: string | null
  language: CardLanguage | null
  condition: CardCondition | null
  gradingCompany: GradingCompany | null
  grade: string | null
  certNumber: string | null
  paid: { amount: number; currency: PaidCurrency | null } | null
  /** Algo que la persona debe revisar antes de importar. */
  notes: string[]
  /** Por qué no se puede importar. */
  problem: string | null
}

export type PaidCurrency = DisplayCurrency | 'EUR'

export function blankRow(id: number, source: string, cells: string[] | null = null): ImportRow {
  return {
    id,
    source,
    cells,
    name: '',
    number: null,
    total: null,
    setName: null,
    setCode: null,
    quantity: 1,
    variant: null,
    language: null,
    condition: null,
    gradingCompany: null,
    grade: null,
    certNumber: null,
    paid: null,
    notes: [],
    problem: null,
  }
}

export function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** `199/165`, `TG12/TG30`, `SWSH020`, `#25`. El total queda null si no viene. */
export function readNumber(value: string): { number: string; total: number | null } | null {
  const text = value.trim().replace(/^(?:#|n[.º°]*\s*(?=\d))/i, '').trim()
  const match = /^([a-z]{0,5}\d{1,4}[a-z]?)(?:\s*\/\s*[a-z]{0,5}-?(\d{1,4}))?$/i.exec(text)
  if (!match) return null
  const number = /^\d+$/.test(match[1]!) ? String(Number(match[1])) : match[1]!
  return { number, total: match[2] ? Number(match[2]) || null : null }
}

export function readLanguage(value: string): CardLanguage | 'other' | null {
  const text = fold(value)
  if (!text) return null
  if (/^(en|eng|ingles|english)$/.test(text)) return 'EN'
  if (/^(es|esp|es latam|es mx|latam|espanol.*|spanish.*)$/.test(text)) return 'ES-LATAM'
  if (/^(jp|ja|jpn|japones|japonesa|japanese)$/.test(text)) return 'JP'
  return 'other'
}

export function readCondition(value: string): CardCondition | null {
  const text = fold(value)
  if (/^(nm|m|mint|gem mint)\b|near mint|casi nueva|nueva|excelente/.test(text)) return 'NM'
  if (/^(lp|sp|ex)\b|light|slightly|poco us|ligero/.test(text)) return 'LP'
  if (/^(mp|pl)\b|moderate|moderad/.test(text)) return 'MP'
  if (/^hp\b|heav|muy us/.test(text)) return 'HP'
  if (/^(dmg|dm|po)\b|damaged|poor|danad/.test(text)) return 'DMG'
  return null
}

/** Acabado escrito en cualquiera de los formatos. Null si el texto no habla de un acabado. */
export function readVariant(value: string): string | null {
  const text = fold(value)
  if (!text) return null
  if (/^(normal|non holo|non foil|nonfoil|regular|sin holo)\b/.test(text)) return 'normal'
  if (!/holo|foil|reverse|reversa|1st|first ed|primera ed|1a ed|unlimited|ilimitada|shadowless|promo/.test(text)) return null
  return canonicalVariantId(
    text
      .replace(/reversa/g, 'reverse')
      .replace(/primera ed\w*|1a ed\w*/g, '1st edition')
      .replace(/ilimitada/g, 'unlimited')
      .replace(/\bfoil\b/g, 'holo'),
  )
}

/** Un acabado que no es de los que cotiza Kardexia: `Cosmos Holo` no es la Holo de siempre. */
export function isPlainVariant(value: string): boolean {
  const known = new Set(
    'normal holo holofoil foil reverse reversa unlimited ilimitada shadowless 1st first edition primera edicion 1a promo non nonfoil regular sin'.split(' '),
  )
  return fold(value)
    .split(' ')
    .every((word) => known.has(word))
}

export function readGrade(value: string): { company: GradingCompany | null; grade: string | null; note: string | null } {
  const text = value.trim()
  const none = { company: null, grade: null, note: null }
  if (!text || /^(ungraded|raw|none|no|n\/a|sin grad\w*|-+)$/i.test(text)) return none
  const company = /[a-z]+/i.exec(text)?.[0]?.toUpperCase()
  const number = /\d+(?:\.\d+)?/.exec(text)?.[0]
  if (!number) return /near|mint|play|damaged|loose/i.test(text) ? none : { ...none, note: `Grado «${text}» no reconocido` }
  if (!isGradingCompany(company)) {
    return { ...none, note: `«${text}» no dice una certificadora disponible: se guardará como raw` }
  }
  const plain = String(Number(number))
  const special = gradesFor(company).find((item) => /[a-z]/i.test(item) && fold(text).includes(fold(item)))
  const grade = special ?? gradesFor(company).find((item) => item === plain)
  return grade ? { company, grade, note: null } : { ...none, note: `Grado «${text}» no reconocido` }
}

export function readQuantity(value: string): number | null {
  const text = value.trim().replace(/^[x×]\s*|\s*[x×]$/gi, '')
  if (!text) return 1
  const count = Number(text)
  return Number.isInteger(count) && count >= 0 && count <= 9999 ? count : null
}

/** Quita del nombre lo que las tiendas le agregan: ` - 199/165`, `#25`, `(Full Art)`, `[Reverse Holo]`. */
export function cleanName(row: ImportRow, raw: string): void {
  let name = raw.replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim()
  name = name.replace(/\s*[[(]([^\])]*)[\])]/g, (_all, inner: string) => {
    const variant = readVariant(inner)
    if (variant && !row.variant) {
      row.variant = variant
      if (!isPlainVariant(inner)) row.notes.push(unknownVariant(inner))
    }
    return ' '
  })
  const tail = /\s*(?:[-–—]\s*|#\s*)([a-z]{0,5}\d{1,4}[a-z]?(?:\s*\/\s*[a-z]{0,5}\d{1,4})?)\s*$/i.exec(name)
  const number = tail ? readNumber(tail[1]!) : null
  if (tail && number) {
    if (!row.number) Object.assign(row, number)
    else if (row.total == null && number.number === row.number) row.total = number.total
    name = name.slice(0, tail.index)
  }
  row.name = name.replace(/\s+/g, ' ').trim()
}

export function unknownVariant(text: string): string {
  return `Acabado «${text.trim()}»: Kardexia lo guardaría como ${variantLabel(readVariant(text) ?? 'normal')}`
}
