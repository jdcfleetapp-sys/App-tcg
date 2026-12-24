import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import type { CardHit } from '../../services/tcgdex'

/**
 * Lo que se ve en una carta aunque el número salga borroso: borde, mecánica, estilo de arte, PS, energía y
 * primer ataque. Cada carta se compara sola contra el catálogo, sin mirar a sus vecinas de página.
 */
export type BorderColor = 'silver' | 'yellow' | 'gold' | 'other'
export type CardMechanic = 'standard' | 'ex' | 'EX' | 'V' | 'VMAX' | 'VSTAR' | 'GX' | 'Mega' | 'Trainer' | 'Energy'
export type ArtStyle = 'standard' | 'full_art' | 'illustration' | 'gold'

export type VisualTraits = {
  borderColor?: BorderColor | null
  cardMechanic?: CardMechanic | null
  artStyle?: ArtStyle | null
  energyType?: string | null
}

type TraitRead = VisualTraits & { name: string; hp: number | null; firstAttack: string | null; language: string | null }

/** Datos de una carta en el catálogo. `loaded` es falso si no se pudo consultar: entonces nada cuenta en contra. */
export type CardFacts = { loaded: boolean; hp: number | null; rarity: string; category: string; types: string[]; attacks: string[] }

const NO_FACTS: CardFacts = { loaded: false, hp: null, rarity: '', category: '', types: [], attacks: [] }
const MECHANICS: CardMechanic[] = ['standard', 'ex', 'EX', 'V', 'VMAX', 'VSTAR', 'GX', 'Mega', 'Trainer', 'Energy']
const BORDERS: BorderColor[] = ['silver', 'yellow', 'gold', 'other']
const ART_STYLES: ArtStyle[] = ['standard', 'full_art', 'illustration', 'gold']

export function cleanBorder(value: unknown): BorderColor | null {
  return BORDERS.find((item) => item === String(value ?? '').trim().toLowerCase()) ?? null
}

export function cleanMechanic(value: unknown): CardMechanic | null {
  const text = String(value ?? '').trim()
  return MECHANICS.find((item) => item === text) ?? MECHANICS.find((item) => item.toLowerCase() === text.toLowerCase()) ?? null
}

export function cleanArtStyle(value: unknown): ArtStyle | null {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  return ART_STYLES.find((item) => item === text) ?? null
}

type MechanicClass = 'standard' | 'ex' | 'v' | 'vmax' | 'vstar' | 'gx'

/** `ex` y `EX` cuentan igual: el lector las confunde y la época ya las separa. Null si el nombre lleva otra cosa (BREAK, LV.X). */
function suffixOf(name: string): MechanicClass | 'other' {
  const found = /(?:^|[\s-])(vmax|vstar|v-union|v|gx|ex|break|lv\.?\s?x|prime|legend)$/i.exec(name.trim())?.[1]?.toLowerCase()
  if (!found) return 'standard'
  return found === 'vmax' || found === 'vstar' || found === 'v' || found === 'gx' || found === 'ex' ? found : 'other'
}

/** El nombre `Mew` con mecánica `VMAX` es `Mew VMAX`. Si el nombre ya trae su terminación, manda el nombre. */
export function nameWithMechanic(name: string, mechanic: CardMechanic | null | undefined): string {
  if (!name || !mechanic || suffixOf(name) !== 'standard') return name
  if (mechanic === 'Mega') return /^(mega|m)[\s-]/i.test(name) ? `${name} ex` : `Mega ${name} ex`
  return ['ex', 'EX', 'V', 'VMAX', 'VSTAR', 'GX'].includes(mechanic) ? `${name} ${mechanic}` : name
}

function readMechanic(read: Pick<TraitRead, 'name' | 'cardMechanic'>): MechanicClass | null {
  const named = suffixOf(read.name)
  if (named === 'other') return null
  if (named !== 'standard') return named
  const seen = read.cardMechanic
  if (!seen || seen === 'Trainer' || seen === 'Energy') return null
  return seen === 'Mega' ? 'ex' : (seen.toLowerCase() as MechanicClass)
}

