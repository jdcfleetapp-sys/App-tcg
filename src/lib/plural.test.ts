import assert from 'node:assert/strict'
import { it } from 'node:test'
import { plural } from './plural'

it('usa singular solo con 1', () => {
  assert.deepEqual([0, 1, 2].map((count) => plural(count, 'carta')), ['0 cartas', '1 carta', '2 cartas'])
  assert.deepEqual([1, 5].map((count) => plural(count, 'publicación', 'publicaciones')), ['1 publicación', '5 publicaciones'])
  assert.equal(plural(1234, 'copia'), '1,234 copias')
})
