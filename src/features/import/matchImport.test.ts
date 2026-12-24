import { describe, expect, it } from 'vitest'
import { parseCsv } from '../../lib/csv'
import { mapColumns, rowsFromTable, templateCsv } from './csvFormats'
import { matchRows, type ImportMatch } from './matchImport'
import { parseList } from './parseList'

const ignore = () => undefined
const summary = (match: ImportMatch) => `${match.certain ? 'lista' : 'revisar'} ${match.suggestedId}`

/** Contra el catálogo real, como las pruebas del escáner. */
describe('emparejado del importador', () => {
  it('reimpresiones, secretas, promos y japonesas en una lista pegada', async () => {
    const lines: [string, string][] = [
      ['Bulbasaur 1/165', 'lista sv03.5-001'],
      ['Bulbasaur 1/132', 'lista me01-001'],
      ['Charizard ex - 151 - 199/165', 'lista sv03.5-199'],
      ['Umbreon VMAX 215/203 x1', 'lista swsh7-215'],
      ['Charizard 4/130', 'lista base4-4'],
      ['Charizard - Base Set - 4/102', 'lista base1-4'],
      // Celebrations y 30th Classic repiten ese mismo 4/102.
      ['Charizard 4/102', 'revisar base1-4'],
      ['Pikachu SWSH020', 'lista swshp-SWSH020'],
      ['Bulbasaur SV2a 001/165', 'lista ja:SV2a-001'],
      // El número no existe en ninguna expansión con ese nombre: no se inventa una.
      ['Pikachu 999/998', 'revisar null'],
      ['Cartaquenoexiste 1/1', 'revisar null'],
    ]
    const matches = await matchRows(parseList(lines.map(([line]) => line).join('\n')), ignore)
    expect(matches.map((match, index) => [lines[index]![0], summary(match)])).toEqual(lines)
    expect(matches.at(-1)!.candidates).toEqual([])
    expect(matches.at(-2)!.candidates.length).toBeGreaterThan(0)
  })

  it('las filas de la plantilla se reconocen todas', async () => {
    const [headers, ...table] = parseCsv(templateCsv())
    const matches = await matchRows(rowsFromTable(table, headers!, mapColumns(headers!), 'kardexia'), ignore)
    expect(matches.map(summary)).toEqual(['lista sv03.5-199', 'lista sv03.5-001', 'lista swsh7-215', 'lista swshp-SWSH020'])
  })

  it('usa el nombre del set como lo escribe cada tienda y avisa si contradice a la carta', async () => {
    const headers = ['Name', 'Set', 'Card Number']
    const table = [
      ['Pikachu', 'SV: Scarlet & Violet 151', '025'],
      ['Charizard', 'Pokemon Base Set', '4'],
      ['Gengar', 'Lost Origin', 'TG06/TG30'],
      ['Pikachu', 'SWSH: Sword & Shield Promo Cards', 'SWSH020'],
      ['Bulbasaur', 'Evolving Skies', '1/165'],
    ]
    const matches = await matchRows(rowsFromTable(table, headers, mapColumns(headers), 'generic'), ignore)
    expect(matches.map(summary)).toEqual([
      'lista sv03.5-025', 'lista base1-4', 'lista swsh11tg-TG06', 'lista swshp-SWSH020', 'revisar sv03.5-001',
    ])
  })
})
