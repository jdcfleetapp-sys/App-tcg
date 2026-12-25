import assert from 'node:assert/strict'
import { it } from 'node:test'
import { historyRows, storedEuropean } from './snapshotRows'

const fx = { usdToMxn: 20, eurToMxn: 20 }
const card = { cardId: 'sv1-1', rarity: 'Common' }
const market = [
  { key: 'normal', marketUsd: 10 },
  { key: 'reverse-holofoil', marketUsd: 20 },
]
const latamOf = (rows: ReturnType<typeof historyRows>) => Object.fromEntries(rows.map((row) => [row.variant, row.latam_mxn]))

it('una Reverse sin EUR propio no toma el de la variante base', () => {
  const rows = historyRows(card, market, [{ id: 'normal', tcgUsd: null, cmEur: 7 }], fx, '2026-12-25')
  // Normal: 0.6 × 140 + 0.4 × 200. Reverse: solo USD, común: 400 × 0.80.
  assert.deepEqual(latamOf(rows), { normal: 164, 'reverse-holofoil': 320 })
  assert.deepEqual(rows.map((row) => row.base_en_mxn), [200, 400])
})

it('cada variante usa su propio EUR cuando existe', () => {
  const european = [
    { id: 'normal', tcgUsd: null, cmEur: 7 },
    { id: 'reverse-holofoil', tcgUsd: null, cmEur: 15 },
  ]
  assert.deepEqual(latamOf(historyRows(card, market, european, fx, '2026-12-25')), { normal: 164, 'reverse-holofoil': 340 })
})

it('el EUR suelto del caché es solo de la variante base', () => {
  const pricing = { variants: { holofoil: { tcgUsd: 10, cmEur: null }, 'reverse-holofoil': { tcgUsd: 12, cmEur: null } } }
  assert.deepEqual(storedEuropean(pricing, 7).map((variant) => variant.cmEur), [7, null])
  assert.deepEqual(storedEuropean(null, 7), [{ id: 'normal', tcgUsd: null, cmEur: 7 }])
})

it('la serie normal copia la variante base y se omite lo que no tiene USD', () => {
  const rows = historyRows(card, [{ key: 'holofoil', marketUsd: 10 }, { key: 'reverse-holofoil', marketUsd: null }], [], fx, '2026-12-25')
  assert.deepEqual(latamOf(rows), { holofoil: 160, normal: 160 })
})
