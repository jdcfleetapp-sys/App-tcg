import { describe, expect, it } from 'vitest'
import { decodeCsv, parseCsv } from '../../lib/csv'
import { detectFormat, mapColumns, needsMapping, rowsFromTable, templateCsv } from './csvFormats'

function read(text: string) {
  const [headers, ...table] = parseCsv(text)
  const format = detectFormat(headers!)
  const map = mapColumns(headers!)
  return { format, map, headers: headers!, mapping: needsMapping(headers!, format, map), rows: rowsFromTable(table, headers!, map, format) }
}

describe('parseCsv', () => {
  it('quita la marca UTF-8 y respeta comas, comillas y saltos dentro de un campo', () => {
    const bytes = new TextEncoder().encode('\uFEFFNombre,Notas\r\n"Pikachu, ""Surfing""","dos\nlíneas"\r\n\r\nPokégear,ok')
    expect(parseCsv(decodeCsv(bytes))).toEqual([
      ['Nombre', 'Notas'],
      ['Pikachu, "Surfing"', 'dos\nlíneas'],
      ['Pokégear', 'ok'],
    ])
  })

  it('lee el CSV con punto y coma y en ANSI de Excel en español', () => {
    const bytes = Uint8Array.from('Nombre;Número\nEnergía;1,5', (char) => char.charCodeAt(0))
    expect(parseCsv(decodeCsv(bytes))).toEqual([['Nombre', 'Número'], ['Energía', '1,5']])
  })

  it('lee miles de filas sin trabarse', () => {
    const text = `Nombre,Número\n${'"Pikachu, promo",25\n'.repeat(5000)}`
    const start = performance.now()
    expect(parseCsv(text)).toHaveLength(5001)
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('formatos', () => {
  it('Collectr', () => {
    const { format, mapping, rows } = read(
      [
        'Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-12-01),Price Override,Watchlist,Date Added,Notes',
        'Main,Pokemon,SV: Scarlet & Violet 151,Charizard ex - 199/165,199/165,Special Illustration Rare,Holofoil,Ungraded,Near Mint,120.50,2,250,0,false,2026-01-01,',
        'Main,Pokemon,SWSH07: Evolving Skies,Umbreon VMAX (Alternate Art Secret),215/203,Secret Rare,Holofoil,PSA 10,,"1,250.00",1,3000,0,false,2026-01-01,',
        'Main,Pokemon Japan,SV2a: Pokemon Card 151,Bulbasaur,001/165,Common,Normal,Ungraded,Near Mint,0,1,1,0,false,2026-01-01,',
        'Main,Magic,Alpha,Black Lotus,1,Rare,Normal,Ungraded,Near Mint,0,1,1,0,false,2026-01-01,',
        'Main,Pokemon,151,Mew ex,151/165,Rare,Holofoil,Ungraded,,0,1,1,0,true,2026-01-01,',
      ].join('\n'),
    )
    expect(format).toBe('collectr')
    expect(mapping).toBe(false)
    expect(rows[0]).toMatchObject({
      name: 'Charizard ex', number: '199', total: 165, setName: 'SV: Scarlet & Violet 151', quantity: 2, variant: 'holofoil',
      condition: 'NM', gradingCompany: null, paid: { amount: 120.5, currency: null }, notes: [], problem: null,
    })
    expect(rows[1]).toMatchObject({ name: 'Umbreon VMAX', gradingCompany: 'PSA', grade: '10', paid: { amount: 1250 } })
    expect(rows[2]).toMatchObject({ language: 'JP', setCode: 'SV2a', number: '1', paid: null })
    expect(rows[3]!.problem).toMatch(/Magic/)
    expect(rows[4]!.problem).toMatch(/watchlist/)
  })

  it('PriceCharting', () => {
    const { format, rows } = read(
      'id,product-name,console-name,price-in-pennies,include-string,condition-string,quantity,cost-basis-in-pennies,date-entered\n' +
        '1,Charizard ex #199,Pokemon Scarlet & Violet 151,25000,,Ungraded,1,12050,2026-01-01\n' +
        '2,Pikachu [Reverse Holo] #58,Pokemon Base Set,1000,,Grade 9,3,,2026-01-01',
    )
    expect(format).toBe('pricecharting')
    expect(rows[0]).toMatchObject({ name: 'Charizard ex', number: '199', total: null, paid: { amount: 120.5, currency: null }, notes: [] })
    expect(rows[1]).toMatchObject({ name: 'Pikachu', number: '58', variant: 'reverse-holofoil', quantity: 3, gradingCompany: null })
    expect(rows[1]!.notes[0]).toMatch(/certificadora/)
  })

  it('TCGplayer', () => {
    const { format, rows } = read(
      'Quantity,Name,Simple Name,Set,Card Number,Set Code,Printing,Condition,Language,Rarity,Product ID,SKU,Price Each\n' +
        '4,"Boss\'s Orders (Giovanni) - 154/172",Boss\'s Orders (Giovanni),SWSH09: Brilliant Stars,154/172,BRS,Reverse Holofoil,Lightly Played,English,Uncommon,1,2,$0.50',
    )
    expect(format).toBe('tcgplayer')
    expect(rows[0]).toMatchObject({
      name: "Boss's Orders", number: '154', total: 172, setCode: 'BRS', variant: 'reverse-holofoil', condition: 'LP', language: 'EN', quantity: 4,
    })
    // El precio de lista no es lo que se pagó.
    expect(rows[0]!.paid).toBeNull()
  })

  it('la condición de TCGplayer también trae el acabado', () => {
    const { rows } = read('TCGplayer Id,Product Line,Set Name,Product Name,Number,Condition,Total Quantity\n1,Pokemon,Jungle,Snorlax,11/64,Near Mint 1st Edition Holofoil,1')
    expect(rows[0]).toMatchObject({ variant: '1stEditionHolofoil', condition: 'NM' })
  })

  it('la plantilla de Kardexia y el inventario que exporta PRO', () => {
    const template = read(templateCsv())
    expect(template.format).toBe('kardexia')
    expect(template.mapping).toBe(false)
    expect(template.rows).toHaveLength(4)
    expect(template.rows.every((row) => !row.problem && row.notes.length === 0)).toBe(true)
    expect(template.rows[1]).toMatchObject({ number: '1', total: 165, variant: 'reverse-holofoil', language: 'ES-LATAM', paid: { amount: 15, currency: 'MXN' } })
    expect(template.rows[2]).toMatchObject({ gradingCompany: 'PSA', grade: '10', paid: { amount: 900, currency: 'USD' } })

    for (const values of ['Intercambio c/u (MXN),Efectivo c/u (MXN)', 'Mercado c/u (MXN),Trato / Efectivo c/u (MXN)']) {
      const inventory = read(
        'Carpeta,Carta,Expansión,Número,Idioma,Condición,Variante,Cantidad,Certificadora,Grado,Certificado,Pagado c/u (MXN),' + values + '\n' +
          'Principal,Bulbasaur,151,001,EN,NM,Holo,2,CGC,Pristine 10,123,99.5,1,1',
      )
      expect(inventory).toMatchObject({ format: 'kardexia', mapping: false })
      expect(inventory.rows[0]).toMatchObject({
        name: 'Bulbasaur', gradingCompany: 'CGC', grade: 'Pristine 10', certNumber: '123', paid: { amount: 99.5, currency: 'MXN' },
      })
    }
  })

  it('pide asignar columnas solo cuando no las reconoce', () => {
    expect(read('Nombre,Cantidad\n"Pikachu, el de siempre",3')).toMatchObject({ format: 'generic', mapping: false })
    expect(read('Nombre,Cantidad\n"Pikachu, el de siempre",3').rows[0]).toMatchObject({ name: 'Pikachu, el de siempre', quantity: 3 })
    expect(read('Mi carta,Cuántas\nPikachu,3').mapping).toBe(true)
    expect(read('Nombre,Lugar de compra\nPikachu,Tianguis').mapping).toBe(true)
  })

  it('nada se pierde sin aviso: cantidades, idiomas, acabados y monedas raras quedan señalados', () => {
    const { rows } = read(
      'Nombre,Cantidad,Idioma,Variante,Costo,Moneda\nA,0,,,,\nB,dos,,,,\nC,1,German,,,\nD,1,,Cosmos Holo,,\nE,1,,,20,GBP\nF,1,,,gratis,',
    )
    expect(rows[0]!.problem).toBe('Cantidad 0')
    expect(rows[1]!.problem).toMatch(/dos/)
    for (const row of rows.slice(2)) expect(row.notes, row.name).toHaveLength(1)
  })
})
