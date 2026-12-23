import { catalogCardId, isJapaneseCardId } from '../../../src/lib/cardLanguage.ts'
import { isPocketCard, setIdOf } from '../../../src/lib/cardIdentity.ts'
import { readableJapaneseCardName } from '../../../src/data/pokemonNamesJa.ts'
import { readableJapaneseSetName } from '../../../src/data/japaneseSetNames.ts'
import {
  declaredVariantIds,
  extractVariantPrices,
  type CardVariantPrice,
  type VariantSource,
} from '../../../src/services/cardVariants.ts'

/** Una carta tal como la conoce TCGdex. Nada de esto viene del navegador: solo el id. */
export type SourceCard = {
  cardId: string
  japanese: boolean
  setId: string
  localId: string
  nameEn: string
  nameEs: string | null
  /** Nombre en inglés de la expansión; vacío si TCGdex no lo tiene. */
  setNameEn: string
  setName: string
  rarity: string
  imageUrl: string | null
  variants: CardVariantPrice[]
  declared: string[]
}

type TcgdexCard = VariantSource & {
  name?: string
  localId?: string
  rarity?: string
  image?: string
  set?: { name?: string }
}

export type JsonReader = (url: string) => Promise<unknown>

/** null cuando no existe; error cuando la fuente no respondió. */
export async function readTcgdex(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) })
  if (response.status === 404) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`tcgdex ${response.status}`)
  }
  return await response.json()
}

/** `set-numero`, con `ja:` si es japonesa. Excluye lo que rompería una ruta o un filtro de PostgREST. */
export function isCardId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 80 &&
    /^(?:ja:)?[^\s"'\\/,()]+(?: [^\s"'\\/,()]+)?-[^\s"'\\/,()]+$/.test(value) &&
    !value.includes('..')
  )
}

function image(base: string | undefined): string | null {
  const trimmed = base?.trim().replace(/\/+$/, '') ?? ''
  return trimmed.startsWith('https://') ? `${trimmed}/high.webp` : null
}

export async function resolveCard(cardId: string, read: JsonReader = readTcgdex): Promise<SourceCard | null> {
  const rawId = catalogCardId(cardId)
  if (isPocketCard({ id: rawId })) return null
  const url = (lang: string) => `https://api.tcgdex.net/v2/${lang}/cards/${encodeURIComponent(rawId)}`

  if (isJapaneseCardId(cardId)) {
    const card = (await read(url('ja'))) as TcgdexCard | null
    if (!card || isPocketCard({ id: rawId, localId: card.localId, image: card.image, rarity: card.rarity })) return null
    const localId = card.localId?.trim() ?? ''
    const setId = setIdOf(cardId, localId)
    const setName = readableJapaneseSetName(setId, card.set?.name?.trim() || setId)
    const name = readableJapaneseCardName(card.name?.trim() || rawId)
    return {
      cardId,
      japanese: true,
      setId,
      localId,
      nameEn: name,
      nameEs: name,
      setNameEn: setName,
      setName,
      rarity: card.rarity ?? '',
      imageUrl: image(card.image),
      variants: extractVariantPrices(card, null),
      declared: declaredVariantIds(card, null),
    }
  }

  const [spanish, english] = (await Promise.all([read(url('es')), read(url('en'))])) as (TcgdexCard | null)[]
  const card = spanish ?? english
  if (!card) return null
  const rarity = english?.rarity || spanish?.rarity || ''
  if (isPocketCard({ id: rawId, localId: card.localId, image: card.image, rarity })) return null
  const localId = (spanish?.localId || english?.localId || '').trim()
  const setId = setIdOf(cardId, localId)
  const nameEs = spanish?.name?.trim() || null
  const setNameEn = english?.set?.name?.trim() || ''
  return {
    cardId,
    japanese: false,
    setId,
    localId,
    nameEn: english?.name?.trim() || nameEs || cardId,
    nameEs,
    setNameEn,
    setName: spanish?.set?.name?.trim() || setNameEn || setId.toUpperCase(),
    rarity,
    imageUrl: image(spanish?.image) ?? image(english?.image),
    variants: extractVariantPrices(english, spanish),
    declared: declaredVariantIds(english, spanish),
  }
}
