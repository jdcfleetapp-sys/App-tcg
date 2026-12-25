import type { CardLanguage } from '../../engine/priceEngine'
import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import { resolveCardImageCandidates } from '../../lib/cardImages'
import { isJapaneseCardId } from '../../lib/cardLanguage'
import { REPRINTED_NUMBERS } from '../../data/classicReprints'
import { hasJapaneseScript, translateLatinPokemonQuery } from '../../data/pokemonNamesJa'
import {
  cardImageFromTcgcsv,
  getJapaneseSetCards,
  getSetCards,
  listJapaneseSetSeries,
  loadSetCardImages,
  type SetCard,
  type TcgcsvCardImages,
} from '../../services/sets'
import { getBilingualSets, searchCards, searchJapaneseCards, type CardHit } from '../../services/tcgdex'
import { editDistance, isRuledOut, judgeCard, loadFacts, nameWithMechanic, type CardFacts, type Verdict, type VisualTraits } from './traits'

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

type CardHints = { hp: number | null; rarity: string; attack: string }

const MAIN_30TH_SETS = ['30th']
export const CLASSIC_30TH_SETS = ['30th-c']
export const CLASSIC_25TH_SETS = ['cel25cc', 'cel25c', 'cel25']
/** Copian el número impreso de la carta original; el catálogo las numera aparte. */
const CLASSIC_REPRINT_SETS = ['30th-c', 'cel25cc', 'cel25c']
const SET_LABELS: Record<string, { es: string; en: string }> = {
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

export async function matchScan(scan: ScanRead): Promise<ScanMatch> {
  if (scan.language === 'JP' || scan.nameJa) return remember(scan, await matchJapaneseScan(scan))
  if (!scan.name && !scan.number) return { selected: null, confidence: 'review', candidates: [] }

  const known = await knownName(scan)
  const { name } = known
  // `Wattrel` también encuentra a Kilowattrel: el nombre exacto va primero.
  const byName = [...known.byName.filter((hit) => hasExactName(name, hit)), ...known.byName.filter((hit) => !hasExactName(name, hit))]
  const stamped = anniversaryOf(scan.stamp) != null
  scan = { ...scan, name }
  if (!stamped && (await isMisprint(scan, byName))) {
    scan = { ...scan, guessedNumber: scan.number, number: null, totalInSet: null, setCode: null, unsure: true }
  }
  const [numbered, thirtieth, twentyFifth, thirtiethMain] = await Promise.all([
    scan.number ? searchCards(scan.name ? `${scan.name} ${scan.number}` : scan.number).catch(() => []) : Promise.resolve([]),
    scan.name ? loadSetNameHits(scan.name, CLASSIC_30TH_SETS) : Promise.resolve([]),
    scan.name ? loadSetNameHits(scan.name, CLASSIC_25TH_SETS) : Promise.resolve([]),
    scan.name && stamped ? loadStampedHits(scan.name) : Promise.resolve([]),
  ])
  const match = await decideMatch(scan, { numbered, byName, thirtieth, twentyFifth, thirtiethMain }, true)
  const setIds = [...new Set([...byName, ...thirtiethMain].filter((hit) => hasExactName(scan.name, hit)).map((hit) => hit.setId))]
  return { ...(await remember(scan, match)), read: scan, setIds }
}

/** El nombre con su terminación (`Mew` y VMAX) o, si el lector falló una letra (`Vespiqueen`), el del catálogo. */
async function knownName(scan: ScanRead): Promise<{ name: string; byName: CardHit[] }> {
  if (!scan.name) return { name: '', byName: [] }
  const full = nameWithMechanic(scan.name, scan.cardMechanic)
  // `M Manectric-EX` se busca sin la M, que sola no encuentra nada.
  for (const name of new Set([full, scan.name, scan.name.replace(/^m\s+/i, '')])) {
    const byName = await searchCards(name).catch(() => [])
    if (byName.length > 0) return { name: /^m\s/i.test(scan.name) ? scan.name : name, byName }
  }
  const wanted = normalizeCardName(scan.name)
  if (wanted.length < 5) return { name: scan.name, byName: [] }
  const near = await searchCards(wanted.slice(0, 4)).catch(() => [])
  const distances = near.map((hit) => ({ hit, distance: Math.min(...hitNames(hit).map((name) => editDistance(normalizeCardName(name), wanted))) }))
  const best = Math.min(...distances.map((item) => item.distance))
  if (best > (wanted.length >= 8 ? 2 : 1)) return { name: scan.name, byName: [] }
  const byName = distances.filter((item) => item.distance === best).map((item) => item.hit)
  const names = new Set(byName.map((hit) => normalizeCardName(hit.nameEn || hit.name)))
  return names.size === 1 ? { name: byName[0]!.nameEn || byName[0]!.name, byName } : { name: scan.name, byName: [] }
}

export function hasExactName(name: string, hit: CardHit): boolean {
  const wanted = normalizeCardName(name)
  return wanted !== '' && hitNames(hit).some((candidate) => normalizeCardName(candidate) === wanted)
}

/**
 * El lector a veces completa de memoria un número y un denominador que no se ven: en una hoja de Dominio Delta
 * leyó `Zarude 22/193`, y en Paldea Evolved la 22 es otra carta. Si alguna expansión tiene ese total y en ninguna
 * de ellas existe esa carta con ese número, lo impreso no se leyó.
 */
async function isMisprint(scan: ScanRead, byName: CardHit[]): Promise<boolean> {
  const { number, totalInSet } = scan
  if (!number || !totalInSet || !/^\d+$/.test(number) || byName.length === 0) return false
  if (REPRINTED_NUMBERS.has(`${number}/${totalInSet}`)) return false
  const sets = await getBilingualSets().catch(() => [])
  if (!sets.some((set) => set.officialCount === totalInSet || set.cardCount === totalInSet)) return false
  const byId = new Map(sets.map((set) => [set.id, set]))
  const sameNumber = byName.filter((hit) => sameCollectorNumber(hit.localId, number))
  if (sameNumber.some((hit) => totalScore(scan, hit.setId, byId.get(hit.setId)?.officialCount ?? null, byId.get(hit.setId)?.cardCount ?? null) >= 0)) return false
  if (!scan.setCode) return true
  const codes = await Promise.all(sameNumber.map((hit) => loadSetAbbreviation(hit.setId)))
  return !sameNumber.some((hit, index) => codeScore(scan.setCode, hit.setId, codes[index] ?? null, [byId.get(hit.setId)?.nameEn, byId.get(hit.setId)?.nameEs]) > 0)
}

export type JudgedHit = { hit: CardHit; verdict: Verdict; loaded: boolean }

export function hasTraits(scan: ScanRead): boolean {
  return scan.hp != null || Boolean(scan.firstAttack || scan.borderColor || scan.cardMechanic || scan.artStyle || scan.energyType)
}

const NAMESAKES = 20

/** Compara cada carta con lo que se ve, de la más parecida a la menos. Conserva el orden en los empates. */
export async function judgeHits(scan: ScanRead, hits: CardHit[]): Promise<JudgedHit[]> {
  const sets = await getBilingualSets().catch(() => [])
  const officialOf = new Map(sets.map((set) => [set.id, set.officialCount ?? null]))
  const sameHp = hits.length > NAMESAKES && scan.hp != null ? await idsWithHp(hits, scan.hp) : null
  const spanish = scan.language !== 'EN'
  const judged = await Promise.all(
    hits.map(async (hit, index) => {
      const facts: CardFacts =
        sameHp && !sameHp.has(hit.id)
          ? { loaded: true, hp: -1, rarity: '', category: '', types: [], attacks: [] }
          : await loadFacts(hit.id, spanish && scan.firstAttack != null)
      const verdict = judgeCard(scan, hit, facts, officialOf.get(hit.setId) ?? null)
      const guessed = scan.guessedNumber && sameCollectorNumber(hit.localId, scan.guessedNumber) ? GUESSED_NUMBER : 0
      return { hit, verdict: { ...verdict, score: verdict.score + guessed }, loaded: facts.loaded, index }
    }),
  )
  return judged.sort((left, right) => right.verdict.score - left.verdict.score || left.index - right.index)
}

const GUESSED_NUMBER = 3

/** De un Pokémon con muchas cartas, cuáles tienen esos PS: una consulta en vez de cien. Null si no se pudo saber. */
async function idsWithHp(hits: CardHit[], hp: number): Promise<Set<string> | null> {
  const names = [...new Set(hits.map((hit) => hit.nameEn || hit.name))]
  if (names.length > 6) return null
  try {
    const lists = await Promise.all(
      names.map(async (name) => {
        const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/en/cards?name=eq:${encodeURIComponent(name)}&hp=eq:${hp}`)
        if (!response.ok) throw new Error('hp')
        return (await response.json()) as { id: string }[]
      }),
    )
    return new Set(lists.flat().map((card) => card.id))
  } catch {
    return null
  }
}

/** El ataque leído es de otra carta con ese nombre, no de esta. */
function attackElsewhere(own: Verdict, others: JudgedHit[]): boolean {
  return own.attack === false && others.some(({ verdict }) => verdict.attack === true && !isRuledOut(verdict))
}

/**
 * Los rasgos bastan sin número: PS y ataque son de esta carta y ninguna otra con ese nombre los cumple. Si queda
 * otra versión posible (la Full Art del mismo `ex`, una promo con el mismo ataque), no se confirma.
 */
export function traitsProve(scan: ScanRead, best: JudgedHit, namesakes: JudgedHit[]): boolean {
  if (scan.repeated || scan.stampUnsure || !best.loaded || !hasExactName(scan.name, best.hit)) return false
  const { verdict } = best
  if (verdict.conflicts.length > 0) return false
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

/** El desempate, sin red salvo los datos de las expansiones. Lo comparten el escáner y el importador. */
export async function decideMatch(
  scan: ScanRead,
  { numbered, byName, thirtieth = [], twentyFifth = [], thirtiethMain = [] }: MatchPools,
  /** Hay una foto detrás: borde, PS y ataque deciden junto con el número. Un CSV no los trae. */
  visual = false,
): Promise<ScanMatch & { printed: CardHit[] }> {
  const sameNumber = scan.number ? dedupeHits(numbered.filter((hit) => sameCollectorNumber(hit.localId, scan.number ?? ''))) : []
  const { printed, contradicted, clear } = await matchPrintedSet(sameNumber, scan)
  const exact = dedupeHits([...printed, ...sameNumber.filter((hit) => !contradicted.includes(hit)), ...contradicted])
  const reprints30 = orderHalves(thirtieth, scan)
  const reprints25 = orderHalves(twentyFifth.filter((hit) => usableTwentyFifth(hit, scan)), scan)
  const anniversary = dedupeHits([...reprints30, ...reprints25])
  const pool = dedupeHits([...anniversary, ...exact, ...byName, ...numbered])

  const stampYear = anniversaryOf(scan.stamp)
  if (stampYear) {
    const { ranked, certain, backed } = await rankStamped(scan, dedupeHits([...thirtiethMain, ...reprints30, ...orderHalves(twentyFifth, scan)]))
    const stamped = ranked[0]
    // Si ese aniversario tiene la carta, ninguna regular le gana al sello, aunque el número leído sea de otra.
    // Una regular con nombre, número y total exactos solo gana si ahí no existe (Charizard ex con sello 25).
    const wanted = normalizeCardName(scan.name)
    const exists = ranked.some((hit) => yearOfSet(hit.setId) === stampYear && hitNames(hit).some((name) => normalizeCardName(name) === wanted))
    const regular = clear && !exists && !isAnniversarySet(clear.setId) && !mayBeReprint(scan) && !(await attackIsStamped(scan, clear, ranked))
    if (stamped && backed && !regular) {
      // La mejor de cada set va primero: un nombre repetido (30 Pikachus) no debe tapar las otras opciones.
      // Si el número no la confirma, sus hermanas del mismo set quedan justo al lado para comparar.
      // También las del otro aniversario: 25 y 30 se confunden con el brillo y van antes que una promo cualquiera.
      const siblings = certain ? [] : ranked.filter((hit) => ranked.filter((item) => item.setId === hit.setId).indexOf(hit) <= MAX_SIBLINGS)
      const leaders = ranked.filter(
        (hit, index) =>
          isClassicSet(hit.setId) || siblings.includes(hit) || ranked.findIndex((item) => item.setId === hit.setId) === index,
      )
      return { ...finish(stamped, certain ? 'high' : 'review', dedupeHits([...ranked, ...pool]), leaders, exact), printed }
    }
    if (!stamped) {
      const fallback = exact.find((hit) => isAnniversarySet(hit.setId)) ?? exact[0] ?? pool.find((hit) => isAnniversarySet(hit.setId)) ?? pool[0] ?? null
      return { ...finish(fallback, 'review', pool, anniversary, exact), printed }
    }
  }

  // Un sello que llegó hasta aquí no coincide con lo impreso: la carta queda por revisar.
  const doubtful = stampYear != null || scan.repeated === true || (anniversary.length > 0 && mayBeReprint(scan))
  const confidenceOf = (hit: CardHit | null): ScanMatch['confidence'] => {
    if (!hit || doubtful || contradicted.includes(hit) || !sameName(scan.name, hit)) return 'review'
    if (scan.stampUnsure && !isAnniversarySet(hit.setId)) return 'review'
    // Nombre, número y denominador se confirman entre sí en el catálogo: pesan más que la duda de Gemini.
    if (hit === clear && (!scan.unsure || scan.totalInSet)) return 'high'
    if (scan.unsure) return 'review'
    // Sin denominador, un número que solo existe en una carta con ese nombre basta (`SWSH020`).
    return exact.length === 1 && exact[0]!.id === hit.id && (anniversary.length === 0 || isAnniversarySet(hit.setId) || /\D/.test(scan.number ?? '')) ? 'high' : 'review'
  }

  if (visual && scan.name && hasTraits(scan)) {
    const named = dedupeHits([...exact, ...byName, ...anniversary]).filter((hit) => sameName(scan.name, hit))
    const namesakes = named.filter((hit) => hasExactName(scan.name, hit))
    if (clear) {
      let rivals = await judgeHits(scan, dedupeHits([clear, ...namesakes.filter((hit) => hit.setId === clear.setId)]))
      const own = rivals.find(({ hit }) => hit.id === clear.id)!
      // Un número inventado puede existir: `Cacturne 6/198` es real, pero el ataque leído era de la de otro set.
      if (own.verdict.attack === false) rivals = await judgeHits(scan, dedupeHits([clear, ...namesakes]))
      // El número manda, pero lo que se ve en la carta dice otra cosa: se propone y se pide revisar.
      if (own.verdict.conflicts.some((conflict) => conflict !== 'type') || attackElsewhere(own.verdict, rivals)) {
        const ranked = await judgeHits(scan, namesakes)
        return { ...finish(clear, 'review', [...ranked.map(({ hit }) => hit), ...pool], [], []), printed }
      }
    } else {
      let ranked = await judgeHits(scan, namesakes)
      const twins = ranked
      if (!ranked.some(({ verdict }) => !isRuledOut(verdict))) {
        const loose = named.filter((hit) => !namesakes.includes(hit))
        ranked = [...ranked, ...(await judgeHits(scan, loose.slice(0, MAX_HINTED)))].sort((left, right) => right.verdict.score - left.verdict.score)
      }
      // Un número leído pesa más que un rasgo suelto, pero no salva a una carta que se ve distinta.
      const weight = ({ hit, verdict }: JudgedHit) =>
        verdict.score + (printed.includes(hit) ? 70 : exact.includes(hit) && !contradicted.includes(hit) ? 45 : 0) - (isClassicSet(hit.setId) ? 5 : 0)
      ranked = [...ranked].sort((left, right) => weight(right) - weight(left))
      const best = ranked[0]
      if (best) {
        const agreed = best.verdict.conflicts.length === 0 && !attackElsewhere(best.verdict, twins)
        const sure = (agreed && confidenceOf(best.hit) === 'high') || traitsProve(scan, best, twins)
        const hits = ranked.map(({ hit }) => hit)
        return { ...finish(best.hit, sure ? 'high' : 'review', [...hits.slice(0, 7), ...anniversary.slice(0, 3), ...hits, ...pool], [], []), printed }
      }
    }
  }

  const classicExact = exact.find((hit) => !isAnniversarySet(hit.setId)) ?? null
  if (classicExact && anniversary.length > 0) {
    const selected = printed[0] ?? classicExact
    return { ...finish(selected, confidenceOf(selected), pool, anniversary, exact), printed }
  }

  if (anniversary.length > 0 && exact.length === 0) {
    // Sin número ni sello clásico, la reimpresión retro va después de las cartas modernas con ese nombre.
    const others = pool.filter((hit) => !isClassicSet(hit.setId))
    const ranked = [...(await rankByHints(others.slice(0, MAX_HINTED), scan)), ...others.slice(MAX_HINTED)]
    return { ...finish(ranked[0] ?? anniversary[0] ?? null, 'review', [...ranked, ...pool], anniversary, exact), printed }
  }

  if (exact.length === 1 || (clear && confidenceOf(clear) === 'high')) {
    const hit = printed[0] ?? exact[0] ?? null
    return { ...finish(hit, confidenceOf(hit), pool, anniversary, exact), printed }
  }

  const hinted = await rankByHints(pool, scan)
  const ranked = dedupeHits([...printed, ...hinted])
  return { ...finish(ranked[0] ?? null, 'review', ranked, anniversary, exact), printed }
}

/** Lo impreso es de una carta regular, pero el ataque leído es de una del aniversario del sello y no de ella. */
async function attackIsStamped(scan: ScanRead, clear: CardHit, stamped: CardHit[]): Promise<boolean> {
  if (!scan.firstAttack || !hasTraits(scan)) return false
  const judged = await judgeHits(scan, [clear, ...stamped])
  return judged.some(({ hit, verdict }) => hit.id === clear.id && verdict.attack === false) && judged.some(({ hit, verdict }) => hit.id !== clear.id && verdict.attack === true)
}

/** Cartas que se consultan una por una para comparar PS y rareza cuando no hay número. */
const MAX_HINTED = 60
const MAX_SIBLINGS = 4

/** Lo impreso también está en una reimpresión clásica: sin leer el sello no se sabe cuál es. */
function mayBeReprint(scan: ScanRead): boolean {
  if (!scan.number) return false
  if (scan.totalInSet) return REPRINTED_NUMBERS.has(`${scan.number}/${scan.totalInSet}`)
  return [...REPRINTED_NUMBERS].some((printed) => printed.startsWith(`${scan.number}/`))
}

const OFFICIAL_TOTAL = 100
const FULL_TOTAL = 60
const SET_CODE = 30
const WRONG_TOTAL = -100

/**
 * Entre cartas con el mismo número, cuáles son de la expansión impresa (`printed`, la mejor primero) y
 * cuáles tienen otro denominador (`contradicted`). Sin total ni código leídos, ambas van vacías.
 * `clear` es la única que coincide, sin que el total y el código apunten a expansiones distintas.
 */
async function matchPrintedSet(
  hits: CardHit[],
  scan: ScanRead,
): Promise<{ printed: CardHit[]; contradicted: CardHit[]; clear: CardHit | null }> {
  if (hits.length === 0 || (!scan.totalInSet && !scan.setCode && !scan.setIds?.length)) return { printed: [], contradicted: [], clear: null }
  const [sets, codes] = await Promise.all([
    getBilingualSets().catch(() => []),
    scan.setCode && hits.length > 1 ? Promise.all(hits.map((hit) => loadSetAbbreviation(hit.setId))) : Promise.resolve([]),
  ])
  const byId = new Map(sets.map((set) => [set.id, set]))
  const scored = hits.map((hit, index) => {
    const set = byId.get(hit.setId)
    return {
      hit,
      total: totalScore(scan, hit.setId, set?.officialCount ?? null, set?.cardCount ?? null),
      code: scan.setIds?.includes(hit.setId)
        ? SET_CODE
        : codeScore(scan.setCode, hit.setId, codes[index] ?? null, [set?.nameEn, set?.nameEs]),
    }
  })
  const contradicted = scored.filter((item) => item.total < 0).map((item) => item.hit)
  const supported = scored.filter((item) => item.total > 0 || item.code > 0)
  if (supported.length === 0) return { printed: [], contradicted, clear: null }
  const best = Math.max(...supported.map((item) => item.total + item.code))
  const top = supported.filter((item) => item.total + item.code === best)
  const conflict = top[0]!.total < 0 || (top[0]!.code === 0 && scored.some((item) => item.code > 0))
  const clear = top.length === 1 && !conflict && sameName(scan.name, top[0]!.hit) ? top[0]!.hit : null
  const matched = top.map((item) => item.hit)
  const originalsFirst = [
    ...matched.filter((hit) => !isAnniversarySet(hit.setId)),
    ...matched.filter((hit) => isAnniversarySet(hit.setId)),
  ]
  return { printed: await rankByHints(originalsFirst, scan), contradicted, clear }
}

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

const setAbbreviations = new Map<string, string | null>()

export async function loadSetAbbreviation(setId: string): Promise<string | null> {
  const cached = setAbbreviations.get(setId)
  if (cached !== undefined) return cached
  try {
    const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/en/sets/${encodeURIComponent(setId)}`)
    if (!response.ok) return null
    const body = (await response.json()) as { abbreviation?: { official?: unknown } }
    const official = body.abbreviation?.official
    const value = typeof official === 'string' && official.trim() ? official.trim() : null
    setAbbreviations.set(setId, value)
    return value
  } catch {
    return null
  }
}

async function remember(scan: ScanRead, match: ScanMatch): Promise<ScanMatch> {
  const hydrated = await hydrateMatch(match)
  logMatch(scan, hydrated)
  return hydrated
}

export async function hydrateMatch(match: ScanMatch): Promise<ScanMatch> {
  const hits = dedupeHits([...(match.selected ? [match.selected] : []), ...match.candidates])
  const hydrated = await hydrateHits(hits)
  const byId = new Map(hydrated.map((hit) => [hit.id, hit]))
  return {
    ...match,
    selected: match.selected ? byId.get(match.selected.id) ?? match.selected : null,
    candidates: match.candidates.map((hit) => byId.get(hit.id) ?? hit),
  }
}

async function hydrateHits(hits: CardHit[]): Promise<CardHit[]> {
  const needed = hits.filter((hit) => needsMarketImage(hit))
  if (needed.length === 0) return hits
  const bySet = new Map<string, CardHit[]>()
  for (const hit of needed) {
    const key = `${isJapaneseCardId(hit.id) ? 'jp' : 'western'}:${hit.setId}`
    const list = bySet.get(key) ?? []
    list.push(hit)
    bySet.set(key, list)
  }
  const mapsBySet = new Map<string, TcgcsvCardImages>()
  await Promise.all(
    [...bySet.entries()].map(async ([key, setHits]) => {
      const japanese = key.startsWith('jp:')
      const setId = setHits[0]?.setId ?? ''
      const maps = await loadSetCardImages(
        setId,
        setHits[0]?.setNameEn || setHits[0]?.setName || '',
        japanese ? 'jp' : 'western',
      ).catch(() => ({
        byNumber: {},
        byName: {},
      }))
      mapsBySet.set(key, maps)
    }),
  )
  return hits.map((hit) => {
    const maps = mapsBySet.get(`${isJapaneseCardId(hit.id) ? 'jp' : 'western'}:${hit.setId}`)
    if (!maps) return hit
    const market = marketImageFor(hit, maps, hits)
    if (!market) return hit
    const preferMarket = hit.setId === '30th-c' || !hit.imageUrl
    return {
      ...hit,
      imageMarket: market,
      imageUrl: preferMarket ? market : hit.imageUrl,
      imageFallbackUrl: preferMarket ? hit.imageUrl ?? hit.imageFallbackUrl : hit.imageFallbackUrl ?? market,
    }
  })
}

function needsMarketImage(hit: CardHit): boolean {
  if (hit.imageMarket) return false
  if (hit.setId === '30th-c' || !hit.imageUrl) return true
  return /assets\.tcgdex\.net/i.test(hit.imageUrl)
}

function marketImageFor(hit: CardHit, maps: TcgcsvCardImages, siblings: CardHit[]): string | null {
  const card: SetCard = {
    id: hit.id,
    localId: hit.localId,
    name: hit.name,
    nameEn: hit.nameEn || hit.name,
    numberLabel: hit.numberLabel,
    imageEs: hit.imageEs,
    imageEn: hit.imageEn,
    imageMarket: hit.imageMarket ?? null,
    imageFromApi: Boolean(hit.imageUrl && !hit.imageMarket),
  }
  const direct = cardImageFromTcgcsv(card, maps)
  const sameName = siblings.filter(
    (item) => item.setId === hit.setId && normalizeCardName(item.nameEn || item.name) === normalizeCardName(hit.nameEn || hit.name),
  )
  if (sameName.length < 2) return direct
  const key = hit.nameEn || hit.name
  const folded = key
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  const halves = [`${folded} top`, `${folded} bottom`]
    .map((half) => maps.byName[half])
    .filter((url): url is string => typeof url === 'string' && url.startsWith('https://'))
  if (halves.length < sameName.length) return direct
  const ordered = [...sameName].sort((left, right) => localOrder(left.localId) - localOrder(right.localId))
  const index = ordered.findIndex((item) => item.id === hit.id)
  return halves[index] ?? direct
}

const STAMP_YEAR = 100
const STAMP_COLLECTION = 10
const SAME_NUMBER = 60
const HP_MATCH = 16

/**
 * Con sello solo compiten los sets de aniversario; las expansiones regulares quedan como alternativas.
 * Manda lo impreso (`23/128`, `58/102`), luego el año del sello, que a veces se lee 25 en vez de 30, y al
 * final si es set principal o Colección Clásica. Si el número no decide, desempatan PS y ataque.
 * `backed` es falso si la primera es clásica y no la respaldan ni su sello, ni su número, ni sus PS.
 */
async function rankStamped(scan: ScanRead, hits: CardHit[]): Promise<{ ranked: CardHit[]; certain: boolean; backed: boolean }> {
  if (hits.length === 0) return { ranked: [], certain: false, backed: false }
  const year = anniversaryOf(scan.stamp)
  const sets = scan.totalInSet ? await getBilingualSets().catch(() => []) : []
  const byId = new Map(sets.map((set) => [set.id, set]))
  const scored = hits.map((hit) => {
    const set = byId.get(hit.setId)
    const print = printScore(scan, hit, set?.officialCount ?? null, set?.cardCount ?? null)
    const sameYear = yearOfSet(hit.setId) === year
    const sameCollection = isClassicSet(hit.setId) === Boolean(scan.stamp?.endsWith('-c'))
    return { hit, print, sameYear, sameCollection, hint: 0, score: print + (sameYear ? STAMP_YEAR : 0) + (sameCollection ? STAMP_COLLECTION : 0) }
  })
  let ranked = [...scored].sort((left, right) => right.score - left.score)
  const judged = hasTraits(scan) || scan.visualRarity ? await judgeHits(scan, hits) : []
  const verdictOf = (hit: CardHit) => judged.find((item) => item.hit.id === hit.id)
  const first = verdictOf(ranked[0]!.hit)
  // El número de un aniversario puede ser de otra carta del mismo Pokémon: los treinta Pikachus tienen ataques distintos.
  const misread = first != null && (isRuledOut(first.verdict) || attackElsewhere(first.verdict, judged))
  const numbered = Boolean(scan.number) && ranked[0]!.print >= SAME_NUMBER
  if (ranked.length > 1 && (!numbered || misread) && judged.length > 0) {
    ranked = ranked
      .map((item) => {
        const { verdict } = verdictOf(item.hit)!
        return { ...item, hint: verdict.score, score: item.score - (misread ? Math.max(0, item.print) : 0) + verdict.score }
      })
      .sort((left, right) => right.score - left.score)
  }
  const best = ranked[0]!
  const own = verdictOf(best.hit)
  const agreed = !own || (!own.verdict.conflicts.some((conflict) => conflict !== 'type') && !misread)
  const classic = isClassicSet(best.hit.setId)
  // Una clásica con su número impreso está clara aunque el sello venga sin `-c`. Una moderna con `30th-c`, solo
  // si ese Pokémon no está en la Colección Clásica.
  const hasClassic = scored.some((item) => item.sameYear && isClassicSet(item.hit.setId))
  const stampAgrees = best.sameYear && (best.sameCollection || classic || !hasClassic)
  // Más que el número solo: el denominador también coincide.
  const fullPrint = best.print > SAME_NUMBER
  // `Ditto 115/128` solo existe en el 30.º: si el sello se leyó 25, falló el sello.
  const printDecides = fullPrint && !best.sameYear && !classic && !scored.some((item) => item.sameYear && item.print > 0)
  return {
    ranked: ranked.map((item) => item.hit),
    certain:
      ((stampAgrees || printDecides) && Boolean(scan.number) && best.print >= SAME_NUMBER && (fullPrint || !scan.unsure) && !scan.repeated && agreed) ||
      (own != null && traitsProve(scan, own, judged)),
    backed: !classic || best.sameCollection || best.print > 0 || own?.verdict.hp === true,
  }
}

/** Qué tanto coincide lo impreso con esa carta de aniversario. */
function printScore(scan: ScanRead, hit: CardHit, official: number | null, full: number | null): number {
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

function usableTwentyFifth(hit: CardHit, scan: ScanRead): boolean {
  if (hit.setId === 'cel25cc' || hit.setId === 'cel25c') return true
  if (hit.setId !== 'cel25') return false
  return Boolean(scan.number) && sameCollectorNumber(hit.localId, scan.number ?? '')
}

function orderHalves(hits: CardHit[], scan: ScanRead): CardHit[] {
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

function localOrder(localId: string): number {
  const digits = localId.replace(/\D/g, '')
  return digits ? Number(digits) : Number.MAX_SAFE_INTEGER
}

/**
 * Las del 30.º con ese nombre. Gemini leyó `Gholdengo ex` en la Illustration Rare de Gholdengo, y con ese nombre
 * no hay ninguna: valen las del mismo Pokémon. Su mecánica no coincide, así que nunca salen confirmadas.
 */
export async function loadStampedHits(name: string): Promise<CardHit[]> {
  const hits = await loadSetNameHits(name, MAIN_30TH_SETS)
  const base = baseCardName(name)
  if (hits.length > 0 || !base) return hits
  const { cards } = await getSetCards(MAIN_30TH_SETS[0]!).catch(() => ({ cards: [] as SetCard[] }))
  return cards.map((card) => hitFromSetCard(card, MAIN_30TH_SETS[0]!)).filter((hit) => hitNames(hit).some((item) => baseCardName(item) === base))
}

export async function loadSetNameHits(name: string, setIds: string[]): Promise<CardHit[]> {
  const groups = await Promise.all(setIds.map((setId) => loadOneSet(name, setId)))
  return dedupeHits(groups.flat())
}

async function loadOneSet(name: string, setId: string): Promise<CardHit[]> {
  try {
    const { cards } = await getSetCards(setId)
    const hits = cards.map((card) => hitFromSetCard(card, setId))
    const matched = matchNamesInSet(hits, name)
    if (matched.length > 0) return matched
  } catch {
    // El catálogo del set puede fallar; la búsqueda por nombre dentro del set queda de respaldo.
  }
  const searched = await searchCards(name, setId).catch(() => [])
  const fallback = searched.filter((hit) => hit.setId === setId)
  return matchNamesInSet(fallback, name)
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

export function hitFromSetCard(card: SetCard, setId: string, labels = SET_LABELS[setId]): CardHit {
  const images = resolveCardImageCandidates(
    { imageEs: card.imageEs, imageEn: card.imageEn, imageMarket: card.imageMarket },
    'ES-LATAM',
  )
  const preferMarket = Boolean(card.imageMarket) && (!card.imageFromApi || setId === '30th-c')
  return {
    id: card.id,
    name: card.name || card.nameEn,
    nameEn: card.nameEn || card.name,
    nameEs: card.name && card.name !== card.nameEn ? card.name : null,
    localId: card.localId,
    numberLabel: card.numberLabel,
    setId,
    setName: labels?.es ?? setId.toUpperCase(),
    setNameEs: labels?.es ?? null,
    setNameEn: labels?.en ?? null,
    imageUrl: preferMarket ? card.imageMarket : images[0] ?? null,
    imageFallbackUrl: preferMarket ? images[0] ?? null : images[1] ?? null,
    imageEs: card.imageEs,
    imageEn: card.imageEn,
    imageMarket: card.imageMarket,
  }
}

export async function matchJapaneseScan(scan: ScanRead): Promise<ScanMatch> {
  const number = scan.number
  if (scan.setCode && number) {
    const setId = await resolveJapaneseSetId(scan.setCode)
    if (setId) {
      try {
        const { cards } = await getJapaneseSetCards(setId)
        const hits = cards.map((card) => hitFromJapaneseSetCard(card, setId))
        const exact = hits.filter((hit) => sameCollectorNumber(hit.localId, number))
        if (exact.length > 0) {
          const named = preferJapaneseName(exact, scan)
          return finish(named[0] ?? exact[0] ?? null, exact.length === 1 ? 'high' : 'review', named.length ? named : exact, [], exact)
        }
      } catch {
        // Si el set no abre, se busca por nombre japonés.
      }
    }
  }

  const query = japaneseScanQuery(scan)
  if (!query && !number) return { selected: null, confidence: 'review', candidates: [] }
  const searched = query
    ? await searchJapaneseCards(number ? `${query} ${number}` : query).catch(() => [])
    : number
      ? await searchJapaneseCards(number).catch(() => [])
      : []
  const byName = query && number ? await searchJapaneseCards(query).catch(() => []) : searched
  const pool = dedupeHits([...searched, ...byName])
  const exact = number ? pool.filter((hit) => sameCollectorNumber(hit.localId, number)) : []
  if (exact.length === 1) return finish(exact[0] ?? null, 'high', pool, [], exact)
  if (exact.length > 1) {
    const named = preferJapaneseName(exact, scan)
    return finish(named[0] ?? exact[0] ?? null, 'review', pool, [], exact)
  }
  return finish(pool[0] ?? null, 'review', pool, [], exact)
}

async function resolveJapaneseSetId(code: string): Promise<string | null> {
  const wanted = code.trim().toLowerCase()
  if (!wanted) return null
  try {
    const sets = (await listJapaneseSetSeries()).flatMap((serie) => serie.sets)
    return sets.find((set) => set.id.toLowerCase() === wanted)?.id ?? null
  } catch {
    return null
  }
}

function japaneseScanQuery(scan: ScanRead): string {
  const printed = scan.nameJa?.trim() || ''
  if (printed) return printed
  const name = scan.name.trim()
  if (!name) return ''
  if (hasJapaneseScript(name)) return name
  return translateLatinPokemonQuery(name)
}

function preferJapaneseName(hits: CardHit[], scan: ScanRead): CardHit[] {
  const wanted = (scan.nameJa || scan.name).trim()
  if (!wanted) return hits
  const exact = hits.filter((hit) =>
    [hit.name, hit.nameEn, hit.nameJa].some((value) => value && (value === wanted || value.includes(wanted) || wanted.includes(value))),
  )
  return exact.length > 0 ? exact : hits
}

function hitFromJapaneseSetCard(card: SetCard, setId: string): CardHit {
  const images = resolveCardImageCandidates(
    { imageEs: card.imageEs, imageEn: card.imageEn, imageMarket: card.imageMarket },
    'JP',
  )
  return {
    id: card.id,
    name: card.name || card.nameEn,
    nameEn: card.nameEn || card.name,
    nameEs: card.name || card.nameEn,
    nameJa: null,
    localId: card.localId,
    numberLabel: card.numberLabel,
    setId,
    setName: setId,
    setNameEs: setId,
    setNameEn: setId,
    imageUrl: images[0] ?? card.imageMarket,
    imageFallbackUrl: images[1] ?? null,
    imageEs: card.imageEs,
    imageEn: card.imageEn,
    imageMarket: card.imageMarket,
  }
}

function finish(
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
    ...anniversary,
    ...originals,
    ...pool,
  ]).slice(0, 12)
  return { selected, confidence, candidates: placeFirst(selected, ordered) }
}

function logMatch(scan: ScanRead, match: ScanMatch) {
  console.info('[scan-match]', {
    stamp: scan.stamp,
    name: scan.name,
    number: scan.number,
    selected: match.selected?.id ?? null,
    setId: match.selected?.setId ?? null,
    confidence: match.confidence,
    candidates: match.candidates.map((hit) => hit.id),
  })
}

export function isAnniversarySet(setId: string): boolean {
  return setId === '30th-c' || setId === 'cel25cc' || setId === 'cel25c' || setId === '30th' || setId === 'cel25'
}

function numberBoost(hit: CardHit, scan: ScanRead): number {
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
  return head.toLowerCase()
}

function dedupeHits(hits: CardHit[]): CardHit[] {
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

export async function rankByHints(hits: CardHit[], scan: ScanRead): Promise<CardHit[]> {
  if (hits.length < 2) return hits
  const wantsHints = scan.hp != null || Boolean(scan.firstAttack) || Boolean(scan.visualRarity)
  if (!wantsHints) return hits
  const hints = await Promise.all(hits.map((hit) => cardHints(hit.id)))
  return hits
    .map((hit, index) => ({
      hit,
      score: numberBoost(hit, scan) + hintScore(scan, hints[index] ?? { hp: null, rarity: '', attack: '' }),
      index,
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((item) => item.hit)
}

function hintScore(scan: ScanRead, hints: CardHints): number {
  const hpMatch = scan.hp != null && hints.hp === scan.hp
  const rarityMatch = Boolean(scan.visualRarity && sameRarityTier(scan.visualRarity, hints.rarity))
  let score = 0
  if (hpMatch && rarityMatch) score += 80
  else if (hpMatch) score += HP_MATCH
  else if (rarityMatch) score += 14
  if (scan.firstAttack && hints.attack && fold(hints.attack) === fold(scan.firstAttack)) score += 6
  return score
}

async function cardHints(cardId: string): Promise<CardHints> {
  try {
    const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`)
    if (!response.ok) return { hp: null, rarity: '', attack: '' }
    const body = (await response.json()) as {
      hp?: unknown
      rarity?: unknown
      attacks?: { name?: unknown }[]
    }
    const hp = typeof body.hp === 'number' ? body.hp : typeof body.hp === 'string' && /^\d+$/.test(body.hp) ? Number(body.hp) : null
    const attack = typeof body.attacks?.[0]?.name === 'string' ? body.attacks[0].name : ''
    return { hp, rarity: typeof body.rarity === 'string' ? body.rarity : '', attack }
  } catch {
    return { hp: null, rarity: '', attack: '' }
  }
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
