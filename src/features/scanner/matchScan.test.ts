import { describe, expect, it } from 'vitest'
import { getSetCards } from '../../services/sets'
import { codeScore, decideMatch, matchScan, readStamp, totalScore, type ScanRead } from './matchScan'

const CLASSIC_30TH: { id: string; name: string; number: string; total: number }[] = [
  { id: '30th-c-014', name: 'Pikachu', number: '58', total: 102 },
  { id: '30th-c-001', name: 'Charizard', number: '4', total: 102 },
  { id: '30th-c-005', name: 'Misty', number: '18', total: 132 },
  { id: '30th-c-015', name: "Erika's Jigglypuff", number: '69', total: 132 },
  { id: '30th-c-007', name: 'Sneasel', number: '25', total: 111 },
  { id: '30th-c-024', name: 'Shining Celebi', number: '106', total: 105 },
  { id: '30th-c-029', name: 'Lugia', number: '149', total: 147 },
  { id: '30th-c-002', name: 'Delcatty', number: '5', total: 109 },
  { id: '30th-c-006', name: 'Dark Tyranitar', number: '19', total: 109 },
  { id: '30th-c-025', name: 'Scizor ex', number: '108', total: 115 },
  { id: '30th-c-003', name: 'Metagross δ', number: '11', total: 113 },
  { id: '30th-c-022', name: 'Palkia LV.X', number: '106', total: 106 },
  { id: '30th-c-010', name: 'Uxie', number: '43', total: 146 },
  { id: '30th-c-011', name: 'Crobat G', number: '47', total: 127 },
  { id: '30th-c-018', name: 'Gengar Prime', number: '94', total: 102 },
  { id: '30th-c-019', name: 'Darkrai & Cresselia LEGEND', number: '99', total: 102 },
  { id: '30th-c-020', name: 'Darkrai & Cresselia LEGEND', number: '100', total: 102 },
  { id: '30th-c-021', name: 'N', number: '101', total: 101 },
  { id: '30th-c-016', name: 'Rayquaza-EX', number: '85', total: 124 },
  { id: '30th-c-004', name: 'Genesect-EX', number: '11', total: 101 },
  { id: '30th-c-023', name: 'M Gardevoir-EX', number: '106', total: 160 },
  { id: '30th-c-009', name: 'Greninja BREAK', number: '41', total: 122 },
  { id: '30th-c-017', name: 'Solgaleo-GX', number: '89', total: 149 },
  { id: '30th-c-013', name: 'Buzzwole-GX', number: '57', total: 111 },
  { id: '30th-c-008', name: 'Pikachu & Zekrom-GX', number: '33', total: 181 },
  { id: '30th-c-028', name: 'Zacian V', number: '138', total: 202 },
  { id: '30th-c-012', name: 'Raikou', number: '50', total: 185 },
  { id: '30th-c-026', name: 'Mew VMAX', number: '114', total: 264 },
  { id: '30th-c-027', name: 'Arceus VSTAR', number: '123', total: 172 },
  { id: '30th-c-030', name: 'Magikarp', number: '203', total: 193 },
]

function read(card: (typeof CLASSIC_30TH)[number], stamp: ScanRead['stamp']): ScanRead {
  return {
    game: 'pokemon',
    name: card.name,
    number: card.number,
    totalInSet: card.total,
    setCode: null,
    hp: null,
    firstAttack: null,
    visualRarity: null,
    stamp,
    language: 'EN',
    nameJa: null,
    remaining: null,
    unlimited: true,
  }
}

function bulbasaur(printed: Partial<ScanRead>): ScanRead {
  return { ...read({ id: '', name: 'Bulbasaur', number: '1', total: 165 }, null), totalInSet: null, ...printed }
}

