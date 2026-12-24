import { describe, expect, it } from 'vitest'
import { parseLine, parseList } from './parseList'

describe('parseLine', () => {
  const cases: [string, object][] = [
    ['2 Pikachu 173/210', { quantity: 2, name: 'Pikachu', number: '173', total: 210 }],
    ['Charizard ex - 151 - 199/165', { quantity: 1, name: 'Charizard ex', setName: '151', number: '199', total: 165 }],
    ['Umbreon VMAX 215/203 x1', { quantity: 1, name: 'Umbreon VMAX', number: '215', total: 203 }],
    ['1x Mewtwo 150/165', { quantity: 1, name: 'Mewtwo', number: '150', total: 165 }],
    ['• 3x Gengar (Lost Origin) TG06/TG30', { quantity: 3, name: 'Gengar', setName: 'Lost Origin', number: 'TG06', total: 30 }],
    ['12. Pikachu SWSH020', { quantity: 1, name: 'Pikachu', number: 'SWSH020', total: null }],
    ['Bulbasaur 001/165 (x4)', { quantity: 4, name: 'Bulbasaur', number: '1', total: 165 }],
    ['Charizard ex MEW 199', { name: 'Charizard ex', setCode: 'MEW', number: '199', total: null }],
    ['Bulbasaur SV2a 001/165', { name: 'Bulbasaur', setCode: 'SV2a', language: 'JP', number: '1' }],
    ['Pikachu reverse holo 25/165 LP EN', { name: 'Pikachu', variant: 'reverse-holofoil', condition: 'LP', language: 'EN', number: '25' }],
    ['Snorlax holo 11/64', { name: 'Snorlax', variant: 'holofoil', number: '11', total: 64 }],
    ['Umbreon VMAX 215/203 PSA 10', { name: 'Umbreon VMAX', gradingCompany: 'PSA', grade: '10', number: '215' }],
    ['Mew 025', { name: 'Mew', number: '25', total: null }],
    ['Pikachu', { name: 'Pikachu', number: null, quantity: 1 }],
    ["Farfetch’d 83/165", { name: "Farfetch'd", number: '83' }],
  ]
  for (const [line, expected] of cases) {
    it(line, () => {
      const row = parseLine(line)
      expect(row).toMatchObject({ ...expected, source: line, notes: [], problem: null })
    })
  }

  it('un monto en pesos no se confunde con el número ni se toma como costo', () => {
    const row = parseLine('Mewtwo 150/165 $250')
    expect(row).toMatchObject({ name: 'Mewtwo', number: '150', total: 165, quantity: 1, paid: null })
    expect(row.notes[0]).toMatch(/\$250/)
  })
})

it('parseList salta las líneas vacías y conserva el texto original', () => {
  expect(parseList('2 Pikachu 173/210\r\n\n   \n---\nMew 151/165').map((row) => row.source)).toEqual(['2 Pikachu 173/210', 'Mew 151/165'])
})
