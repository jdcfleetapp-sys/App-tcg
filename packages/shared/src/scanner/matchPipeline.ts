import {
  anniversaryOf,
  attackElsewhere,
  baseCardName,
  CLASSIC_25TH_SETS,
  CLASSIC_30TH_SETS,
  codeScore,
  dedupeHits,
  finishMatch as finish,
  hasExactName,
  hasTraits,
  hintScore,
  hitNames,
  isAnniversarySet,
  isClassicSet,
  localOrder,
  MAIN_30TH_SETS,
  matchNamesInSet,
  mayBeReprint,
  normalizeCardName,
  numberBoost,
  orderHalves,
  printScore,
  SAME_NUMBER,
  sameCollectorNumber,
  sameName,
  SET_CODE,
  SET_LABELS,
  STAMP_COLLECTION,
  STAMP_YEAR,
  totalScore,
  traitsProve,
  usableTwentyFifth,
  yearOfSet,
  type CardHints,
  type JudgedHit,
  type MatchPools,
  type ScanMatch,
  type ScanRead,
} from './matchScan.ts'
import { catalogArt, nearNumber } from './artClass.ts'
import { fetchWithTimeout } from '../lib/fetchWithTimeout.ts'
import { resolveCardImageCandidates } from '../catalog/cardImages.ts'
import { isJapaneseCardId } from '../catalog/cardLanguage.ts'
import { REPRINTED_NUMBERS } from './classicReprints.ts'
import { hasJapaneseScript, translateLatinPokemonQuery } from '../data/pokemonNamesJa.ts'
import {
  cardImageFromTcgcsv,
  getJapaneseSetCards,
  getSetCards,
  listJapaneseSetSeries,
  loadSetCardImages,
  type SetCard,
  type TcgcsvCardImages,
} from '../catalog/sets.ts'
import { getBilingualSets, searchCards, searchJapaneseCards, type CardHit } from '../catalog/tcgdex.ts'
import { editDistance, FRAMED_CARD_PENALTY, isRuledOut, judgeCard, loadFacts, nameWithMechanic, type CardFacts } from './facts.ts'

export * from './matchScan.ts'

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
    scan.number ? searchCards(searchText(scan.name, scan.number)).catch(() => []) : Promise.resolve([]),
    scan.name ? loadSetNameHits(scan.name, CLASSIC_30TH_SETS) : Promise.resolve([]),
    scan.name ? loadSetNameHits(scan.name, CLASSIC_25TH_SETS) : Promise.resolve([]),
    scan.name && stamped ? loadStampedHits(scan.name) : Promise.resolve([]),
  ])
  const match = await decideMatch(scan, { numbered, byName, thirtieth, twentyFifth, thirtiethMain }, true)
  const setIds = [...new Set([...byName, ...thirtiethMain].filter((hit) => hasExactName(scan.name, hit)).map((hit) => hit.setId))]
  return { ...(await remember(scan, match)), read: scan, setIds }
}

