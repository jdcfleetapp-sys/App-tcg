import { parseMoney } from '../binders/paidPrice'
import { toCsv } from '../../lib/csv'
import {
  blankRow,
  cleanName,
  fold,
  isPlainVariant,
  readCondition,
  readGrade,
  readLanguage,
  readNumber,
  readQuantity,
  readVariant,
  unknownVariant,
  type ImportRow,
  type PaidCurrency,
} from './importRows'

export type CsvFormat = 'collectr' | 'pricecharting' | 'tcgplayer' | 'kardexia' | 'generic'

export const FORMAT_LABELS: Record<CsvFormat, string> = {
  collectr: 'Collectr',
  pricecharting: 'PriceCharting',
  tcgplayer: 'TCGplayer',
  kardexia: 'Kardexia',
  generic: 'Archivo propio',
}

export const MAX_IMPORT_ROWS = 3000

/** Los que se pueden asignar a mano, en el orden de la pantalla. */
export const MAPPED_FIELDS = [
  ['name', 'Nombre'],
  ['set', 'Set'],
  ['number', 'Número'],
  ['quantity', 'Cantidad'],
  ['variant', 'Variante'],
  ['grade', 'Grado'],
  ['paid', 'Precio pagado'],
  ['currency', 'Moneda'],
  ['language', 'Idioma'],
  ['condition', 'Condición'],
] as const

export type CsvField =
  | (typeof MAPPED_FIELDS)[number][0]
  | 'setCode'
  | 'category'
  | 'gradingCompany'
  | 'certNumber'
  | 'watchlist'

export type ColumnMap = Partial<Record<CsvField, number>>

/** Encabezados conocidos, ya sin acentos ni signos. El primero de la lista gana. */
const ALIASES: Record<CsvField, string[]> = {
  name: ['simple name', 'product name', 'nombre', 'carta', 'name', 'card name', 'card', 'pokemon', 'title'],
  set: ['set name', 'console name', 'set', 'expansion', 'edicion', 'coleccion', 'series'],
  setCode: ['set code', 'codigo de set', 'codigo set'],
  number: ['card number', 'numero', 'number', 'no', 'num', 'n', 'collector number', 'numero de carta'],
  quantity: ['quantity', 'cantidad', 'total quantity', 'qty', 'cant', 'copias', 'count'],
  variant: ['variance', 'printing', 'variante', 'variant', 'acabado', 'finish', 'foil'],
  grade: ['grade', 'grado', 'condition string', 'graduacion'],
  gradingCompany: ['certificadora', 'grading company', 'grader'],
  certNumber: ['certificado', 'cert number', 'certification number'],
  paid: [
    'average cost paid', 'cost basis in pennies', 'cost basis', 'precio pagado', 'precio pagado mxn', 'pagado c u mxn', 'cuanto pagaste',
    'cuanto pagaste mxn', 'costo', 'costo pagado', 'precio de compra', 'purchase price', 'price paid', 'cost', 'paid', 'pagado',
  ],
  currency: ['moneda', 'currency', 'divisa', 'purchase price currency'],
  language: ['language', 'idioma', 'lenguaje'],
  condition: ['card condition', 'condition', 'condicion', 'estado'],
  category: ['category', 'product line', 'categoria', 'juego', 'game'],
  watchlist: ['watchlist'],
}

/** Columnas que se entienden y no se importan: no hace falta preguntar por ellas. */
const IGNORED =
  /^(id|sku|notes?|notas?|rarity|rareza|portfolio name|folder|carpeta|date .*|fecha.*|market price.*|price.*|tcg.*|product id|title|photo url|include string|add to quantity|intercambio.*|efectivo.*|mercado.*|trato.*|product name|unidad.*|motivo|texto original)$/