describe('matchScan con reimpresión de aniversario', () => {
  it('elige la expansión por el total impreso', async () => {
    const mew = await matchScan(bulbasaur({ totalInSet: 165 }))
    expect(mew.selected?.id).toBe('sv03.5-001')
    // Nombre, número y denominador apuntan a una sola carta: ya no pide revisar.
    expect(mew.confidence).toBe('high')
    const mega = await matchScan(bulbasaur({ totalInSet: 132 }))
    expect(mega.selected?.id).toBe('me01-001')
  })

  it('elige la expansión por el código, aunque venga con el idioma o el total esté mal leído', async () => {
    for (const printed of [{ setCode: 'MEW' }, { setCode: 'MEWEN' }, { setCode: 'MEW', totalInSet: 999 }]) {
      const match = await matchScan(bulbasaur(printed))
      expect(match.selected?.id, JSON.stringify(printed)).toBe('sv03.5-001')
    }
  })

  it('sin total ni código, o si ninguno coincide, sigue proponiendo una carta para revisar', async () => {
    for (const printed of [{}, { setCode: 'ZZZ', totalInSet: 999 }]) {
      const match = await matchScan(bulbasaur(printed))
      expect(match.selected, JSON.stringify(printed)).not.toBeNull()
      expect(match.confidence).toBe('review')
      expect(match.candidates.some((hit) => hit.id === 'sv03.5-001')).toBe(true)
    }
  })

  it('el denominador pesa más que el código si se contradicen', async () => {
    const match = await matchScan(bulbasaur({ setCode: 'MEW', totalInSet: 132 }))
    expect(match.selected?.id).toBe('me01-001')
  })

  it('una carta de Celebrations con su total 25 no cae en otra expansión', async () => {
    const match = await matchScan(read({ id: '', name: 'Pikachu', number: '5', total: 25 }, null))
    expect(match.selected?.id).toBe('cel25-5')
  })
})

describe('puntaje de la expansión impresa', () => {
  const scan = (number: string, totalInSet: number | null) => ({ number, totalInSet })

  it('conteo oficial, luego total con secretas, y penaliza el que contradice', () => {
    const official = totalScore(scan('199', 165), 'sv03.5', 165, 207)
    const full = totalScore(scan('199', 207), 'sv03.5', 165, 207)
    const wrong = totalScore(scan('1', 165), 'me01', 132, 188)
    expect(official).toBeGreaterThan(full)
    expect(full).toBeGreaterThan(0)
    expect(wrong + codeScore('MEG', 'me01', 'MEG')).toBeLessThan(0)
  })

  it('no penaliza sin denominador, con número de letras, sin datos del set ni en reimpresiones clásicas', () => {
    expect(totalScore(scan('27', null), 'svp', 225, 226)).toBe(0)
    expect(totalScore(scan('TG01', 30), 'swsh9', 172, 186)).toBe(0)
    expect(totalScore(scan('1', 165), 'nuevo', null, null)).toBe(0)
    expect(totalScore(scan('4', 102), 'cel25cc', 25, 25)).toBe(0)
  })

  it('reconoce el código por abreviatura, id o nombre', () => {
    expect(codeScore('MEW', 'sv03.5', 'MEW')).toBeGreaterThan(0)
    expect(codeScore('BRS', 'swsh9tg', 'BRS:TG')).toBeGreaterThan(0)
    expect(codeScore('SWSH', 'swshp', null)).toBeGreaterThan(0)
    expect(codeScore('151', 'sv03.5', null, ['151'])).toBeGreaterThan(0)
    expect(codeScore('MEW', 'me01', 'MEG')).toBe(0)
  })
})

