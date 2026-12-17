import { searchCards, type CardHit } from '../../services/tcgdex'

export type ScanRead = {
  game: 'pokemon' | 'other'
  name: string
  number: string | null
  totalInSet: number | null
  setCode: string | null
  hp: number | null
  firstAttack: string | null
  visualRarity: string | null
  language: string
  remaining: number | null
}

export type ScanMatch = {
  selected: CardHit | null
  confidence: 'high' | 'review'
  candidates: CardHit[]
}

const RARITY_KEYS = [
  'special illustration rare',
  'illustration rare',
  'hyper rare',
  'full art',
  'ultra rare',
  'double rare',
  'secret rare',
]

type CardHints = { hp: number | null; rarity: string; attack: string }

export async function matchScan(scan: ScanRead): Promise<ScanMatch> {
  if (!scan.name && !scan.number) return { selected: null, confidence: 'review', candidates: [] }

  const [numbered, byName] = await Promise.all([
    scan.number ? searchCards(scan.name ? `${scan.name} ${scan.number}` : scan.number).catch(() => []) : Promise.resolve([]),
    scan.name ? searchCards(scan.name).catch(() => []) : Promise.resolve([]),
  ])
  const exact = scan.number ? dedupeHits(numbered.filter((hit) => sameCollectorNumber(hit.localId, scan.number ?? ''))) : []
  const pool = dedupeHits([...exact, ...byName, ...numbered]).slice(0, 8)

  if (exact.length === 1) {
    const hit = exact[0] ?? null
    return { selected: hit, confidence: 'high', candidates: placeFirst(hit, pool) }
  }

  const ranked = await rankByHints(pool, scan)
  return { selected: ranked[0] ?? null, confidence: 'review', candidates: ranked }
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
  const hints = await Promise.all(hits.slice(0, 6).map((hit) => cardHints(hit.id)))
  return hits
    .map((hit, index) => ({
      hit,
      score: numberBoost(hit, scan) + (index < hints.length ? hintScore(scan, hints[index]) : 0),
      index,
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map((item) => item.hit)
}

function hintScore(scan: ScanRead, hints: CardHints): number {
  let score = 0
  if (scan.hp != null && hints.hp === scan.hp) score += 8
  if (scan.firstAttack && fold(hints.attack) === fold(scan.firstAttack)) score += 6
  if (scan.visualRarity && rarityOverlap(scan.visualRarity, hints.rarity)) score += 5
  return score
}

async function cardHints(cardId: string): Promise<CardHints> {
  try {
    const response = await fetch(`https://api.tcgdex.net/v2/en/cards/${encodeURIComponent(cardId)}`)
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

function rarityOverlap(visual: string, catalog: string): boolean {
  const left = fold(visual)
  const right = fold(catalog)
  if (!left || !right) return false
  if (left === right || left.includes(right) || right.includes(left)) return true
  return RARITY_KEYS.some((key) => left.includes(key) && right.includes(key))
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}