export function mapColumns(headers: string[]): ColumnMap {
  const folded = headers.map(fold)
  const map: ColumnMap = {}
  const taken = new Set<number>()
  for (const [field, names] of Object.entries(ALIASES) as [CsvField, string[]][]) {
    for (const name of names) {
      const index = folded.indexOf(name)
      if (index < 0 || taken.has(index)) continue
      map[field] = index
      taken.add(index)
      break
    }
  }
  return map
}

export function detectFormat(headers: string[]): CsvFormat {
  const has = (...names: string[]) => names.every((name) => headers.some((header) => fold(header) === name))
  if (has('product name', 'console name')) return 'pricecharting'
  if (has('product name', 'average cost paid') || has('product name', 'variance', 'card number')) return 'collectr'
  if (has('tcgplayer id') || has('simple name') || has('printing', 'card number') || (has('product line') && has('set name'))) {
    return 'tcgplayer'
  }
  if (has('nombre', 'numero', 'precio pagado') || has('carta', 'expansion', 'numero')) return 'kardexia'
  return 'generic'
}

/** Hay que preguntar qué es cada columna: falta el nombre o alguna no se reconoce. */
export function needsMapping(headers: string[], format: CsvFormat, map: ColumnMap): boolean {
  if (map.name == null) return true
  if (format !== 'generic') return false
  const used = new Set(Object.values(map))
  return headers.some((header, index) => !used.has(index) && header.trim() !== '' && !IGNORED.test(fold(header)))
}

export function defaultCurrency(format: CsvFormat): PaidCurrency {
  return format === 'kardexia' || format === 'generic' ? 'MXN' : 'USD'
}

function currencyOf(text: string): PaidCurrency | null | 'other' {
  const folded = text.trim().toUpperCase()
  if (!folded) return null
  const code = /(?<![A-Z])(?:MXN|USD|ARS|CLP|COP|PEN|EUR)(?![A-Z])/.exec(folded)?.[0]
  if (code) return code as PaidCurrency
  if (/MX\$|PESOS? MEX/.test(folded)) return 'MXN'
  if (/US\$|D[OÓ]LAR/.test(folded)) return 'USD'
  if (folded.includes('€')) return 'EUR'
  if (/[£¥]|[A-Z]{3}/.test(folded)) return 'other'
  return null
}

