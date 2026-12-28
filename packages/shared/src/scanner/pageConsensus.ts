import { REPRINTED_NUMBERS } from './classicReprints.ts'
import { getSetCards } from '../catalog/sets.ts'
import { isJapaneseCardId } from '../catalog/cardLanguage.ts'
import { getBilingualSets, type CardHit } from '../catalog/tcgdex.ts'
import {
  anniversaryOf,
  codeScore,
  hitFromSetCard,
  hydrateMatch,
  isAnniversarySet,
  isClassicSet,
  judgeHits,
  loadSetAbbreviation,
  loadSetNameHits,
  loadStampedHits,
  matchNamesInSet,
  rankByHints,
  sameCollectorNumber,
  totalScore,
  yearOfSet,
  type ScanMatch,
  type ScanRead,
} from './matchPipeline.ts'
import { borderOfSet, isRuledOut } from './facts.ts'

export type PageCard = { read: ScanRead; match: ScanMatch }
type Year = 30 | 25
export type AnniversaryCards = Record<Year, CardHit[]>

const MIN_VOTES = 3
/** Cuántas cartas del set de la página se ofrecen antes que las demás. */
const PAGE_CHOICES = 9
/** El set principal va primero; luego su Colección Clásica. */
const YEAR_SETS: Record<Year, string[]> = { 30: ['30th', '30th-c'], 25: ['cel25', 'cel25cc'] }
const PRINTED_TOTALS: Record<string, number[]> = { '30th': [128, 161], '30th-c': [30], cel25: [25], cel25cc: [25] }

const siblingOf = (year: Year): Year => (year === 30 ? 25 : 30)

const hasOwnEvidence = (read: ScanRead) => read.hp != null || Boolean(read.firstAttack || read.artStyle)

/** `30th` y `30th-c` llevan el mismo sello: cuentan juntas. */
function familyOf(setId: string): string {
  return isAnniversarySet(setId) ? `sello-${yearOfSet(setId)}` : setId
}

/** Las cartas de ambos aniversarios. Null si falta un set: sin él no se puede decir que una carta no existe ahí. */
async function loadAnniversaryCards(): Promise<AnniversaryCards | null> {
  try {
    const load = async (year: Year) =>
      (
        await Promise.all(
          YEAR_SETS[year].map(async (setId) => {
            const { cards } = await getSetCards(setId)
            if (cards.length === 0) throw new Error(`Sin cartas de ${setId}`)
            return cards.map((card) => hitFromSetCard(card, setId))
          }),
        )
      ).flat()
    const [thirty, twentyFive] = await Promise.all([load(30), load(25)])
    return { 30: thirty, 25: twentyFive }
  } catch {
    return null
  }
}

/** Nombre y número (con su denominador, si se leyó) son de una carta que existe entre esas. */
function printExists(read: ScanRead, hits: CardHit[]): boolean {
  const number = read.number
  if (!number) return false
  return hits.some((hit) => {
    // Las clásicas llevan impreso el número de la carta original.
    if (isClassicSet(hit.setId) && read.totalInSet && REPRINTED_NUMBERS.has(`${number}/${read.totalInSet}`)) return true
    return sameCollectorNumber(hit.localId, number) && (!read.totalInSet || PRINTED_TOTALS[hit.setId]?.includes(read.totalInSet) === true)
  })
}

/**
 * De qué aniversario es cada carta según el catálogo, no según los dígitos del sello: con brillo, 25 y 30 se
 * confunden, y el lector completa entonces `CEL` y `/25` en toda la hoja. Comfey solo existe en el 30.º, y
 * cuatro Pikachus distintos no caben en Celebrations, que tiene uno. Null si la carta no lo decide.
 */
