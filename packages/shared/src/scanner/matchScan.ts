/**
 * Parte pura del emparejamiento del escáner: normaliza la lectura y puntúa candidatas sin red.
 * Las consultas al catálogo viven en cada app (`src/features/scanner/matchScan.ts` en la web).
 */
import type { CardLanguage } from '../pricing/priceEngine.ts'
import type { CardHit } from '../types/cards.ts'
import { REPRINTED_NUMBERS } from './classicReprints.ts'
import { isRuledOut, type Verdict, type VisualTraits } from './traits.ts'

/** `-c` es la Colección Clásica (marco retro); sin él, el set principal de ese aniversario. */
export type ScanStamp = '30th' | '30th-c' | '25th' | '25th-c' | '1st_edition'

export type ScanRead = VisualTraits & {
  game: 'pokemon' | 'other'
  name: string
  number: string | null
  totalInSet: number | null
  setCode: string | null
  hp: number | null
  firstAttack: string | null
  visualRarity: string | null
  stamp: ScanStamp | null
  /** Expansiones a las que apunta el nombre del set, si se conoce. El escáner no lo lee. */
  setIds?: string[]
  /** Gemini avisó que no leyó bien esta carta. Solo se confirma si el catálogo respalda nombre, número y denominador. */
  unsure?: boolean
  /** Algún dígito del número se vio borroso: puede ser el de la carta de al lado (185 por 186). */
  numberUnsure?: boolean
  /** Se ve un sello de aniversario, pero no se distingue cuál. */
  stampUnsure?: boolean
  /** Número descartado: con ese nombre no existe en ninguna expansión de ese total. Solo sirve para desempatar. */
  guessedNumber?: string | null
  /** Otra carta de la misma foto trae exactamente los mismos datos. */
  repeated?: boolean
  language: CardLanguage | null
  /** El idioma salió de texto dudoso: en una página manda el de la mayoría. */
  languageUnsure?: boolean
  nameJa: string | null
  remaining: number | null
  unlimited: boolean
}

/** `Mew` con número `VMAX` es `Mew VMAX` sin número: el lector a veces parte ahí el nombre. */
export function joinSuffix(name: string, number: string | null): { name: string; number: string | null } {
  if (!name || !/^(v|vmax|vstar|v-union|ex|gx|break|lv\.?x)$/i.test(number ?? '')) return { name, number }
  return { name: `${name} ${number}`, number: null }
}

/** Los dígitos deciden el aniversario; el sello, si es la Colección Clásica. Sin dígitos, un sello dudoso no cuenta. */
export function readStamp(digits: unknown, stamp: unknown, confidence: unknown): ScanStamp | null {
  const named = cleanStamp(stamp)
  const year = cleanStamp(digits)
  if (year === '30th') return named?.endsWith('-c') ? '30th-c' : '30th'
  if (year === '25th') return named?.endsWith('-c') ? '25th-c' : '25th'
  if (year) return year
  if (typeof confidence === 'string' && confidence.trim().toLowerCase() === 'low') return null
  return named
}

function cleanStamp(value: unknown): ScanStamp | null {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
  if (!text || text === 'null' || text === 'none') return null
  const classic = text.endsWith('thc') || text.includes('classic')
  if (text.includes('30')) return classic ? '30th-c' : '30th'
  if (text.includes('25')) return classic ? '25th-c' : '25th'
  if (text.includes('1st') || text.includes('firstedition') || text === 'edition1') return '1st_edition'
  return null
}

export function normalizeScanLanguage(value: unknown): CardLanguage | null {
  if (typeof value !== 'string') return null
  const text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toLowerCase()
  if (!text || text === 'null' || text === 'other' || text === 'unknown') return null
  if (text === 'jp' || text === 'ja' || text.includes('japan') || text.includes('japones')) return 'JP'
  if (text === 'es-latam' || text.startsWith('es') || text.includes('spanish') || text.includes('espanol')) return 'ES-LATAM'
  if (text === 'en' || text.startsWith('en') || text.includes('english') || text.includes('ingles')) return 'EN'
  return null
}

