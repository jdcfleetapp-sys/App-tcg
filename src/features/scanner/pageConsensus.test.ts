import { describe, expect, it } from 'vitest'
import { matchScan, type ScanRead } from './matchScan'
import { dominantSets, settleSets, type PageCard } from './pageConsensus'

const read = (name: string, patch: Partial<ScanRead> = {}): ScanRead => ({
  game: 'pokemon', name, number: null, totalInSet: null, setCode: null, hp: null, firstAttack: null, visualRarity: null,
  stamp: null, language: 'ES-LATAM', nameJa: null, remaining: null, unlimited: true, ...patch,
})
const page = (reads: ScanRead[]): Promise<PageCard[]> => Promise.all(reads.map(async (item) => ({ read: item, match: await matchScan(item) })))
/** El salto visto en producción: sin número ni sello, la carta cae en una expansión regular. */
const asRegular = ({ read, match }: PageCard): PageCard => {
  const selected = match.candidates.find((hit) => !hit.setId.startsWith('30th')) ?? null
  return { read, match: { ...match, selected, confidence: 'review' } }
}
const settled = async (reads: ScanRead[], start = (card: PageCard) => card) => {
  const cards = (await page(reads)).map((card) => (card.read.number || card.read.stamp ? card : start(card)))
  const changes = await settleSets(cards)
  return cards.map((card, index) => ({ match: changes[index] ?? card.match, changed: changes[index] != null, before: card.match }))
}

const confirmed = [
  read('Meowth', { number: '113', totalInSet: 161, stamp: '30th' }),
  read('Eevee', { number: '116', totalInSet: 161, stamp: '30th' }),
  read('Exeggcute', { number: '1', totalInSet: 161, stamp: '30th' }),
  read('Cherubi', { number: '6', totalInSet: 128, stamp: '30th' }),
]