function provenYears(cards: PageCard[], catalog: AnniversaryCards | null): (Year | null)[] {
  if (!catalog) return cards.map(() => null)
  const rows = cards.map(({ read }) => {
    const year = anniversaryOf(read.stamp)
    if (!year || !read.name || read.repeated) return null
    const hits = { 30: matchNamesInSet(catalog[30], read.name), 25: matchNamesInSet(catalog[25], read.name) }
    return { year, hits, name: read.name.toLowerCase(), impossible: Boolean(read.number) && !printExists(read, hits[year]), read }
  })
  return rows.map((row) => {
    if (!row) return null
    const { hits, year, read } = row
    if (hits[30].length === 0 || hits[25].length === 0) return hits[30].length ? 30 : hits[25].length ? 25 : null
    const real = { 30: printExists(read, hits[30]), 25: printExists(read, hits[25]) }
    if (real[30] !== real[25]) return real[30] ? 30 : 25
    const misread = rows.filter((other) => other?.impossible && other.year === year && other.name === row.name).length
    const other = siblingOf(year)
    return row.impossible && misread > hits[year].length && misread <= hits[other].length ? other : null
  })
}

/**
 * El set, o los del mismo sello, de al menos la mitad de la página y tres cartas. Cuentan las confirmadas, las
 * que el catálogo solo permite en ese aniversario y las que muestran su sello aunque no se lea el número. Una
 * lectura repetida no vota: pudo copiar a la vecina.
 */
export function dominantSets(cards: PageCard[], catalog: AnniversaryCards | null = null): string[] {
  const proven = provenYears(cards, catalog)
  const votes: { setId: string; firm: boolean }[] = []
  cards.forEach(({ read, match }, index) => {
    if (read.repeated) return
    const year = proven[index]
    const selected = match.selected
    if (year && match.confidence !== 'high') {
      const setId = selected && isAnniversarySet(selected.setId) && yearOfSet(selected.setId) === year ? selected.setId : YEAR_SETS[year][0]!
      votes.push({ setId, firm: true })
      return
    }
    if (!selected) return
    const stamp = anniversaryOf(read.stamp)
    const stamped = stamp != null && isAnniversarySet(selected.setId) && yearOfSet(selected.setId) === stamp
    if (match.confidence === 'high' || stamped) votes.push({ setId: selected.setId, firm: match.confidence === 'high' })
  })

  // Con tres cartas probadas de un aniversario y ninguna del otro, los sellos sueltos del otro son del mismo reflejo.
  const firmOf = (year: Year) => votes.filter((vote) => vote.firm && familyOf(vote.setId) === `sello-${year}`).length
  const lead = ([30, 25] as const).find((year) => firmOf(year) >= MIN_VOTES && firmOf(siblingOf(year)) === 0)
  const counted = votes.map(({ setId }) =>
    lead && familyOf(setId) === `sello-${siblingOf(lead)}` ? YEAR_SETS[lead][0]! : setId,
  )

  const families = new Map<string, Map<string, number>>()
  for (const setId of counted) {
    const sets = families.get(familyOf(setId)) ?? new Map<string, number>()
    sets.set(setId, (sets.get(setId) ?? 0) + 1)
    families.set(familyOf(setId), sets)
  }
  const ranked = [...families.values()]
    .map((sets) => ({ sets, count: [...sets.values()].reduce((sum, count) => sum + count, 0) }))
    .sort((left, right) => right.count - left.count)
  const [first, second] = ranked
  if (!first || first.count < MIN_VOTES || first.count * 2 < cards.length || second?.count === first.count) return sharedSet(cards)
  return [...first.sets].sort((left, right) => right[1] - left[1]).map(([setId]) => setId)
}

const MIN_SHARED_NAMES = 4

/**
 * Sin votos claros, la expansión que tiene a casi todos los Pokémon de la hoja. Cuenta nombres distintos: nueve
 * Dittos no dicen nada de su set. Una carta confirmada solo cuenta para el suyo.
 */
function sharedSet(cards: PageCard[]): string[] {
  const byName = new Map<string, Set<string>>()
  for (const { read, match } of cards) {
    if (!read.name || read.repeated || !match.setIds?.length) continue
    const sets = match.confidence === 'high' && match.selected ? [match.selected.setId] : match.setIds
    byName.set(read.name.toLowerCase(), new Set([...(byName.get(read.name.toLowerCase()) ?? []), ...sets]))
  }
  const count = new Map<string, number>()
  for (const sets of byName.values()) for (const setId of sets) count.set(setId, (count.get(setId) ?? 0) + 1)
  const [first, second] = [...count].sort((left, right) => right[1] - left[1])
  if (!first || first[1] < MIN_SHARED_NAMES || first[1] * 4 < byName.size * 3 || first[1] - (second?.[1] ?? 0) < 2) return []
  return [first[0]]
}