export function scanLanguageFor(language: CardLanguage | null | undefined, fallback: CardLanguage): CardLanguage {
  return language === 'EN' || language === 'ES-LATAM' || language === 'JP' ? language : fallback
}

export type ScanMatch = {
  selected: CardHit | null
  confidence: 'high' | 'review'
  candidates: CardHit[]
  /** La lectura ya contrastada con el catálogo: nombre corregido y sin un número que no existe. */
  read?: ScanRead
  /** Expansiones donde existe una carta con ese nombre exacto. */
  setIds?: string[]
}

export type CardHints = { hp: number | null; rarity: string; attack: string }

export const MAIN_30TH_SETS = ['30th']
export const CLASSIC_30TH_SETS = ['30th-c']
export const CLASSIC_25TH_SETS = ['cel25cc', 'cel25c', 'cel25']
/** Copian el número impreso de la carta original; el catálogo las numera aparte. */
const CLASSIC_REPRINT_SETS = ['30th-c', 'cel25cc', 'cel25c']
export const SET_LABELS: Record<string, { es: string; en: string }> = {
  '30th': { es: 'Celebración 30.º Aniversario', en: '30th Celebration' },
  '30th-c': { es: 'Colección Clásica del 30.º Aniversario', en: '30th Classic Collection' },
  cel25cc: { es: 'Celebrations Classic Collection', en: 'Celebrations Classic Collection' },
  cel25c: { es: 'Celebrations Classic Collection', en: 'Celebrations Classic Collection' },
  cel25: { es: 'Celebrations', en: 'Celebrations' },
}

export function normalizeCardName(value: string): string {
  let text = value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/☆/g, ' star ')
    .replace(/δ/g, ' delta ')
    .replace(/&/g, ' and ')
    .replace(/-/g, ' ')
    .replace(/\./g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  text = text.replace(/\bdelta species\b/g, 'delta')
  text = text.replace(/\blv\s*x\b/g, 'lv x')
  text = text.replace(/^m\s+/, 'mega ')
  return text.replace(/\s+/g, ' ').trim()
}