describe('consenso de set en una página', () => {
  it('rescata las cartas tapadas por el brillo y las deja por revisar', async () => {
    const result = await settled([...confirmed, read('Kangaskhan'), read('Ditto', { hp: 70 }), read('Eevee')], asRegular)
    const [kangaskhan, ditto, eevee] = result.slice(4)
    expect(kangaskhan!.before.selected?.setId).not.toBe('30th')
    expect(kangaskhan!.match.selected?.id).toBe('30th-114')
    expect(ditto!.match.selected?.id).toBe('30th-115')
    // La 116 ya está en la página: propone la siguiente y deja la 116 a la vista.
    expect(eevee!.match.selected?.id).toBe('30th-117')
    expect(eevee!.match.candidates.slice(1, 3).map((hit) => hit.setId)).toEqual(['30th', '30th'])
    expect(eevee!.match.candidates.map((hit) => hit.id)).toContain('30th-116')
    for (const card of [kangaskhan, ditto, eevee]) {
      expect(card!.match.confidence).toBe('review')
      expect(card!.match.selected?.setName).toBe('Celebración 30.º Aniversario')
      expect(card!.match.selected?.imageUrl).toBeTruthy()
      expect(card!.match.candidates.some((hit) => hit.setId !== '30th')).toBe(true)
    }
    expect(result.slice(0, 4).some((card) => card.changed)).toBe(false)
  })

  it('respeta las cartas con evidencia clara de otro set', async () => {
    const result = await settled([
      ...confirmed,
      read('Bulbasaur', { number: '1', totalInSet: 165 }),
      read('Eevee', { number: 'TG11', totalInSet: 30 }),
      read('Pikachu', { number: '5', totalInSet: 25, stamp: '25th' }),
      read('Charizard', { number: '4', totalInSet: 102 }),
    ])
    expect(result.slice(4).map((card) => `${card.match.selected?.id} ${card.changed}`)).toEqual([
      'sv03.5-001 false', 'swsh9tg-TG11 false', 'cel25-5 false', 'base1-4 false',
    ])
  })

  it('un denominador o un código distinto y legible basta para no tocarla', async () => {
    const result = await settled([...confirmed, read('Kangaskhan', { totalInSet: 147 }), read('Ditto', { setCode: 'TM' }), read('Eevee', { totalInSet: 172, unsure: true })], asRegular)
    expect(result.slice(4).map((card) => card.changed)).toEqual([false, false, true])
  })

  it('no toca una carta que no existe en ese set, una japonesa ni una sin nombre', async () => {
    const cards = await page([...confirmed, read('Lunatone')])
    const empty = { selected: null, confidence: 'review' as const, candidates: [] }
    cards.push({ read: read('', { unsure: true }), match: empty }, { read: read('Eevee', { language: 'JP', nameJa: 'イーブイ' }), match: empty })
    expect((await settleSets(cards)).every((change) => change == null)).toBe(true)
  })

  const stamped25 = (name: string, number: string | null, totalInSet: number | null, stamp: '25th' | '25th-c' = '25th') =>
    read(name, { number, totalInSet, stamp, setCode: 'CEL' })

  it('corrige Lunala y Pikachu con sello 25 en una página del 30.º', async () => {
    const result = await settled([...confirmed, stamped25('Lunala', null, null), stamped25('Pikachu', null, null, '25th-c'), stamped25('Pikachu', '23', 161, '25th-c')])
    const [lunala, pikachu, numbered] = result.slice(4)
    expect(lunala!.before.selected?.id).toBe('cel25-15')
    expect(`${lunala!.match.selected?.id} ${lunala!.match.confidence}`).toBe('30th-080 review')
    expect(pikachu!.match.selected?.setId).toBe('30th')
    expect(pikachu!.match.confidence).toBe('review')
    // Las del 30.º van antes que Celebrations y que cualquier promo.
    expect(pikachu!.match.candidates.slice(0, 9).every((hit) => hit.setId === '30th')).toBe(true)
    expect(numbered!.match.selected?.id).toBe('30th-023')
  })

  it('hoja real: Gemini leyó 25th, CEL y /25 en las siete cartas del 30.º', async () => {
    const result = await settled([
      stamped25('Cresselia', '4', 25), stamped25('Chandelure', '2', 25), stamped25('Comfey', '38', 25), stamped25('Cosmog', '8', 25),
      stamped25('Cosmoem', '9', 25), stamped25('Lunala', '9', 25), stamped25('Gimmighoul', '18', 25),
    ])
    expect(result.map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual([
      '30th-074 review', '30th-075 review', '30th-077 review', '30th-078 review', '30th-079 review', '30th-080 review', '30th-081 review',
    ])
  })

  it('hoja real: cinco Pikachus con sello 25 no caben en Celebrations, que tiene uno', async () => {
    const reads = [stamped25('Pikachu', '5', 102, '25th-c'), stamped25('Pikachu', '58', 102, '25th-c'), read('Pikachu', { number: '5', totalInSet: 102, stamp: '25th-c', unsure: true, repeated: true }), stamped25('Pikachu', '5', 25, '25th-c'), stamped25('Pikachu', '14', 30, '25th-c')]
    const result = await settled(reads)
    for (const index of [0, 2]) expect(result[index]!.match.selected?.setId).toBe('30th')
    // 5/25 sí existe en Celebrations: se respeta la carta, pero esta hoja leyó mal el sello, así que pide revisarla.
    expect(`${result[3]!.match.selected?.id}`).toBe('cel25-5')
    expect(result.every((card) => card.match.confidence === 'review')).toBe(true)
    expect(result[3]!.match.candidates.slice(1, 6).every((hit) => hit.setId === '30th')).toBe(true)
  })

  it('también al revés, y no pisa un denominador que existe en el otro set', async () => {
    const celebrations = [stamped25('Ho-Oh', '1', 25), stamped25('Kyogre', '3', 25), stamped25('Zekrom', '10', 25), stamped25('Yveltal', '19', 25)]
    const back = await settled([...celebrations, read('Lunala', { stamp: '30th' }), read('Lunala', { number: '80', totalInSet: 128, stamp: '30th' })])
    expect(back.slice(4).map((card) => card.match.selected?.id)).toEqual(['cel25-15', '30th-080'])
    const mixed = await settled([...confirmed, stamped25('Lunala', '15', 25), read('Charizard ex', { number: '199', totalInSet: 165, stamp: '25th-c' })])
    expect(mixed.slice(4).map((card) => `${card.match.selected?.id} ${card.changed}`)).toEqual(['cel25-15 false', 'sv03.5-199 false'])
  })

  it('copias de una misma carta de Celebrations no se vuelven del 30.º', async () => {
    const result = await settled([1, 2, 3, 4].map(() => stamped25('Pikachu', '5', 25)))
    expect(result.every((card) => card.match.selected?.id === 'cel25-5')).toBe(true)
  })

  it('pide al menos tres cartas y la mitad de la página, sin empate', () => {
    const vote = (setId: string, patch: Partial<ScanRead> = {}, confidence: 'high' | 'review' = 'high'): PageCard => {
      const hit = { id: `${setId}-1`, setId } as NonNullable<PageCard['match']['selected']>
      return { read: read('X', patch), match: { selected: hit, confidence, candidates: [hit] } }
    }
    const thirty = vote('30th')
    const other = vote('sv03.5')
    const doubt = vote('ecard2', {}, 'review')
    expect(dominantSets([thirty, thirty, doubt])).toEqual([])
    expect(dominantSets([thirty, thirty, thirty, doubt, doubt, doubt])).toEqual(['30th'])
    expect(dominantSets([thirty, thirty, thirty, doubt, doubt, doubt, doubt])).toEqual([])
    expect(dominantSets([thirty, thirty, thirty, other, other, other])).toEqual([])
    // El sello leído vota aunque el número no se vea; una lectura repetida, no.
    const stamped = vote('30th', { stamp: '30th' }, 'review')
    expect(dominantSets([stamped, stamped, vote('30th-c')])).toEqual(['30th', '30th-c'])
    expect(dominantSets([thirty, thirty, vote('30th', { repeated: true })])).toEqual([])
  })
})