/**
 * Lleva al set de la página las cartas dudosas, que por el brillo cayeron en otra expansión, y las que leyeron
 * el sello del aniversario hermano. Es solo un desempate: una carta cuyo número existe en otro set, o cuyos PS,
 * ataque, mecánica o borde no son de la carta de ese set, no cambia. Null donde no hay nada que cambiar.
 */
export async function settleSets(page: PageCard[]): Promise<(ScanMatch | null)[]> {
  const cards = trustBorders(page.map(({ read, match }) => ({ read: match.read ?? read, match })))
  // Si el catálogo falla a medias, la hoja no se reordena, pero lo dudoso igual pide revisar.
  const moved = await moveToPageSet(cards).catch(() => cards.map(() => null))
  const pageSets = dominantSets(cards)
  const sets = await getBilingualSets().catch(() => [])
  return Promise.all(
    cards.map(async ({ read, match }, index) => {
      const final = moved[index] ?? match
      const hit = final.selected
      if (!hit || final.confidence !== 'high' || isJapaneseCardId(hit.id)) return moved[index] ?? null
      const stranger = pageSets.length > 0 && !pageSets.includes(hit.setId) && !ownStamp(read, hit)
      if (!stranger && !(isOldFrame(hit) && read.borderColor !== 'yellow')) return moved[index] ?? null
      const set = sets.find((item) => item.id === hit.setId)
      if (printedFull(read, hit, set?.officialCount ?? null, set?.cardCount ?? null)) return moved[index] ?? null
      // La del set de la hoja queda justo al lado, para cambiarla con un toque.
      const here = stranger ? await loadSetNameHits(read.name, pageSets).catch(() => []) : []
      const known = here.map((item) => final.candidates.find((candidate) => candidate.id === item.id) ?? item)
      const candidates = [hit, ...known, ...final.candidates].filter((item, at, all) => all.findIndex((other) => other.id === item.id) === at)
      return hydrateMatch({ ...final, confidence: 'review', candidates })
    }),
  )
}

/** Una carta con el sello de su propio aniversario no depende de la hoja en la que está. */
const ownStamp = (read: ScanRead, hit: CardHit) =>
  isAnniversarySet(hit.setId) && anniversaryOf(read.stamp) === yearOfSet(hit.setId)

/** Una expansión de borde amarillo (hasta 2022). Los aniversarios tienen sus propias reglas: ahí manda el sello. */
const isOldFrame = (hit: CardHit) => !isAnniversarySet(hit.setId) && borderOfSet(hit.setId) === 'yellow'

/** Número y denominador leídos son los de esa carta. `SWSH020` no lleva denominador: basta el número. */
function printedFull(read: ScanRead, hit: CardHit, official: number | null, full: number | null): boolean {
  if (!read.number || !sameCollectorNumber(hit.localId, read.number)) return false
  return /\D/.test(read.number) || totalScore(read, hit.setId, official, full) > 0
}

/**
 * Con luz cálida Gemini vio amarillo el borde plateado de las ocho cartas de una hoja. Si tres o más leídas así
 * son, por su propio texto, de un set plateado, en esta hoja ese color no cuenta para ninguna.
 */
function trustBorders(cards: PageCard[]): PageCard[] {
  const misseen = cards.filter(({ read, match }) => read.borderColor === 'yellow' && borderOfSet(match.selected?.setId ?? '') === 'silver').length
  if (misseen < MIN_VOTES) return cards
  return cards.map((card) => (card.read.borderColor === 'yellow' ? { ...card, read: { ...card.read, borderColor: null } } : card))
}

