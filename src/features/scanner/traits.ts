import type { CardFacts } from '@kardexia/shared'
import { fetchWithTimeout } from '../../lib/fetchWithTimeout'

export * from '@kardexia/shared/scanner/traits'

const NO_FACTS: CardFacts = { loaded: false, hp: null, rarity: '', category: '', types: [], attacks: [] }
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