describe('matchScan con el mismo número en varias expansiones', () => {
  const scan = (name: string, number: string, printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name, number, total: 0 }, null),
    totalInSet: null,
    ...printed,
  })

  it('una secreta con numerador mayor que el denominador', async () => {
    const match = await matchScan(scan('Charizard ex', '199', { totalInSet: 165 }))
    expect(match.selected?.id).toBe('sv03.5-199')
  })

  it('Charizard 4 en Base Set y Base Set 2', async () => {
    const base = await matchScan(scan('Charizard', '4', { totalInSet: 102 }))
    expect(base.selected?.id).toBe('base1-4')
    const second = await matchScan(scan('Charizard', '4', { totalInSet: 130 }))
    expect(second.selected?.id).toBe('base4-4')
  })

  it('promos sin denominador', async () => {
    const sv = await matchScan(scan('Pikachu', '27', { setCode: 'SVP' }))
    expect(sv.selected?.id).toBe('svp-027')
    const swsh = await matchScan(scan('Pikachu', 'SWSH020', {}))
    expect(swsh.selected?.id).toBe('swshp-SWSH020')
  })

  it('una japonesa se sigue resolviendo por su código', async () => {
    const match = await matchScan(
      scan('Bulbasaur', '1', { setCode: 'SV2a', totalInSet: 165, language: 'JP', nameJa: 'フシギダネ' }),
    )
    expect(match.selected?.id.toLowerCase()).toBe('ja:sv2a-001')
    expect(match.confidence).toBe('high')
  })
})

describe('matchScan con sello de aniversario', () => {
  const scan = (name: string, printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name, number: '', total: 0 }, '30th'),
    number: null,
    totalInSet: null,
    ...printed,
  })

  it.each([
    ['Exeggcute', '1', '30th-001', 'sv08-002'],
    ['Cherubi', '6', '30th-006', 'swsh5-7'],
  ])('%s sale de Celebración 30.° y no de una expansión regular', async (name, number, expected, regular) => {
    const printed: Partial<ScanRead>[] = [
      { number, totalInSet: 161 },
      { number, totalInSet: 128 },
      { number },
      {},
      // Lecturas malas: la carta regular que salía en las pruebas reales, y el sello leído como 25.
      { number: regular.split('-')[1]!.replace(/^0+/, '') },
      { stamp: '25th' },
      { number, totalInSet: 161, stamp: '25th' },
      { number, totalInSet: 161, stamp: '30th-c' },
    ]
    for (const item of printed) {
      const match = await matchScan(scan(name, item))
      expect(match.selected?.id, JSON.stringify(item)).toBe(expected)
      expect(match.candidates.some((hit) => hit.id === regular), JSON.stringify(item)).toBe(true)
    }
    expect((await matchScan(scan(name, { number, totalInSet: 161 }))).confidence).toBe('high')
    expect((await matchScan(scan(name, { stamp: '25th' }))).confidence).toBe('review')
  })

  it('Pikachu 23/161 y 25/161 no caen en la Colección Clásica, aunque el sello venga como 30th-c', async () => {
    for (const stamp of ['30th', '30th-c'] as const) {
      for (const number of ['23', '25']) {
        for (const totalInSet of [161, 128, null]) {
          const match = await matchScan(scan('Pikachu', { number, totalInSet, stamp, hp: 70 }))
          expect(match.selected?.id, `${stamp} ${number}/${totalInSet}`).toBe(`30th-0${number}`)
          expect(match.candidates.some((hit) => hit.id === '30th-c-014')).toBe(true)
        }
      }
    }
  })

  it('Pikachu 14/30, o con el 58/102 que lleva impreso, es el de la Colección Clásica', async () => {
    for (const stamp of ['30th', '30th-c'] as const) {
      for (const printed of [{ number: '14', totalInSet: 30 }, { number: '58', totalInSet: 102 }]) {
        const match = await matchScan(scan('Pikachu', { ...printed, stamp, hp: 40 }))
        expect(match.selected?.id, `${stamp} ${printed.number}`).toBe('30th-c-014')
        expect(match.confidence).toBe('high')
      }
    }
  })

  it('sin número legible, los PS separan el Pikachu moderno del clásico', async () => {
    const classic = await matchScan(scan('Pikachu', { hp: 40, firstAttack: 'Gnaw' }))
    expect(classic.selected?.id).toBe('30th-c-014')
    const modern = await matchScan(scan('Pikachu', { hp: 70, firstAttack: 'Spark', stamp: '30th-c' }))
    // Cada Pikachu del 30.º tiene su propio ataque: PS 70 y Spark solo son de la 25.
    expect(`${modern.selected?.id} ${modern.confidence}`).toBe('30th-025 high')
    const unread = await matchScan(scan('Pikachu', { hp: 70, stamp: '30th-c' }))
    expect(`${unread.selected?.setId} ${unread.confidence}`).toBe('30th review')
  })

  it('Pikachu 5/25 de Celebrations sigue saliendo con su sello, aunque se lea 30', async () => {
    for (const stamp of ['25th', '30th'] as const) {
      const match = await matchScan(scan('Pikachu', { number: '5', totalInSet: 25, stamp }))
      expect(match.selected?.id).toBe('cel25-5')
    }
  })
})