async function moveToPageSet(cards: PageCard[]): Promise<(ScanMatch | null)[]> {
  const catalog = cards.some(({ read }) => anniversaryOf(read.stamp)) ? await loadAnniversaryCards() : null
  const setIds = dominantSets(cards, catalog)
  if (setIds.length === 0) return cards.map(() => null)
  const pageYear = isAnniversarySet(setIds[0]!) ? yearOfSet(setIds[0]!) : null
  const sets = await getBilingualSets().catch(() => [])
  const infoOf = (setId: string) => sets.find((set) => set.id === setId)
  const abbreviations = await Promise.all(setIds.map(loadSetAbbreviation))
  const taken = new Set(cards.filter(({ match }) => match.confidence === 'high').map(({ match }) => match.selected?.id))
  const proven = provenYears(cards, catalog)
  /** Al menos tres cartas de la hoja leyeron un aniversario que el catálogo descarta: ese dígito no es confiable aquí. */
  const stampMisread = cards.filter(({ read }, index) => proven[index] === pageYear && anniversaryOf(read.stamp) !== pageYear).length >= MIN_VOTES

  const totalIn = (read: ScanRead, setId: string) =>
    totalScore(read, setId, infoOf(setId)?.officialCount ?? null, infoOf(setId)?.cardCount ?? null)
  const printedIn = (read: ScanRead, hit: CardHit | null) =>
    hit != null && totalIn(read, hit.setId) > 0 && sameCollectorNumber(hit.localId, read.number ?? '')

  const codeOfPage = (read: ScanRead) =>
    setIds.some((setId, index) => codeScore(read.setCode, setId, abbreviations[index] ?? null, [infoOf(setId)?.nameEn, infoOf(setId)?.nameEs]) > 0)

  /** Lo impreso dice con claridad que es de otra expansión. */
  const belongsElsewhere = (read: ScanRead, selected: CardHit | null): boolean => {
    // Su código es el de la hoja: un denominador con un dígito mal leído (102 por 103) no la saca de ahí.
    if (codeOfPage(read)) return printedIn(read, selected)
    if (read.totalInSet && !setIds.some((setId) => totalIn(read, setId) > 0) && (printedIn(read, selected) || !read.unsure)) return true
    return Boolean(read.setCode) && !read.unsure
  }

  const label = (hit: CardHit): CardHit => {
    const info = infoOf(hit.setId)
    return info ? { ...hit, setName: info.nameEs || info.nameEn, setNameEs: info.nameEs ?? null, setNameEn: info.nameEn ?? null } : hit
  }
  const rest = (hits: CardHit[], match: ScanMatch) => match.candidates.filter((hit) => !hits.some((item) => item.id === hit.id))

  return Promise.all(
    cards.map(async ({ read, match }) => {
      const selected = match.selected
      if (read.nameJa || read.language === 'JP' || !read.name) return null
      const stampYear = anniversaryOf(read.stamp)
      const sibling = pageYear != null && stampYear != null && stampYear !== pageYear

      if (sibling && catalog) {
        if (selected && isAnniversarySet(selected.setId) && yearOfSet(selected.setId) === pageYear) return null
        if (selected && !isAnniversarySet(selected.setId) && printedIn(read, selected)) return null
        const hits = matchNamesInSet(catalog[pageYear], read.name).map(label)
        if (hits.length === 0) return null
        // El denominador del otro aniversario se respeta si esa carta existe con ese número (Lunala 15/25, no 9/25).
        const explicit = !read.unsure && read.totalInSet != null && printExists(read, matchNamesInSet(catalog[stampYear], read.name))
        const own = selected ? (await judgeHits(read, [selected]))[0]!.verdict : null
        // `5/25` solo se queda en Celebrations si además se ve como ella: en esta hoja el lector ya inventó ese total.
        if (explicit && own && !isRuledOut(own) && (stampMisread ? own.hp === true && own.attack !== false : true)) return null
        const possible = await possibleHere(hits, read)
        if (possible.length === 0) return null
        return settle(await rankForPage(possible, read), read, match)
      }

      if (read.stamp || (selected && setIds.includes(selected.setId))) return null
      // Una carta de otro set confirmada con su número completo se queda; sin él, todavía puede ser de la hoja.
      const settledElsewhere =
        match.confidence === 'high' && selected != null && printedFull(read, selected, infoOf(selected.setId)?.officialCount ?? null, infoOf(selected.setId)?.cardCount ?? null)
      const named = await possibleHere((await loadSetNameHits(read.name, setIds).catch(() => [])).map(label), read)
      const hits = named.length > 0 || pageYear !== 30 ? named : await sameAttackIn30(read)
      if (hits.length === 0) return null
      const ownText = await textIsHere(read, selected, hits)
      if ((settledElsewhere || belongsElsewhere(read, selected)) && !ownText) return null
      // Sus propios rasgos señalan mejor a la que ya tiene que a cualquiera de este set.
      if (selected && !ownText && hasOwnEvidence(read)) {
        const [own, ...here] = await Promise.all([judgeHits(read, [selected]), judgeHits(read, hits)]).then(([mine, theirs]) => [mine[0]!, ...theirs])
        if (own.verdict.score > here[0]!.verdict.score && own.verdict.conflicts.length === 0) return null
      }
      // Un número legible que existe en otra expansión y no en la de la página también es evidencia.
      const inPage = hits.some((hit) => sameCollectorNumber(hit.localId, read.number ?? ''))
      if (!ownText && !inPage && !read.unsure && read.number && selected && sameCollectorNumber(selected.localId, read.number)) return null
      return settle(await rankForPage(hits, read), read, match)
    }),
  )

  /**
   * El ataque leído es de una carta de esta hoja y no de la que lleva ese número. Gemini leyó `Cacturne 6/198`,
   * que existe, con el ataque de la 5 de Dominio Delta: se inventó el número, no el texto.
   */
  async function textIsHere(read: ScanRead, selected: CardHit | null, hits: CardHit[]): Promise<boolean> {
    if (!selected || !read.firstAttack) return false
    const [own, here] = await Promise.all([judgeHits(read, [selected]), judgeHits(read, hits)])
    return own[0]!.verdict.attack === false && here.some(({ verdict }) => verdict.attack === true)
  }

  /** En una hoja del 30.º, un `ex` que ahí no existe pero cuyo ataque es de ese mismo Pokémon en el 30.º. */
  async function sameAttackIn30(read: ScanRead): Promise<CardHit[]> {
    const judged = await judgeHits(read, await loadStampedHits(read.name))
    return judged.filter(({ verdict }) => verdict.attack === true).map(({ hit }) => label(hit))
  }

  /** Las de este set que pueden ser la carta: sin otros PS, otra mecánica ni otra época. */
  async function possibleHere(hits: CardHit[], read: ScanRead): Promise<CardHit[]> {
    const judged = await judgeHits(read, hits)
    return hits.filter((hit) => !isRuledOut(judged.find((item) => item.hit.id === hit.id)!.verdict))
  }

  /** Primero la del número leído; si no hay, las que aún no salieron en la página, por PS, ataque y arte. */
  async function rankForPage(hits: CardHit[], read: ScanRead): Promise<CardHit[]> {
    const numbered = numberedHit(hits, read)
    const freeFirst = [...hits.filter((hit) => !taken.has(hit.id)), ...hits.filter((hit) => taken.has(hit.id))]
    if (numbered) return [numbered, ...freeFirst.filter((hit) => hit !== numbered)]
    return hasOwnEvidence(read) ? (await judgeHits(read, freeFirst)).map(({ hit }) => hit) : rankByHints(freeFirst, read)
  }

  function numberedHit(hits: CardHit[], read: ScanRead): CardHit | undefined {
    return read.number ? hits.find((hit) => !isClassicSet(hit.setId) && sameCollectorNumber(hit.localId, read.number ?? '')) : undefined
  }

  async function settle(ranked: CardHit[], read: ScanRead, match: ScanMatch): Promise<ScanMatch> {
    const best = ranked[0]!
    // El arte que se ve es de otra versión: aunque el número sea de esta, pide revisar.
    const otherArt = (await judgeHits(read, [best]))[0]!.verdict.conflicts.includes('art')
    const sameNumber = numberedHit([best], read) != null
    const totalAgrees = read.totalInSet ? totalIn(read, best.setId) > 0 : !read.unsure
    const certain = sameNumber && totalAgrees && !read.stampUnsure && !read.repeated && !otherArt
    return hydrateMatch({
      selected: best,
      confidence: certain ? 'high' : 'review',
      candidates: [...ranked.slice(0, PAGE_CHOICES), ...rest(ranked, match)].slice(0, 12),
    })
  }
}
