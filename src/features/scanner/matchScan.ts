import { fetchWithTimeout } from '../../lib/fetchWithTimeout'
import { searchCards, type CardHit } from '../../services/tcgdex'

export type ScanStamp = '30th' | '25th' | '1st_edition'

export type ScanRead = {
  game: 'pokemon' | 'other'
  name: string
  number: string | null
  totalInSet: number | null
  setCode: string | null
  hp: number | null
  firstAttack: string | null
  visualRarity: string | null
  stamp: ScanStamp | null
  language: string
  remaining: number | null
  unlimited: boolean
}

export type ScanMatch = {
  selected: CardHit | null
  confidence: 'high' | 'review'
  candidates: CardHit[]
}

type CardHints = { hp: number | null; rarity: string; attack: string }

const CLASSIC_30TH_SETS = ['30th-c']
const CLASSIC_25TH_SETS = ['cel25cc']

export async function matchScan(scan: ScanRead): Promise<ScanMatch> {
  if (!scan.name && !scan.number) return { selected: null, confidence: 'review', candidates: [] }

  const anniversarySets = scan.stamp === '30th' ? CLASSIC_30TH_SETS : scan.stamp === '25th' ? CLASSIC_25TH_SETS : [...CLASSIC_30TH_SETS, ...CLASSIC_25TH_SETS]
  const [numbered, byName, anniversary] = await Promise.all([
    scan.number ? searchCards(scan.name ? `${scan.name} ${scan.number}` : scan.number).catch(() => []) : Promise.resolve([]),
    scan.name ? searchCards(scan.name).catch(() => []) : Promise.resolve([]),
    scan.name ? loadAnniversaryHits(scan.name, anniversarySets) : Promise.resolve([]),
  ])
  const exact = scan.number ? dedupeHits(numbered.filter((hit) => sameCollectorNumber(hit.localId, scan.number ?? ''))) : []
  const reprints = await matchingReprints(anniversary, scan, exact[0] ?? null)
  const pool = dedupeHits([...reprints, ...exact, ...byName, ...numbered]).slice(0, 12)

  if (scan.stamp === '30th' || scan.stamp === '25th') {
    const stamped = preferStamped(pool, scan, reprints)
    if (stamped) {
      const unique = reprints.filter((hit) => sameName(hit, scan.name)).length === 1
      return { selected: stamped, confidence: unique ? 'high' : 'review', candidates: placeFirst(stamped, pool) }
    }
    const fallback = exact[0] ?? pool[0] ?? null
    return { selected: fallback, confidence: 'review', candidates: placeFirst(fallback, pool) }
  }

  const ambiguous = reprints.length > 0 && exact.some((hit) => !isAnniversarySet(hit.setId))
  if (exact.length === 1 && !ambiguous) {
    const hit = exact[0] ?? null
    return { selected: hit, confidence: 'high', candidates: placeFirst(hit, pool) }
  }

  const ranked = await rankByHints(pool, scan)
  const selected = ranked[0] ?? null
  return { selected, confidence: 'review', candidates: ranked }
}

function preferStamped(pool: CardHit[], scan: ScanRead, reprints: CardHit[]): CardHit | null {
  const numberedAnniversary = pool.find(
    (hit) => stampSet(hit, scan.stamp) && scan.number != null && sameCollectorNumber(hit.localId, scan.number),
  )
  if (numberedAnniversary) return numberedAnniversary
  const named = reprints.filter((hit) => stampSet(hit, scan.stamp) && sameName(hit, scan.name))
  return named[0] ?? null
}

function stampSet(hit: CardHit, stamp: ScanRead['stamp']): boolean {
  if (stamp === '30th') return hit.setId === '30th-c' || hit.setId === '30th' || /30th|30\.|aniversario/i.test(`${hit.setId} ${hit.setName} ${hit.setNameEn ?? ''}`)
  if (stamp === '25th') return hit.setId === 'cel25cc' || hit.setId === 'cel25' || /celebrations|classic collection/i.test(`${hit.setName} ${hit.setNameEn ?? ''}`)
  return false
}

function isAnniversarySet(setId: string): boolean {
  return setId === '30th-c' || setId === 'cel25cc' || setId === '30th' || setId === 'cel25'
}

async function loadAnniversaryHits(name: string, setIds: string[]): Promise<CardHit[]> {
  const groups = await Promise.all(setIds.map((setId) => searchCards(name, setId).catch(() => [])))
  return dedupeHits(groups.flat()).filter((hit) => sameName(hit, name))
}

async function matchingReprints(hits: CardHit[], scan: ScanRead, original: CardHit | null): Promise<CardHit[]> {
  if (hits.length === 0) return []
  if (scan.stamp === '30th' || scan.stamp === '25th') return hits.filter((hit) => stampSet(hit, scan.stamp))
  const kept: CardHit[] = []
  for (const hit of hits) {
    if (await looksLikeReprint(hit, scan, original)) kept.push(hit)
  }
  return kept
}

async function looksLikeReprint(hit: CardHit, scan: ScanRead, original: CardHit | null): Promise<boolean> {
  if (!sameName(hit, scan.name)) return false
  const hints = await cardHints(hit.id)
  if (scan.hp != null && hints.hp != null) return hints.hp === scan.hp
  if (!original || isAnniversarySet(original.setId)) return false
  const base = await cardHints(original.id)
  if (base.hp != null && hints.hp != null) return base.hp === hints.hp
  return sameName(original, scan.name)
}

function sameName(hit: CardHit, name: string): boolean {
  const wanted = fold(name)
  if (!wanted) return false
  return fold(hit.name) === wanted || fold(hit.nameEn) === wanted || (hit.nameEs != null && fold(hit.nameEs) === wanted)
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

async function rankByHints(hits: CardHit[], scan: ScanRead): Promise<CardHit[]> {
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
  else if (hpMatch) score += 16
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