export function rowsFromTable(table: string[][], headers: string[], map: ColumnMap, format: CsvFormat, firstId = 0): ImportRow[] {
  const pennies = map.paid != null && /pennies/.test(fold(headers[map.paid] ?? ''))
  const named = currencyOf(map.paid == null ? '' : (headers[map.paid] ?? ''))
  const headerCurrency = named === 'other' ? null : named
  return table.map((cells, index) => {
    // El inventario que exporta Kardexia antepone ' a un texto que Excel leería como fórmula.
    const get = (field: CsvField) => (map[field] == null ? '' : (cells[map[field]!] ?? '').trim().replace(/^'(?=[=+\-@])/, ''))
    const row = blankRow(firstId + index, sourceLine(get), cells)

    const number = get('number')
    const parsed = number ? readNumber(number) : null
    if (parsed) Object.assign(row, parsed)
    else if (number) row.notes.push(`Número «${number}» no reconocido`)

    const variant = get('variant')
    if (variant) {
      row.variant = readVariant(variant)
      if (!isPlainVariant(variant)) row.notes.push(unknownVariant(variant))
    }
    const condition = get('condition')
    row.condition = readCondition(condition)
    // TCGplayer escribe las dos cosas juntas: `Near Mint Reverse Holofoil`.
    row.variant ??= readVariant(condition)

    cleanName(row, get('name'))
    readSet(row, get('set'), get('setCode'))

    const company = get('gradingCompany')
    const graded = readGrade([company, get('grade')].filter(Boolean).join(' '))
    row.gradingCompany = graded.company
    row.grade = graded.grade
    row.certNumber = graded.company ? get('certNumber') || null : null
    if (graded.note) row.notes.push(graded.note)
    if (!row.condition) row.condition = readCondition(get('grade').replace(/.*\d.*/, ''))

    const category = fold(get('category'))
    const language = readLanguage(get('language'))
    if (language === 'other') row.notes.push(`Kardexia no guarda cartas en «${get('language')}»: elige con cuál idioma registrarla`)
    else row.language = language
    if (/japan|japones/.test(`${category} ${fold(get('set'))}`)) row.language = 'JP'

    const quantity = readQuantity(get('quantity'))
    if (quantity == null) row.problem = `Cantidad «${get('quantity')}» no válida`
    else if (quantity === 0) row.problem = 'Cantidad 0'
    else row.quantity = quantity

    readPaid(row, get('paid'), get('currency'), { pennies, headerCurrency, zeroIsEmpty: format !== 'kardexia' && format !== 'generic' })

    if (/^(true|yes|si|1)$/i.test(get('watchlist'))) row.problem = 'Es de tu watchlist, no de tu colección'
    if (category && !/pokemon/.test(category)) row.problem = `Es de ${get('category')}: por ahora solo hay cartas Pokémon`
    if (!row.name && !row.number) row.problem ??= 'Sin nombre ni número'
    return row
  })
}

/** La fila como se escribiría en una lista: se entiende de un vistazo y se puede volver a pegar. */
function sourceLine(get: (field: CsvField) => string): string {
  const [name, number, quantity] = [get('name'), get('number'), get('quantity')]
  const title = quantity && quantity !== '1' ? `${quantity} ${name}` : name
  return [title, get('set'), name.includes(number) ? '' : number, get('variant')].filter(Boolean).join(' - ') || 'Fila sin datos'
}

export function readSet(row: ImportRow, set: string, code = ''): void {
  row.setName = set || null
  row.setCode = code || null
  // `SV2a: Pokemon Card 151`: las expansiones japonesas se buscan por ese código.
  const prefix = /^([a-z]{1,4}\d{1,2}[a-z]?)\s*:/i.exec(set)?.[1]
  if (!row.setCode && prefix && /^(?:sv|sm|s|m)\d+[a-z]$/i.test(prefix)) row.setCode = prefix
}

function readPaid(
  row: ImportRow,
  text: string,
  currencyText: string,
  options: { pennies: boolean; headerCurrency: PaidCurrency | null; zeroIsEmpty: boolean },
) {
  if (!text || /^(-|n\/?a|null)$/i.test(text)) return
  const amount = parseMoney(text)
  if (amount == null || amount < 0) {
    row.notes.push(`Costo «${text}» no válido: se importaría sin costo`)
    return
  }
  // En estas apps el 0 es el valor de una carta sin costo registrado.
  if (amount === 0 && options.zeroIsEmpty) return
  const currency = currencyOf(currencyText) ?? currencyOf(text) ?? options.headerCurrency
  if (currency === 'other') {
    row.notes.push(`No hay tipo de cambio para «${currencyText || text}»: se importaría sin costo`)
    return
  }
  row.paid = { amount: options.pennies ? amount / 100 : amount, currency }
}

const TEMPLATE = [
  ['Nombre', 'Set', 'Número', 'Cantidad', 'Variante', 'Idioma', 'Condición', 'Grado', 'Precio pagado', 'Moneda'],
  ['Charizard ex', '151', '199/165', 1, 'Holo', 'EN', 'NM', '', 2500, 'MXN'],
  ['Bulbasaur', '151', '1/165', 4, 'Reverse Holo', 'ES-LATAM', 'NM', '', 15, 'MXN'],
  ['Umbreon VMAX', 'Evolving Skies', '215/203', 1, 'Holo', 'EN', 'NM', 'PSA 10', 900, 'USD'],
  ['Pikachu', 'SWSH Black Star Promos', 'SWSH020', 2, '', 'EN', 'LP', '', '', ''],
]

export function templateCsv(): string {
  return toCsv(TEMPLATE)
}