describe('cuándo pedir Revisar', () => {
  const scan = (name: string, printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name, number: '', total: 0 }, null),
    number: null,
    totalInSet: null,
    ...printed,
  })
  const confidence = async (name: string, printed: Partial<ScanRead>) => {
    const match = await matchScan(scan(name, printed))
    return `${match.selected?.id} ${match.confidence}`
  }

  it('no lo pide si nombre, número y set coinciden sin contradicciones', async () => {
    expect(await confidence('Charizard ex', { number: '199', totalInSet: 165 })).toBe('sv03.5-199 high')
    expect(await confidence('Bulbasaur', { number: '1', setCode: 'MEW' })).toBe('sv03.5-001 high')
    expect(await confidence('Pikachu', { number: 'SWSH020' })).toBe('swshp-SWSH020 high')
    expect(await confidence('Eevee', { number: '116', totalInSet: 161, stamp: '30th' })).toBe('30th-116 high')
    expect(await confidence('Pikachu', { number: '23', totalInSet: 128 })).toBe('30th-023 high')
    expect(await confidence('Charizard', { number: '4', totalInSet: 102, stamp: '25th-c' })).toBe('cel25cc-CC002 high')
  })

  it('113 a 116 del 30.º se confirman con /161 o /128, aunque Gemini dude de su lectura', async () => {
    const names = { 113: 'Meowth', 114: 'Kangaskhan', 115: 'Ditto', 116: 'Eevee' }
    await Promise.all(
      Object.entries(names).flatMap(([number, name]) =>
        [161, 128].flatMap((totalInSet) =>
          [null, '30th' as const].map(async (stamp) => {
            expect(await confidence(name, { number, totalInSet, stamp, unsure: true })).toBe(`30th-${number} high`)
          }),
        ),
      ),
    )
    // Meowth no está en la Colección Clásica: un `30th-c` mal leído no deja duda.
    expect(await confidence('Meowth', { number: '113', totalInSet: 161, stamp: '30th-c' })).toBe('30th-113 high')
  })

  it('lo pide con cualquier duda real', async () => {
    const doubts: [string, Partial<ScanRead>][] = [
      ['número ilegible', {}],
      ['número ilegible con sello', { stamp: '30th' }],
      ['baja confianza de Gemini, sin denominador que la respalde', { number: '199', setCode: 'MEW', unsure: true }],
      ['datos repetidos de otra carta de la foto', { number: '199', totalInSet: 165, unsure: true, repeated: true }],
      ['se ve un sello que no se distingue', { number: '199', totalInSet: 165, stampUnsure: true }],
      ['denominador de otra expansión', { number: '199', totalInSet: 999 }],
      ['total y código de expansiones distintas', { number: '4', totalInSet: 165, setCode: 'OBF' }],
    ]
    for (const [reason, printed] of doubts) {
      expect((await matchScan(scan('Charizard ex', printed))).confidence, reason).toBe('review')
    }
    // Base Set y su reimpresión llevan el mismo 4/102.
    expect(await confidence('Charizard', { number: '4', totalInSet: 102 })).toBe('base1-4 review')
    expect(await confidence('Pikachu', { number: '23', totalInSet: 161, stamp: '30th-c' })).toBe('30th-023 review')
    expect(await confidence('Pikachu', { totalInSet: 161, stamp: '30th' })).toMatch(/^30th-\d+ review$/)
  })

  it('un nombre que no es el de la carta queda por revisar', async () => {
    const [mew] = (await matchScan(scan('Charizard ex', { number: '199', totalInSet: 165 }))).candidates
    const match = await decideMatch(scan('Blastoise ex', { number: '199', totalInSet: 165 }), { numbered: [mew!], byName: [] })
    expect(match.selected?.id).toBe('sv03.5-199')
    expect(match.confidence).toBe('review')
  })
})

