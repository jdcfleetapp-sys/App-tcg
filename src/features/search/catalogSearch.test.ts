import { describe, expect, it } from 'vitest'
import { getSetCards, marketSetName } from '../../services/sets'
import { accentSpellings, getBilingualSets, searchCards } from '../../services/tcgdex'
import { joinSuffix } from '../scanner/matchScan'
import { exactNameFirst, findPrintedCards } from './catalogSearch'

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

  it('Base Set y número con ceros', async () => {
    const found = await findPrintedCards('4/102', await getBilingualSets(), 'ES-LATAM')
    expect(found.map((hit) => hit.id)).toContain('base1-4')
    expect(found.every((hit) => hit.numberLabel.endsWith('/102'))).toBe(true)
    expect(await ids('004/102')).toEqual(await ids('4/102'))
  })

  it('sin ceros a la izquierda encuentra la misma carta', async () => {
    expect(await ids('86/84')).toContain('me05-086')
    expect(await ids('86/84')).toEqual(await ids('086/084'))
    expect(await ids('12/84')).toContain('me05-012')
    expect((await ids('Armarouge 86/84'))[0]).toBe('me05-086')
  })

  it('un número que no es de esa carta deja ver las de ese nombre, primero las de ese total', async () => {
    const found = await ids('Armarouge 38/84')
    expect(found.slice(0, 2).sort()).toEqual(['me05-012', 'me05-086'])
    expect(await ids('Armaruje 86/84')).toContain('me05-086')
  })

  it('en inglés muestra el nombre y el set en inglés', async () => {
    const [hit] = await findPrintedCards('151 205', await getBilingualSets(), 'EN')
    expect(hit).toMatchObject({ name: 'Mew ex', setName: '151', numberLabel: '205/165' })
  })

  it('sin acentos encuentra lo mismo que con acentos', async () => {
    const plain = await ids('flabebe')
    expect(plain.length).toBeGreaterThan(5)
    expect(plain).toEqual(await ids('Flabébé'))
    expect(accentSpellings('flabebe')).toContain('flabébé')
    expect(accentSpellings('pokemon')).toContain('pokémon')
  })

  it('el número usa el total oficial, no el que suma las secretas', async () => {
    const hits = await searchCards('Charizard ex', 'sv03.5')
    expect(hits.map((hit) => hit.numberLabel).sort()).toEqual(['006/165', '183/165', '199/165'])
    const { cards } = await getSetCards('sv03.5')
    expect(cards[5]?.numberLabel).toBe('006/165')
  })

  it('en el escáner, el nombre exacto va primero', async () => {
    const sets = await getBilingualSets()
    const hits = exactNameFirst(await findPrintedCards('Charizard ex', sets, 'ES-LATAM'), 'Charizard ex', sets)
    const exact = hits.map((hit) => /^charizard[ -]ex$/i.test(hit.nameEn))
    expect(exact[0]).toBe(true)
    expect(exact.lastIndexOf(true)).toBe(exact.filter(Boolean).length - 1)
    expect(hits.some((hit) => /mega/i.test(hit.nameEn))).toBe(true)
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
