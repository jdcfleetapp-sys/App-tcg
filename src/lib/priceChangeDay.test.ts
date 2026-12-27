import assert from 'node:assert/strict'
import test from 'node:test'
import { cardHistoryView, formatHistoryDay } from '../../packages/shared/src/pricing/priceChange.ts'
import { mexicoDay } from '../../packages/shared/src/pricing/mexicoDay.ts'

test('después de las 18:00 CST la gráfica cierra en el día de México, no en UTC', () => {
  const now = Date.parse('2026-12-27T00:30:00Z')
  assert.equal(mexicoDay(now), '2026-12-26')
  const view = cardHistoryView(
    [
      { recordedAt: '2026-12-20', mxn: 100 },
      { recordedAt: '2026-12-26', mxn: 110 },
    ],
    '3M',
    112,
    now,
  )
  assert.equal(view[view.length - 1]?.recordedAt, '2026-12-26')
  assert.equal(formatHistoryDay(view[view.length - 1]!.recordedAt), '26 dic')
  assert.ok(view.every((point) => point.recordedAt <= '2026-12-26'))
})

test('un punto fechado en UTC de mañana no entra a la gráfica de México', () => {
  const now = Date.parse('2026-12-27T00:30:00Z')
  const view = cardHistoryView(
    [
      { recordedAt: '2026-12-20', mxn: 100 },
      { recordedAt: '2026-12-27', mxn: 120 },
    ],
    '3M',
    112,
    now,
  )
  assert.equal(view[view.length - 1]?.recordedAt, '2026-12-26')
  assert.equal(formatHistoryDay(view[view.length - 1]!.recordedAt), '26 dic')
})
