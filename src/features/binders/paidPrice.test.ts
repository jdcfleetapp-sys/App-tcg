import { describe, expect, it } from 'vitest'
import { mergePaid, parsePaid } from './paidPrice'

describe('parsePaid', () => {
  it('acepta los formatos comunes y rechaza lo que no es un monto', () => {
    const cases: [string, number | null | 'invalid'][] = [
      ['', null], ['250', 250], ['$1,234.50', 1234.5], ['1,234', 1234], ['1.234,50', 1234.5], ['99,5', 99.5], ['MX$ 80', 80],
      ['120 mxn', 120], ['0', 0], ['-5', 'invalid'], ['gratis', 'invalid'], ['10 usd', 'invalid'], ['1.2.3', 'invalid'],
    ]
    for (const [text, expected] of cases) expect(parsePaid(text), text).toBe(expected)
  })
})

it('mergePaid promedia por copia y conserva el único costo conocido', () => {
  expect(mergePaid({ quantity: 3, paid: 100 }, { quantity: 1, paid: 200 })).toBe(125)
  expect(mergePaid({ quantity: 3, paid: null }, { quantity: 1, paid: 200 })).toBe(200)
  expect(mergePaid({ quantity: 3, paid: 100 }, { quantity: 1, paid: null })).toBe(100)
})