/** El catálogo guarda `MEP081` y `SVP056` solo con la cifra. */
function searchText(name: string, number: string): string {
  const local = number.replace(/^(?:MEP|SVP)(?=\d)/i, '')
  return name ? `${name} ${local}` : local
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
    // Se leyó un denominador y no es de esta carta: `81/208` no confirma la promo MEP081.
    if (scan.totalInSet && exact.includes(hit) && !printed.includes(hit) && !isAnniversarySet(hit.setId)) return 'review'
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
      const variant = await checkVariant(scan, clear, namesakes)
      if (variant) return { ...finish(variant[0]!, 'review', [...variant, ...pool], [], []), printed }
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
      const numberTwins = (hit: CardHit) => ranked.filter((item) => isTwin(hit, item.hit) && !isRuledOut(item.verdict)).map((item) => item.hit)
      if (!ranked.some(({ verdict }) => !isRuledOut(verdict))) {
        const loose = named.filter((hit) => !namesakes.includes(hit))
        ranked = [...ranked, ...(await judgeHits(scan, loose.slice(0, MAX_HINTED)))].sort((left, right) => right.verdict.score - left.verdict.score)
      }
      // Un número leído pesa más que un rasgo suelto, pero no salva a una carta que se ve distinta.
      const sureNumber = !scan.unsure && !scan.numberUnsure
      const weight = ({ hit, verdict }: JudgedHit) => {
        // Con el denominador mal leído, el número todavía vale si PS y ataque también son de esa carta.
        const numbered = exact.includes(hit) && (!contradicted.includes(hit) || (verdict.hp === true && verdict.attack === true))
        const number = printed.includes(hit) ? 70 : numbered ? 45 : 0
        // Un número leído con claridad pesa más que el arte: un `ex` regular también llena casi todo el cuadro.
        const framed = number > 0 && sureNumber && verdict.framed ? FRAMED_CARD_PENALTY : 0
        return verdict.score + number + framed - (isClassicSet(hit.setId) ? 5 : 0)
      }
      ranked = [...ranked].sort((left, right) => weight(right) - weight(left))
      const best = ranked[0]
      if (best) {
        const agreed = best.verdict.conflicts.length === 0 && !attackElsewhere(best.verdict, twins)
        const sure = (agreed && confidenceOf(best.hit) === 'high') || traitsProve(scan, best, twins)
        const hits = ranked.map(({ hit }) => hit)
        return { ...finish(best.hit, sure ? 'high' : 'review', [...numberTwins(best.hit), ...hits.slice(0, 7), ...anniversary.slice(0, 3), ...hits, ...pool], [], []), printed }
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

const isTwin = (hit: CardHit, other: CardHit) => other.id !== hit.id && other.setId === hit.setId && nearNumber(other.localId, hit.localId)
const FIT_RANK = { exact: 3, near: 2, clash: 0 } as const

/**
 * El número leído existe, pero otra versión del mismo Pokémon explica mejor lo que se ve. Devuelve ambas, primero
 * la propuesta, y la carta queda por revisar; null si no hay duda. Solo se cambia de carta si la otra está a un
 * dígito y se ve una escena (Lugia V 186 leída como 185), o si el propio número era dudoso.
 */
async function checkVariant(scan: ScanRead, clear: CardHit, namesakes: CardHit[]): Promise<CardHit[] | null> {
  const doubtful = scan.numberUnsure === true || scan.unsure === true
  if (!scan.artClass && !scan.dominantPalette && !doubtful) return null
  const judged = await judgeHits(scan, [clear, ...namesakes.filter((hit) => isTwin(clear, hit))])
  const own = judged.find(({ hit }) => hit.id === clear.id)!.verdict
  const twins = judged.filter(({ hit, verdict }) => hit.id !== clear.id && !isRuledOut(verdict))
  const twinHits = twins.map(({ hit }) => hit)
  const rank = (verdict: JudgedHit['verdict']) => (verdict.fit ? FIT_RANK[verdict.fit] : 1)
  const better = twins.find(({ verdict }) => rank(verdict) > Math.max(1, rank(own)))
  if (own.fit === 'clash' && better) {
    const scene = scan.artClass === 'alt_art_scene' || scan.artClass === 'trainer_gallery' || scan.artClass === 'illustration_rare'
    const rest = twinHits.filter((hit) => hit !== better.hit)
    return scene || doubtful ? [better.hit, clear, ...rest] : [clear, better.hit, ...rest]
  }
  if (own.fit === 'clash' && (doubtful || catalogArt(clear.setId, clear.localId, (await loadFacts(clear.id)).rarity) === 'metal')) {
    const others = (await judgeHits(scan, namesakes)).filter(({ hit, verdict }) => hit.id !== clear.id && rank(verdict) > 1 && !isRuledOut(verdict))
    const other = others[0]?.hit
    if (other) return doubtful ? [other, clear, ...twinHits] : [clear, other, ...twinHits]
  }
  // Se ve arte completo y ese número dudoso es de la regular: primero sus versiones especiales.
  if (own.framed && doubtful) {
    const specials = (await judgeHits(scan, namesakes)).filter(({ verdict }) => verdict.art && !isRuledOut(verdict)).map(({ hit }) => hit)
    if (specials.length > 0) return [specials[0]!, clear, ...specials.slice(1), ...twinHits]
  }
  // Sin una versión mejor, la duda solo importa si hay una carta a un dígito de esta.
  if (twinHits.length > 0 && (better || doubtful)) return [clear, ...twinHits]
  return null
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
    scan.setCode ? Promise.all(hits.map((hit) => loadSetAbbreviation(hit.setId))) : Promise.resolve([]),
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
