import assert from 'node:assert/strict'
import test from 'node:test'
import { printedNumber } from './collectorNumber'

test('número como viene impreso, con el total oficial', () => {
  assert.equal(printedNumber('006', 165, 'sv03.5'), '006/165')
  assert.equal(printedNumber('4', 102, 'base1'), '4/102')
  assert.equal(printedNumber('20', 147, 'sm3'), '20/147')
  assert.equal(printedNumber('71', 203, 'swsh7'), '071/203')
  assert.equal(printedNumber('080', 128, '30th'), '080/128')
  assert.equal(printedNumber('1', 73, 'swsh3.5'), '001/073')
})

test('una secreta queda por encima del total', () => {
  assert.equal(printedNumber('199', 165, 'sv03.5'), '199/165')
  assert.equal(printedNumber('103', 99, 'bw4'), '103/99')
})

test('sin total o con letras no inventa ceros', () => {
  assert.equal(printedNumber('006', null, 'sv03.5'), '006')
  assert.equal(printedNumber('TG11', 30, 'swsh9tg'), 'TG11/30')
})

test('las promos muestran su código, sin total', () => {
  assert.equal(printedNumber('SWSH069', 307, 'swshp'), 'SWSH069')
  assert.equal(printedNumber('SM01', 248, 'smp'), 'SM01')
  assert.equal(printedNumber('XY01', 211, 'xyp'), 'XY01')
  assert.equal(printedNumber('BW01', 101, 'bwp'), 'BW01')
  assert.equal(printedNumber('001', 200, 'svp'), 'SVP001')
  assert.equal(printedNumber('56', null, 'svp'), 'SVP056')
  assert.equal(printedNumber('006', 165, 'sv03.5'), '006/165')
  assert.equal(printedNumber('199', 165, 'sv03.5'), '199/165')
})