const SILVER_SETS = /^(sv|me|20(?:2[3-9]|[3-9]\d)sv)/i
const YELLOW_SETS = /^(base|basep|gym|neo|lc|ex\d|pop|dp|pl|hgss|hsp|col|ru|bw|dv|xy|g1|dc|tk|si1|np|wp|sm|det|swsh|cel25|fut|20(?:1\d|2[0-2]))/i

/** Las occidentales pasaron de borde amarillo a plateado con Escarlata y Púrpura (2023). El 30.º mezcla ambos. */
export function borderOfSet(setId: string): 'silver' | 'yellow' | null {
  if (SILVER_SETS.test(setId)) return 'silver'
  return YELLOW_SETS.test(setId) ? 'yellow' : null
}

export function artOfCard(facts: Pick<CardFacts, 'rarity'>, localId: string, official: number | null): ArtStyle | null {
  const text = plain(facts.rarity)
  if (text.includes('illustration')) return 'illustration'
  if (/hyper|secret|gold|rainbow|crown/.test(text)) return 'gold'
  if (/ultra|full art|futuristic/.test(text)) return 'full_art'
  if (official != null && /^\d+$/.test(localId) && Number(localId) > official) return 'full_art'
  // Los VMAX, VSTAR y algunas promos llenan el cuadro sin ser Full Art: su rareza no dice cómo se ven.
  if (!text || /vmax|vstar|promo|none|pikachu|shiny|radiant|amazing|rgb/.test(text)) return null
  return /common|rare|double/.test(text) ? 'standard' : null
}

export type Conflict = 'hp' | 'mechanic' | 'border' | 'art' | 'type'
export type Verdict = {
  score: number
  conflicts: Conflict[]
  hp: boolean | null
  /** El ataque leído es de esta carta. Falso no la descarta: el lector puede fallar una letra o leer una habilidad. */
  attack: boolean | null
  /** `near`: es una versión especial, pero no la que se leyó (Full Art por Illustration Rare). */
  art: boolean | 'near' | null
  border: boolean | null
}

const POINTS = { hp: 16, attack: 40, art: 12, artNear: 6, border: 6, type: 4 }
const PENALTY: Record<Conflict, number> = { hp: 60, mechanic: 80, border: 50, art: 20, type: 12 }
const MISSEEN_BORDER = 10
/** Estas contradicciones dicen que es otra carta. Un estilo de arte o una energía mal vistos solo piden revisar. */
const HARD: Conflict[] = ['hp', 'mechanic', 'border']

export function isRuledOut(verdict: Verdict): boolean {
  return verdict.conflicts.some((conflict) => HARD.includes(conflict) && !(conflict === 'border' && textProves(verdict)))
}

/** PS y ataque impresos son de esta carta: pesan más que un color de borde, que cambia con el foco y el reflejo. */
function textProves(verdict: Pick<Verdict, 'hp' | 'attack'>): boolean {
  return verdict.hp === true && verdict.attack === true
}

export function judgeCard(read: TraitRead, hit: CardHit, facts: CardFacts, official: number | null): Verdict {
  const conflicts: Conflict[] = []
  let score = 0
  const pokemon = !facts.category || facts.category === 'Pokemon'

  const wanted = readMechanic(read)
  const found = suffixOf(hit.nameEn || hit.name)
  if (wanted && pokemon && found !== 'other' && wanted !== found) conflicts.push('mechanic')
  if (facts.loaded && (read.cardMechanic === 'Trainer' || read.cardMechanic === 'Energy') && facts.category !== read.cardMechanic) conflicts.push('mechanic')

  let hp: boolean | null = null
  if (read.hp != null && facts.hp != null) {
    hp = read.hp === facts.hp
    if (hp) score += POINTS.hp
    else conflicts.push('hp')
  }

  const style = artOfCard(facts, hit.localId, official)
  let art: Verdict['art'] = null
  if (read.artStyle && style) {
    art = read.artStyle === style || ((read.artStyle === 'standard') === (style === 'standard') && 'near')
    if (art) score += art === true ? POINTS.art : POINTS.artNear
    else conflicts.push('art')
  }

  // Un Full Art no tiene marco: ahí el color del borde no dice la época.
  const border = borderOfSet(hit.setId)
  const framed = (read.artStyle ?? 'standard') === 'standard' && style !== 'full_art' && style !== 'illustration' && style !== 'gold'
  let sameBorder: boolean | null = null
  if (border && framed && (read.borderColor === 'silver' || read.borderColor === 'yellow')) {
    sameBorder = read.borderColor === border
    if (sameBorder) score += POINTS.border
    // Los ex de 2003 a 2007 llevaban marco metálico.
    else if (!(read.borderColor === 'silver' && /^ex\d/i.test(hit.setId))) conflicts.push('border')
  }

  const type = energyKey(read.energyType)
  if (type && pokemon && facts.types.length > 0) {
    if (facts.types.some((item) => energyKey(item) === type)) score += POINTS.type
    else conflicts.push('type')
  }

  let attack: boolean | null = null
  if (read.firstAttack && facts.attacks.length > 0) {
    attack = facts.attacks.some((name) => sameText(name, read.firstAttack!))
    if (attack) score += POINTS.attack
  }
  for (const conflict of conflicts) score -= conflict === 'border' && textProves({ hp, attack }) ? MISSEEN_BORDER : PENALTY[conflict]
  return { score, conflicts, hp, attack, art, border: sameBorder }
}

