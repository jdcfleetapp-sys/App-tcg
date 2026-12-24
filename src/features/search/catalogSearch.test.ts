import { describe, expect, it } from 'vitest'
import { getSetCards, marketSetName } from '../../services/sets'
import { getBilingualSets } from '../../services/tcgdex'
import { joinSuffix } from '../scanner/matchScan'
import { findPrintedCards } from './catalogSearch'

const ids = async (query: string) => (await findPrintedCards(query, await getBilingualSets(), 'ES-LATAM')).map((hit) => hit.id)

describe('buscar una carta como viene impresa', () => {
  it('por nombre, por número con denominador oficial o total, y por set', async () => {
    expect(await ids('Lunala')).toContain('30th-080')
    expect(await ids('80/128')).toContain('30th-080')
    expect(await ids('80/161')).toContain('30th-080')
    expect((await ids('Pikachu 23/128'))[0]).toBe('30th-023')
    expect(await ids('151 205')).toEqual(['sv03.5-205'])
    expect(await ids('Eevee TG11/TG30')).toContain('swsh9tg-TG11')
  })

  it('una terminación leída como número vuelve al nombre', () => {
    expect(joinSuffix('Mew', 'VMAX')).toEqual({ name: 'Mew VMAX', number: null })
    expect(joinSuffix('Mew ex', '205')).toEqual({ name: 'Mew ex', number: '205' })
  })
})

describe("fotos de McDonald's", () => {
  it('usa el nombre de TCGplayer', () => {
    expect(marketSetName("McDonald's Collection 2014")).toBe("McDonald's Promos 2014")
    expect(marketSetName("McDonald's Collection 2021")).toBe("McDonald's 25th Anniversary Promos")
    expect(marketSetName('30th Celebration')).toBe('30th Celebration')
  })

  it('todas las cartas de los 12 sets tienen foto', async () => {
    const sets = (await getBilingualSets()).filter((set) => set.nameEn.startsWith("McDonald's Collection"))
    expect(sets).toHaveLength(12)
    const missing = await Promise.all(sets.map(async (set) => (await getSetCards(set.id)).cards.filter((card) => !card.imageMarket).map((card) => card.id)))
    expect(missing.flat()).toEqual([])
  })
})
