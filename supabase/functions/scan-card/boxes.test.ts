import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dropRepeatedBoxes, overlap } from './boxes.ts'

const card = (name: string, box: number[] | null, patch: Partial<{ number: string | null; confidence: 'high' | 'low' }> = {}) => ({
  name, box, number: '45' as string | null, confidence: 'high' as 'high' | 'low' | null, numberConfidence: 'high' as const, ...patch,
})

test('dos cajas casi iguales son un recorte: queda la de mayor confianza', () => {
  const blurry = card('Rampardos ex', [10, 660, 330, 990], { confidence: 'low' })
  const clear = card('Rampardos ex', [20, 665, 335, 995])
  assert.ok(overlap(blurry.box!, clear.box!) >= 0.55)
  assert.deepEqual(dropRepeatedBoxes([blurry, clear]), [clear])
  assert.deepEqual(dropRepeatedBoxes([clear, blurry]), [clear])
})

test('dos copias en bolsillos distintos se conservan, en su orden', () => {
  const sheet = [card('Rampardos ex', [10, 660, 330, 990]), card('Morpeko ex', [340, 340, 660, 650]), card('Rampardos ex', [340, 660, 660, 990])]
  assert.deepEqual(dropRepeatedBoxes(sheet), sheet)
})

test('un recorte dentro de otro solo sobra si es la misma carta', () => {
  const whole = card('Rampardos ex', [0, 0, 600, 600])
  assert.equal(dropRepeatedBoxes([whole, card('Rampardos ex', [10, 10, 300, 300])]).length, 1)
  assert.equal(dropRepeatedBoxes([whole, card('Morpeko ex', [10, 10, 300, 300])]).length, 2)
})

test('sin posición no se descarta nada', () => {
  assert.equal(dropRepeatedBoxes([card('Rampardos ex', null), card('Rampardos ex', null)]).length, 2)
})