describe('Mew ex con sello 30th', () => {
  const mew = (printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name: 'Mew ex', number: '205', total: 207 }, '30th'),
    ...printed,
  })

  it('ninguna carta de 151 le gana al sello, aunque el número leído sea 205/207', async () => {
    for (const printed of [{}, { totalInSet: 165 }, { totalInSet: null }, { hp: 180, setCode: 'MEW' }, { stamp: '30th-c' as const }]) {
      const match = await matchScan(mew(printed))
      const ids = match.candidates.map((hit) => hit.id)
      expect(match.selected?.setId, JSON.stringify(printed)).toBe('30th')
      expect(match.confidence).toBe('review')
      expect(ids).toContain('sv03.5-205')
      // Las otras Mew ex del 30.º quedan antes que cualquier regular.
      for (const id of ['30th-066', '30th-152', '30th-158']) expect(ids.indexOf(id), id).toBeLessThan(ids.indexOf('sv03.5-205'))
    }
  })

  it('con su número, 158/161 sale confirmada', async () => {
    const match = await matchScan(mew({ number: '158', totalInSet: 161 }))
    expect(`${match.selected?.id} ${match.confidence}`).toBe('30th-158 high')
  })
})

describe('Celebrations Classic', () => {
  const charizard = (printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name: 'Charizard', number: '', total: 0 }, null),
    number: null,
    totalInSet: null,
    ...printed,
  })

  it('un Charizard sin número ni sello clásico no sale como CC002', async () => {
    for (const printed of [{}, { hp: 330 }, { stamp: '25th' as const }, { stamp: '25th' as const, hp: 330 }]) {
      const match = await matchScan(charizard(printed))
      expect(match.selected?.setId, JSON.stringify(printed)).not.toMatch(/^(cel25|30th-c)/)
      expect(match.confidence).toBe('review')
      expect(match.candidates.some((hit) => hit.id === 'cel25cc-CC002')).toBe(true)
    }
  })

  it('una moderna con su número y total gana a un sello mal visto', async () => {
    const match = await matchScan({ ...charizard({ number: '199', totalInSet: 165, stamp: '25th-c' }), name: 'Charizard ex' })
    expect(match.selected?.id).toBe('sv03.5-199')
    expect(match.confidence).toBe('review')
  })

  it('sale como primera opción con su sello clásico o con sus PS', async () => {
    expect((await matchScan(charizard({ stamp: '25th-c' }))).selected?.id).toBe('cel25cc-CC002')
    expect((await matchScan(charizard({ stamp: '25th', hp: 120 }))).selected?.id).toBe('cel25cc-CC002')
  })

  it('las 25 cartas traen imagen, cada una la suya', async () => {
    const { cards } = await getSetCards('cel25cc')
    expect(cards).toHaveLength(25)
    expect(cards.filter((card) => !card.imageMarket).map((card) => card.localId)).toEqual([])
    expect(new Set(cards.map((card) => card.imageMarket)).size).toBe(25)
  })

  it('el escáner muestra la imagen en la coincidencia y en las alternativas', async () => {
    const match = await matchScan(charizard({ number: '4', totalInSet: 102, stamp: '25th-c' }))
    expect(match.selected?.imageUrl).toContain('product/250320')
    expect(match.candidates.filter((hit) => !hit.imageUrl && !hit.imageMarket).map((hit) => hit.id)).toEqual([])
  })
})