export function baseCardName(value: string): string {
  return normalizeCardName(value)
    .replace(/\b(mega|prime|delta|lv x|ex|gx)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Mismo nombre, o uno contiene completo al otro: `Boss's Orders` y `Boss's Orders (Giovanni)`. */
export function sameName(name: string, hit: CardHit): boolean {
  const wanted = baseCardName(name)
  if (!wanted) return false
  return hitNames(hit).some((candidate) => {
    const found = baseCardName(candidate)
    return found !== '' && (found === wanted || ` ${found} `.includes(` ${wanted} `) || ` ${wanted} `.includes(` ${found} `))
  })
}

export function hasExactName(name: string, hit: CardHit): boolean {
  const wanted = normalizeCardName(name)
  return wanted !== '' && hitNames(hit).some((candidate) => normalizeCardName(candidate) === wanted)
}

export type JudgedHit = { hit: CardHit; verdict: Verdict; loaded: boolean }

export function hasTraits(scan: ScanRead): boolean {
  return scan.hp != null || Boolean(scan.firstAttack || scan.borderColor || scan.cardMechanic || scan.artStyle || scan.energyType)
}

/** El ataque leído es de otra carta con ese nombre, no de esta. */
export function attackElsewhere(own: Verdict, others: JudgedHit[]): boolean {
  return own.attack === false && others.some(({ verdict }) => verdict.attack === true && !isRuledOut(verdict))
}

/**
 * Los rasgos bastan sin número: PS y ataque son de esta carta y ninguna otra con ese nombre los cumple. Si queda
 * otra versión posible (la Full Art del mismo `ex`, una promo con el mismo ataque), no se confirma.
 */
export function traitsProve(scan: ScanRead, best: JudgedHit, namesakes: JudgedHit[]): boolean {
  if (scan.repeated || scan.stampUnsure || !best.loaded || !hasExactName(scan.name, best.hit)) return false
  const { verdict } = best
  if (verdict.conflicts.length > 0 || verdict.fit === 'clash') return false
  // Un `ex` normal ya llena casi todo el cuadro y se confunde con su Full Art, que vale mucho más. Leer un arte
  // especial basta para proponerla, no para darla por buena sin su número.
  const special = scan.artStyle != null && scan.artStyle !== 'standard'
  const possible = ({ verdict: other }: JudgedHit) => other.conflicts.every((conflict) => conflict === 'art' && special)
  const rivals = namesakes.filter(
    (item) => item.hit.id !== best.hit.id && possible(item) && !(verdict.attack === true && item.verdict.attack === false && item.loaded),
  )
  if (rivals.length > 0) return false
  if (verdict.hp === true && verdict.attack === true) return true
  // Sin ataque legible hace falta que el resto se haya visto bien.
  if (scan.unsure || verdict.attack === false) return false
  return verdict.hp === true ? verdict.art === true || verdict.border === true : scan.cardMechanic === 'Trainer' && namesakes.length === 1
}

export type MatchPools = {
  numbered: CardHit[]
  byName: CardHit[]
  thirtieth?: CardHit[]
  twentyFifth?: CardHit[]
  /** Set principal del 30.º aniversario. Solo se usa si se leyó un sello. */
  thirtiethMain?: CardHit[]
}

/** Lo impreso también está en una reimpresión clásica: sin leer el sello no se sabe cuál es. */
export function mayBeReprint(scan: ScanRead): boolean {
  if (!scan.number) return false
  if (scan.totalInSet) return REPRINTED_NUMBERS.has(`${scan.number}/${scan.totalInSet}`)
  return [...REPRINTED_NUMBERS].some((printed) => printed.startsWith(`${scan.number}/`))
}

const OFFICIAL_TOTAL = 100
const FULL_TOTAL = 60
export const SET_CODE = 30
const WRONG_TOTAL = -100

/**
 * El denominador impreso es el conteo oficial (el 165 de `199/165`); el total con secretas es respaldo.
 * Un número con letras (`TG01`, `SWSH020`) y las reimpresiones clásicas no siguen el conteo de su set:
 * que no coincida no cuenta en contra.
 */
export function totalScore(
  scan: Pick<ScanRead, 'number' | 'totalInSet'>,
  setId: string,
  official: number | null,
  full: number | null,
): number {
  if (!scan.totalInSet) return 0
  if (official === scan.totalInSet) return OFFICIAL_TOTAL
  if (full === scan.totalInSet) return FULL_TOTAL
  if (official == null || !/^\d+$/.test(scan.number ?? '')) return 0
  if (CLASSIC_REPRINT_SETS.includes(setId)) return 0
  return WRONG_TOTAL
}

/** Código impreso contra la abreviatura (`MEW`), el id (`svp`) o el nombre (`151`) de la expansión. */
export function codeScore(
  scanned: string | null,
  setId: string,
  abbreviation: string | null,
  names: (string | null | undefined)[] = [],
): number {
  if (!scanned) return 0
  const code = scanned.toLowerCase()
  // El idioma va pegado al código en la carta: `MEW EN` puede leerse como `MEWEN`.
  const short = abbreviation?.split(':')[0]?.toLowerCase()
  if (short && (code === short || code === `${short}en` || code === `${short}es`)) return SET_CODE
  const id = setId.toLowerCase()
  if (code === id || `${code}p` === id) return SET_CODE
  return names.some((name) => name && normalizeCardName(name) === code) ? SET_CODE : 0
}

export const STAMP_YEAR = 100
export const STAMP_COLLECTION = 10
export const SAME_NUMBER = 60
const HP_MATCH = 16

/** Qué tanto coincide lo impreso con esa carta de aniversario. */
export function printScore(scan: ScanRead, hit: CardHit, official: number | null, full: number | null): number {
  const total = totalScore(scan, hit.setId, official, full)
  const sameNumber = Boolean(scan.number) && sameCollectorNumber(hit.localId, scan.number ?? '')
  if (isClassicSet(hit.setId)) {
    // Llevan el número de la carta original (58/102); el catálogo las numera aparte (14/30).
    if (!scan.number) return total
    if (scan.totalInSet && REPRINTED_NUMBERS.has(`${scan.number}/${scan.totalInSet}`)) return OFFICIAL_TOTAL + SAME_NUMBER
    if (sameNumber && (total > 0 || !scan.totalInSet)) return total + SAME_NUMBER
    return scan.totalInSet ? WRONG_TOTAL : 0
  }
  if (!scan.number) return total
  return total + (sameNumber ? SAME_NUMBER : -SAME_NUMBER)
}

export function anniversaryOf(stamp: ScanStamp | null): 30 | 25 | null {
  if (stamp === '30th' || stamp === '30th-c') return 30
  if (stamp === '25th' || stamp === '25th-c') return 25
  return null
}

export function yearOfSet(setId: string): 30 | 25 {
  return setId.startsWith('30th') ? 30 : 25
}

export function isClassicSet(setId: string): boolean {
  return CLASSIC_REPRINT_SETS.includes(setId)
}

export function usableTwentyFifth(hit: CardHit, scan: ScanRead): boolean {
  if (hit.setId === 'cel25cc' || hit.setId === 'cel25c') return true
  if (hit.setId !== 'cel25') return false
  return Boolean(scan.number) && sameCollectorNumber(hit.localId, scan.number ?? '')
}

export function orderHalves(hits: CardHit[], scan: ScanRead): CardHit[] {
  if (hits.length < 2) return hits
  const groups = new Map<string, CardHit[]>()
  for (const hit of hits) {
    const key = `${hit.setId}:${normalizeCardName(hit.nameEn || hit.name)}`
    const list = groups.get(key) ?? []
    list.push(hit)
    groups.set(key, list)
  }
  const ordered: CardHit[] = []
  for (const list of groups.values()) {
    if (list.length < 2) {
      ordered.push(...list)
      continue
    }
    const sorted = [...list].sort((left, right) => localOrder(left.localId) - localOrder(right.localId))
    const printed = scan.number && /^\d+$/.test(scan.number) ? Number(scan.number) : null
    if (printed == null) {
      ordered.push(...sorted)
      continue
    }
    const chosen = printed % 2 === 0 ? sorted[sorted.length - 1] : sorted[0]
    ordered.push(chosen ?? sorted[0]!, ...sorted.filter((hit) => hit.id !== chosen?.id))
  }
  return ordered
}

export function localOrder(localId: string): number {
  const digits = localId.replace(/\D/g, '')
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER
}

export function matchNamesInSet(hits: CardHit[], name: string): CardHit[] {
  const full = normalizeCardName(name)
  if (!full) return []
  const exact = hits.filter((hit) => hitNames(hit).some((candidate) => normalizeCardName(candidate) === full))
  if (exact.length > 0) return exact
  const base = baseCardName(name)
  if (!base) return []
  const loose = hits.filter((hit) => hitNames(hit).some((candidate) => baseCardName(candidate) === base))
  return loose.length === 1 ? loose : []
}

export function hitNames(hit: CardHit): string[] {
  return [hit.name, hit.nameEn, hit.nameEs, hit.nameJa].filter((value): value is string => Boolean(value))
}

export function finishMatch(
  selected: CardHit | null,
  confidence: ScanMatch['confidence'],
  pool: CardHit[],
  anniversary: CardHit[],
  originals: CardHit[],
): ScanMatch {
  const otherHalf = selected ? anniversary.filter((hit) => hit.setId === selected.setId && hit.id !== selected.id && normalizeCardName(hit.nameEn || hit.name) === normalizeCardName(selected.nameEn || selected.name)) : []
  const ordered = dedupeHits([
    ...(selected ? [selected] : []),
    ...otherHalf,
    ...originals,
    ...anniversary,
    ...pool,
  ]).slice(0, 12)
  return { selected, confidence, candidates: placeFirst(selected, ordered) }
}

export function isAnniversarySet(setId: string): boolean {
  return setId === '30th-c' || setId === 'cel25cc' || setId === 'cel25c' || setId === '30th' || setId === 'cel25'
}

export function numberBoost(hit: CardHit, scan: ScanRead): number {
  if (!scan.number || !sameCollectorNumber(hit.localId, scan.number)) return 0
  return 100
}

export function sameCollectorNumber(cardNumber: string, scanned: string): boolean {
  const left = collectorNumber(cardNumber)
  const right = collectorNumber(scanned)
  if (!left || !right) return false
  return left === right
}

export function printedNumber(read: ScanRead | null, hit: CardHit | null): string {
  if (hit?.numberLabel) return hit.numberLabel
  if (read?.number && read.totalInSet) return `${read.number}/${read.totalInSet}`
  return read?.number ?? ''
}

function collectorNumber(value: string): string {
  const head = value.trim().replace(/^#/, '').split('/')[0]?.trim() ?? ''
  if (!head) return ''
  if (/^\d+$/.test(head)) return String(Number(head))
  const printed = /^([a-z]+)0*(\d+)$/i.exec(head)
  if (!printed) return head.toLowerCase()
  // `MEP081` y `SVP056` están en el catálogo solo con la cifra; `TG05` y `SWSH020`, con su prefijo.
  const prefix = printed[1]!.toLowerCase()
  return prefix === 'mep' || prefix === 'svp' ? printed[2]! : `${prefix}${printed[2]}`
}

export function dedupeHits(hits: CardHit[]): CardHit[] {
  const seen = new Set<string>()
  return hits.filter((hit) => {
    if (seen.has(hit.id)) return false
    seen.add(hit.id)
    return true
  })
}

function placeFirst(hit: CardHit | null, hits: CardHit[]): CardHit[] {
  if (!hit) return hits
  return [hit, ...hits.filter((item) => item.id !== hit.id)]
}

export function hintScore(scan: ScanRead, hints: CardHints): number {
  const hpMatch = scan.hp != null && hints.hp === scan.hp
  const rarityMatch = Boolean(scan.visualRarity && sameRarityTier(scan.visualRarity, hints.rarity))
  let score = 0
  if (hpMatch && rarityMatch) score += 80
  else if (hpMatch) score += HP_MATCH
  else if (rarityMatch) score += 14
  if (scan.firstAttack && hints.attack && fold(hints.attack) === fold(scan.firstAttack)) score += 6
  return score
}

function sameRarityTier(visual: string, catalog: string): boolean {
  const left = rarityTier(visual)
  const right = rarityTier(catalog)
  if (!left || !right) return false
  return left === right
}

function rarityTier(value: string): string | null {
  const text = fold(value)
  if (!text) return null
  if (text.includes('special illustration') || text.includes('ilustracion especial')) return 'sir'
  if (text.includes('hyper') || text.includes('hiper')) return 'hyper'
  if (text.includes('full art') || text.includes('illustration') || text.includes('ilustracion')) return 'illustration'
  if (text.includes('ultra')) return 'ultra'
  if (text.includes('double') || text.includes('doble')) return 'double'
  if (text.includes('secret') || text.includes('secreta')) return 'secret'
  if (text.includes('rare') || text.includes('rara')) return 'rare'
  if (text.includes('common') || text.includes('comun') || text.includes('uncommon') || text.includes('infrecuente')) return 'common'
  return null
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}
