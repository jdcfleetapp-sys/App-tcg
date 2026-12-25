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
    // 5/25 existe en Celebrations, pero esta hoja ya inventó ese total: sin PS ni ataque que lo respalden va al 30.º.
    for (const index of [0, 2, 3]) expect(result[index]!.match.selected?.setId).toBe('30th')
    expect(result.every((card) => card.match.confidence === 'review')).toBe(true)
    expect(result[3]!.match.candidates.slice(0, 6).every((hit) => hit.setId === '30th')).toBe(true)
    // Con los PS y el ataque de la de Celebrations, se queda ahí.
    const real = await settled(reads.map((item, index) => (index === 3 ? { ...item, hp: 60, firstAttack: 'Roer' } : item)))
    expect(real[3]!.match.selected?.id).toBe('cel25-5')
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

  it('hoja mixta: la mayoría de Dominio Delta no se lleva a las que son de otro set', async () => {
    const delta = (name: string, hp: number, firstAttack: string | null) => read(name, { hp, firstAttack, borderColor: 'silver', cardMechanic: 'standard', artStyle: 'standard', language: 'EN' })
    const result = await settled([
      delta('Combee', 50, 'Fade Out'), delta('Arcanine', 150, 'Fervent Fang'), delta('Heatmor', 110, 'Destructive Flame'),
      delta('Zarude', 130, 'Corkscrew Punch'), delta('Mantine', 110, 'Make Waves'),
      // Un Eevee de borde amarillo, otro con PS que no son los de me06, un Ditto que no existe ahí y uno con número real.
      read('Eevee', { borderColor: 'yellow', cardMechanic: 'standard', artStyle: 'standard' }),
      read('Eevee', { hp: 50, borderColor: null }),
      read('Ditto', { hp: 60, firstAttack: 'Splup', language: 'EN' }),
      read('Kyogre', { number: '36', totalInSet: 159 }),
      // Y uno ambiguo de verdad: ese sí toma el set de la hoja, por revisar.
      delta('Eevee', 70, null),
    ])
    expect(result.slice(0, 5).every((card) => card.match.selected?.setId === 'me06')).toBe(true)
    expect(result.slice(5, 9).map((card) => card.match.selected?.setId)).not.toContain('me06')
    expect(`${result[9]!.match.selected?.id} ${result[9]!.match.confidence}`).toBe('me06-078 review')
  })

  const me06 = (name: string, hp: number, firstAttack: string | null, patch: Partial<ScanRead> = {}) =>
    read(name, { hp, firstAttack, cardMechanic: 'standard', artStyle: 'standard', language: 'EN', ...patch })
  const five = [
    me06('Masquerain', 110, 'Frightening Pattern', { borderColor: 'silver' }),
    me06('Cacnea', 70, 'Knock Away', { borderColor: 'silver' }),
    me06('Cacturne', 130, 'Linear Attack', { borderColor: 'silver' }),
    me06('Vespiquen', 120, 'Pierce', { borderColor: 'silver' }),
    me06('Virizion', 120, 'Double Draw', { borderColor: 'silver' }),
  ]

  it('hoja real: con las ocho leídas de borde amarillo, Heracross, Surskit y Combee siguen siendo de Dominio Delta', async () => {
    const wrong = (number: string) => ({ number, totalInSet: 102, setCode: 'DLR', borderColor: 'yellow' as const })
    const result = await settled([
      me06('Heracross', 130, 'Spike Draw', wrong('1')), me06('Surskit', 50, 'Multiply', wrong('2')), me06('Masquerain', 110, 'Frightening Pattern', wrong('3')),
      me06('Cacnea', 70, 'Knock Away', wrong('4')), me06('Cacturne', 130, 'Linear Attack', wrong('5')), me06('Combee', 50, 'Fade Out', wrong('6')),
      me06('Vespiquen', 120, 'Pierce', wrong('7')), me06('Virizion', 120, 'Double Draw', wrong('9')),
    ])
    expect(result.map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual(
      ['001', '002', '003', '004', '005', '006', '007', '009'].map((id) => `me06-${id} review`),
    )
  })

  it('sin número, ataque ni borde legibles, las de Planta toman el set de la hoja y piden revisar', async () => {
    const result = await settled([...five, me06('Heracross', 130, null), me06('Surskit', 50, null), me06('Combee', 50, null)])
    expect(result.slice(5).map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual(['me06-001 review', 'me06-002 review', 'me06-006 review'])
  })

  it('carpeta mixta: el borde amarillo con su número completo conserva su set sin alerta', async () => {
    const result = await settled([
      ...five,
      me06('Heracross', 120, 'Horn Attack', { number: '6', totalInSet: 198, borderColor: 'yellow' }),
      me06('Combee', 50, 'Honey Courier', { number: '11', totalInSet: 189, borderColor: 'yellow' }),
      // Es de otro set por su texto, pero sin denominador nunca pasa en silencio.
      me06('Surskit', 50, 'Agility', { borderColor: 'yellow' }),
    ])
    expect(result.slice(5).map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual(['swsh6-6 high', 'swsh10-011 high', 'swsh2-10 review'])
  })

  it('una carta de borde amarillo sin denominador ni borde visto pide revisar en cualquier página', async () => {
    const [alone, seen] = await settled([me06('Surskit', 50, 'Agility'), me06('Heracross', 130, 'Push Down', { borderColor: 'yellow' })])
    expect(`${alone!.match.selected?.id} ${alone!.match.confidence}`).toBe('swsh2-10 review')
    expect(`${seen!.match.selected?.id} ${seen!.match.confidence}`).toBe('swsh2-6 high')
  })

  it('entre sets modernos: el Cacturne de la hoja no pasa como el de Escarlata y Púrpura', async () => {
    const [unread, invented, real] = (
      await settled([
        ...five.filter((card) => card.name !== 'Cacturne'),
        // Solo nombre y PS: coincide con las dos.
        me06('Cacturne', 130, null, { borderColor: 'silver' }),
        // Lectura real: ese número existe, pero el ataque es de la 5/141.
        me06('Cacturne', 130, 'Linear Attack', { number: '6', totalInSet: 198, setCode: 'SVI', borderColor: 'silver' }),
        // Carpeta mixta: número completo y su propio ataque.
        me06('Cacturne', 130, 'Spike Shot', { number: '6', totalInSet: 258, borderColor: 'silver' }),
      ])
    ).slice(4)
    expect(`${unread!.match.selected?.id} ${unread!.match.confidence}`).toBe('me06-005 review')
    expect(`${invented!.match.selected?.id} ${invented!.match.confidence}`).toBe('me06-005 review')
    expect(`${real!.match.selected?.id} ${real!.match.confidence}`).toBe('sv01-006 high')
  })

  it('una carta moderna de otro set sin su denominador pide revisar y muestra al lado la de la hoja', async () => {
    const result = await settled([...five.filter((card) => card.name !== 'Cacturne'), me06('Cacturne', 130, 'Spike Shot', { borderColor: 'silver' })])
    const { match, before } = result.at(-1)!
    expect(`${before.selected?.id} ${before.confidence}`).toBe('sv01-006 high')
    expect(`${match.selected?.id} ${match.confidence}`).toBe('sv01-006 review')
    expect([...new Set(match.candidates.map((hit) => hit.id))].slice(0, 2)).toEqual(['sv01-006', 'me06-005'])
  })

  it('Gholdengo con un número inventado que existe en Brecha Paradójica sigue siendo del 30.º', async () => {
    const fake = { number: '252', totalInSet: 182, setCode: 'SV4', borderColor: 'silver' as const, cardMechanic: 'ex' as const, artStyle: 'illustration' as const }
    const [stamped, bare, genuine] = (
      await settled([
        ...confirmed,
        read('Gholdengo ex', { hp: 260, firstAttack: 'Celebrar', stamp: '30th', ...fake }),
        read('Gholdengo ex', { hp: 260, firstAttack: 'Celebrar', ...fake }),
        read('Gholdengo ex', { hp: 260, firstAttack: 'Fiebre Dorada', ...fake }),
      ])
    ).slice(4)
    for (const card of [stamped, bare]) {
      expect(`${card!.match.selected?.id} ${card!.match.confidence}`).toBe('30th-142 review')
      expect(card!.match.candidates.map((hit) => hit.id)).toContain('sv04-252')
    }
    expect(`${genuine!.match.selected?.id} ${genuine!.match.confidence}`).toBe('sv04-252 high')
  })

  it('hoja real de Full Arts del 30.º: Gholdengo leído como ex y las dos Mew ex van primero', async () => {
    const hit = (name: string, hp: number, firstAttack: string, number: string, totalInSet: number, stamp: ScanRead['stamp'] = '30th') =>
      read(name, { hp, firstAttack, number, totalInSet, stamp, borderColor: 'silver', cardMechanic: 'ex', artStyle: 'illustration' })
    const mew = hit('Mew ex', 160, 'Memory Helix', '205', 165)
    const result = await settled([hit('Greninja ex', 300, 'Cuchillada Sigilosa', '42', 191), hit('Gholdengo ex', 260, 'Celebrar', '252', 191), mew, { ...mew, artStyle: 'full_art' }])
    const ids = result.map((card) => [card.match.selected?.id, ...card.match.candidates.map((item) => item.id)])
    expect(ids[0]![0]).toBe('30th-148')
    expect(new Set(ids[1]!).values().take(2).toArray()).toEqual(['30th-142', '30th-108'])
    expect(new Set(ids[2]!).values().take(2).toArray()).toEqual(['30th-152', '30th-158'])
    expect(new Set(ids[3]!).values().take(2).toArray()).toEqual(['30th-158', '30th-152'])
    expect(result.every((card) => card.match.confidence === 'review')).toBe(true)
  })

  it('aciertos exactos en Página salen sin alerta', async () => {
    const result = await settled([
      read('Heracross', { number: '1', totalInSet: 103 }), read('Surskit', { number: '2', totalInSet: 103 }),
      read('Purrloin', { number: '64', totalInSet: 103 }), read('Eevee', { number: '78', totalInSet: 103 }),
    ])
    expect(result.map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual(['me06-001 high', 'me06-002 high', 'me06-064 high', 'me06-078 high'])
  })

  it('sin rasgos ni sello, el set que tiene a todos los Pokémon de la hoja sirve de desempate', async () => {
    const invented = (name: string, number: string, totalInSet: number) => read(name, { number, totalInSet, language: 'EN' })
    const result = await settled([invented('Purrloin', '67', 193), invented('Zorua', '69', 193), invented('Zarude', '22', 193), invented('Druddigon', '91', 193), invented('Inkay', '65', 193)])
    expect(result.map((card) => `${card.match.selected?.id} ${card.match.confidence}`)).toEqual(['me06-064 review', 'me06-066 review', 'me06-071 review', 'me06-072 review', 'me06-068 review'])
  })
})