describe('sello leído', () => {
  it('los dígitos deciden el año y el sello, si es la Colección Clásica', () => {
    expect(readStamp('30', '30th', 'high')).toBe('30th')
    expect(readStamp('30', '30th-c', 'high')).toBe('30th-c')
    expect(readStamp('30', '25th', 'high')).toBe('30th')
    expect(readStamp('25', '25th-c', 'high')).toBe('25th-c')
    expect(readStamp(null, '30th-c', 'high')).toBe('30th-c')
    expect(readStamp(null, '30th', 'low')).toBeNull()
    expect(readStamp(null, '1st_edition', 'high')).toBe('1st_edition')
    expect(readStamp(null, null, null)).toBeNull()
  })
})

describe('matchScan 30th Classic Collection', () => {
  it('elige la carta de 30th-c para las 30 reimpresiones cuando el sello es 30th', async () => {
    for (const card of CLASSIC_30TH) {
      const match = await matchScan(read(card, '30th'))
      expect(match.selected?.id, card.name).toBe(card.id)
      if (card.id === '30th-c-019') expect(match.candidates[1]?.id).toBe('30th-c-020')
      if (card.id === '30th-c-020') expect(match.candidates[1]?.id).toBe('30th-c-019')
    }
  })

  it('deja la versión de 30th-c en alternativos cuando el sello no se lee', async () => {
    for (const card of CLASSIC_30TH) {
      const match = await matchScan(read(card, null))
      expect(match.candidates.some((hit) => hit.id === card.id), card.name).toBe(true)
      if (card.id === '30th-c-001') expect(match.selected?.id).toBe('base1-4')
    }
  })

  it('si Charizard sale con sello 30th, Celebrations y Base Set quedan en alternativos', async () => {
    const charizard = CLASSIC_30TH.find((card) => card.id === '30th-c-001')
    expect(charizard).toBeTruthy()
    const match = await matchScan(read(charizard!, '30th'))
    expect(match.selected?.id).toBe('30th-c-001')
    expect(match.candidates.some((hit) => hit.id === 'cel25cc-CC002')).toBe(true)
    expect(match.candidates.some((hit) => hit.id === 'base1-4')).toBe(true)
  })
})