const ENERGIES: Record<string, string[]> = {
  grass: ['grass', 'planta'], fire: ['fire', 'fuego'], water: ['water', 'agua'], lightning: ['lightning', 'electric', 'rayo', 'electrica'],
  psychic: ['psychic', 'psiquico', 'psiquica'], fighting: ['fighting', 'lucha'], darkness: ['darkness', 'dark', 'oscura', 'oscuridad'],
  metal: ['metal', 'metalica', 'steel'], dragon: ['dragon'], fairy: ['fairy', 'hada'], colorless: ['colorless', 'incolora', 'normal'],
}

function energyKey(value: string | null | undefined): string | null {
  const text = plain(value ?? '')
  return Object.entries(ENERGIES).find(([, names]) => names.includes(text))?.[0] ?? null
}

function plain(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/** Igual, salvo una o dos letras mal leídas en un texto largo. */
export function sameText(left: string, right: string): boolean {
  const [a, b] = [plain(left), plain(right)]
  if (!a || !b) return false
  return a === b || editDistance(a, b) <= Math.min(2, Math.floor(Math.min(a.length, b.length) / 5))
}

export function editDistance(left: string, right: string): number {
  let row = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= right.length; j += 1) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (left[i - 1] === right[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[right.length]!
}

const factsMemory = new Map<string, Promise<CardFacts>>()

/** Los datos de una carta no cambian: se piden una vez por sesión. Un fallo de red no se guarda. */
export function loadFacts(cardId: string, spanish = false): Promise<CardFacts> {
  const key = `${spanish ? 'es' : 'en'}:${cardId}`
  const known = factsMemory.get(key)
  if (known) return known
  const request = fetchFacts(cardId, spanish).catch(() => {
    factsMemory.delete(key)
    return NO_FACTS
  })
  factsMemory.set(key, request)
  return request
}

async function fetchFacts(cardId: string, spanish: boolean): Promise<CardFacts> {
  const [english, translated] = await Promise.all([
    cardBody(cardId, 'en'),
    // Los ataques se comparan en el idioma impreso; si falta esa traducción, basta el inglés.
    spanish ? cardBody(cardId, 'es').catch(() => null) : Promise.resolve(null),
  ])
  if (!english && !translated) return NO_FACTS
  const names = (list: unknown) =>
    (Array.isArray(list) ? list : []).flatMap((item: { name?: unknown }) => (typeof item?.name === 'string' && item.name ? [item.name] : []))
  const body = english ?? translated!
  const hp = Number(body.hp)
  return {
    loaded: true,
    hp: Number.isFinite(hp) && hp > 0 ? hp : null,
    rarity: typeof english?.rarity === 'string' ? english.rarity : '',
    category: typeof english?.category === 'string' ? english.category : '',
    types: Array.isArray(body.types) ? body.types.filter((type): type is string => typeof type === 'string') : [],
    attacks: [english, translated].flatMap((source) => [...names(source?.attacks), ...names(source?.abilities)]),
  }
}

async function cardBody(cardId: string, lang: 'en' | 'es'): Promise<Record<string, unknown> | null> {
  const response = await fetchWithTimeout(`https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(cardId)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`TCGdex ${response.status}`)
  return (await response.json()) as Record<string, unknown>
}
