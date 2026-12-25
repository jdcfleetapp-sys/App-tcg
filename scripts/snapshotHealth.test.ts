import assert from 'node:assert/strict'
import test from 'node:test'
import { assessSnapshot, withRetry } from './snapshotHealth'

test('un día muy por debajo de lo normal es una alerta', () => {
  assert.equal(assessSnapshot(12, [119, 124, 130, 130]).ok, false)
  assert.match(assessSnapshot(12, [119, 124, 130, 130]).message, /guardó 12 precios y lo normal son 130/)
  assert.equal(assessSnapshot(110, [119, 124, 130, 130]).ok, true)
})

test('cero siempre es alerta, y un día en cero no baja la referencia', () => {
  assert.equal(assessSnapshot(0, []).ok, false)
  assert.equal(assessSnapshot(60, [0, 0, 119, 124, 130]).ok, false)
})

test('sin días de referencia solo avisa si no guardó nada', () => {
  assert.equal(assessSnapshot(5, [120, 0]).ok, true)
})

test('repite lo pasajero y no lo definitivo', async () => {
  let calls = 0
  const flaky = await withRetry(async () => {
    calls += 1
    if (calls < 3) throw new Error('503 https://ejemplo.test')
    return 'ok'
  }, [0, 0])
  assert.equal(flaky, 'ok')
  assert.equal(calls, 3)
  calls = 0
  await assert.rejects(withRetry(async () => { calls += 1; throw new Error('404 https://ejemplo.test') }, [0, 0]))
  assert.equal(calls, 1)
  calls = 0
  await assert.rejects(withRetry(async () => { calls += 1; throw new Error('timeout') }, [0, 0]))
  assert.equal(calls, 3)
})