describe('rasgos visuales de cada carta', () => {
  const scan = (name: string, printed: Partial<ScanRead>): ScanRead => ({
    ...read({ id: '', name, number: '', total: 0 }, null), number: null, totalInSet: null, ...printed,
  })
  const result = async (name: string, printed: Partial<ScanRead>) => {
    const match = await matchScan(scan(name, printed))
    return `${match.selected?.id} ${match.confidence}`
  }

  it('hoja real de Dominio Delta: un número inventado no lleva la carta a un set de borde amarillo', async () => {
    const silver = { borderColor: 'silver', cardMechanic: 'standard', artStyle: 'standard' } as const
    // Antes salían bw5-69, xy7-9, sm10-22, bw8-23, bw3-13 y swsh4-22.
    expect(await result('Combee', { ...silver, number: '9', totalInSet: 197, setCode: 'OBF', hp: 50, firstAttack: 'Fade Out' })).toBe('me06-006 high')
    expect(await result('Arcanine', { ...silver, number: '22', totalInSet: 197, setCode: 'OBF', hp: 150, firstAttack: 'Fervent Fang' })).toBe('me06-019 high')
    expect(await result('Heatmor', { ...silver, number: '23', totalInSet: 197, setCode: 'OBF', hp: 110, firstAttack: 'Destructive Flame' })).toBe('me06-024 high')
    expect(await result('Virizion', { ...silver, number: '13', totalInSet: 198, setCode: 'SVI', hp: 120, firstAttack: 'Double Draw' })).toBe('me06-009 high')
    expect(await result('Zarude', { ...silver, number: '22', totalInSet: 193, hp: 130, firstAttack: 'Corkscrew Punch' })).toBe('me06-071 high')
    expect(await result('Zorua', { ...silver, number: '69', totalInSet: 193, hp: 70, firstAttack: 'Stampede' })).toMatch(/^me06-066 /)
    // Solo con el borde, ninguna cae en 2011-2022.
    for (const name of ['Zorua', 'Combee', 'Arcanine', 'Heatmor']) {
      expect((await matchScan(scan(name, { borderColor: 'silver', number: '22', totalInSet: 197 }))).selected?.setId, name).toMatch(/^(sv|me)/)
    }
  })

  it('un borde amarillo tampoco cae en un set moderno, y un número real manda sobre el borde', async () => {
    expect((await matchScan(scan('Arcanine', { borderColor: 'yellow', artStyle: 'standard' }))).selected?.setId).not.toMatch(/^(sv|me)/)
    expect(await result('Bulbasaur', { number: '1', totalInSet: 165, borderColor: 'yellow', artStyle: 'standard' })).toBe('sv03.5-001 review')
  })

  it('la mecánica separa Zarude de Zarude V', async () => {
    expect((await matchScan(scan('Zarude', { cardMechanic: 'standard', number: '22', totalInSet: 193 }))).selected?.nameEn).toBe('Zarude')
    expect((await matchScan(scan('Zarude', { cardMechanic: 'V' }))).selected?.nameEn).toBe('Zarude V')
    expect((await matchScan(scan('Mew', { cardMechanic: 'standard', borderColor: 'silver' }))).selected?.nameEn).toBe('Mew')
  })

  it('el arte separa la regular de la Full Art; sin número, la especial pide revisar', async () => {
    const malamar = { number: '66', totalInSet: 193, hp: 320, firstAttack: 'Psychic Marionette', borderColor: 'silver', cardMechanic: 'Mega' } as const
    expect(await result('Mega Malamar EX', { ...malamar, artStyle: 'standard' })).toBe('me06-069 high')
    expect(await result('Mega Malamar ex', { ...malamar, artStyle: 'full_art' })).toBe('me06-123 review')
    expect(await result('Mega Malamar ex', { ...malamar, artStyle: null })).toMatch(/ review$/)
    // Con su número real no hay duda, salvo que el arte lo contradiga.
    expect(await result('Mega Malamar ex', { ...malamar, number: '123', totalInSet: 103, artStyle: 'full_art' })).toBe('me06-123 high')
    expect(await result('Mega Malamar ex', { ...malamar, number: '123', totalInSet: 103, artStyle: 'standard' })).toBe('me06-123 review')
    const stamped = { stamp: '30th', borderColor: null, cardMechanic: 'ex' } as const
    expect(await result('Mew ex', { ...stamped, hp: 160, artStyle: 'full_art' })).toBe('30th-158 review')
    expect(await result('Mew ex', { ...stamped, hp: 160, artStyle: 'standard' })).toMatch(/^30th-066 /)
    expect(await result('Greninja ex', { ...stamped, hp: 300, number: '148', totalInSet: 128, artStyle: 'illustration' })).toBe('30th-148 high')
    expect(await result('Greninja ex', { ...stamped, hp: 300, artStyle: 'standard' })).toMatch(/^30th-021 /)
  })

  it('nueve Dittos: cada uno por sus PS y su ataque, sin número', async () => {
    expect(await result('Ditto', { hp: 60, firstAttack: 'Splup', borderColor: 'silver', artStyle: 'standard' })).toMatch(/^sv03\.5-132 /)
    expect(await result('Ditto', { hp: 70, firstAttack: 'Transformación Sorprendente', language: 'ES-LATAM', stamp: '30th' })).toBe('30th-115 high')
  })

  it('corrige una letra mal leída y no pierde los nombres con guion', async () => {
    expect(await result('Vespiqueen', { hp: 120, firstAttack: 'Pierce', borderColor: 'silver' })).toBe('me06-007 high')
    expect((await matchScan(scan('Jangmo-o', {}))).selected?.nameEn).toBe('Jangmo-o')
  })

  it('un sello 25 mal leído no pide revisar si el número solo existe en el 30.º', async () => {
    expect(await result('Ditto', { number: '115', totalInSet: 128, setCode: 'CEL', stamp: '25th' })).toBe('30th-115 high')
  })

  it('TCG Pocket no se ofrece: son cartas digitales', async () => {
    const match = await matchScan(scan('Gholdengo', {}))
    expect(match.candidates.filter((hit) => /^[AB]\d/.test(hit.setId))).toEqual([])
  })
})
