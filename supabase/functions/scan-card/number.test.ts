import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as shared from '../../../packages/shared/src/scanner/printedNumber.ts'
import * as edge from './number.ts'

const CASES: [unknown, unknown, string | null, number | null, string | null][] = [
  ['TG19/TG30', null, 'TG19', 30, null],
  ['TG19', 'TG30', 'TG19', 30, null],
  ['TG19', 30, 'TG19', 30, null],
  ['19/TG30', null, 'TG19', 30, null],
  ['tg 19 / tg 30', null, 'TG19', 30, null],
  ['GG35/GG70', null, 'GG35', 70, null],
  ['SV001/SV122', null, 'SV001', 122, null],
  ['SWSH301', null, 'SWSH301', null, null],
  ['SM210', null, 'SM210', null, null],
  ['MEP 081', null, 'MEP081', null, null],
  ['CRLA 100/086', null, '100', 86, 'CRLA'],
  ['CRLA ES 100', 86, '100', 86, 'CRLA'],
  ['F 186/195', null, '186', 195, null],
  ['SIT EN TG19/TG30', null, 'TG19', 30, 'SIT'],
  ['#004/102', null, '4', 102, null],
  [58, 102, '58', 102, null],
  ['H12', 32, 'H12', 32, null],
  ['B/161', null, 'B', 161, null],
  ['VMAX', null, 'VMAX', null, null],
  ['null', null, null, null, null],
  ['', 195, null, 195, null],
  [null, null, null, null, null],
]

for (const [where, { readPrintedNumber }] of [['scan-card', edge], ['packages/shared', shared]] as const) {
  test(`lee el número impreso con su prefijo (${where})`, () => {
    for (const [number, total, ...wanted] of CASES) {
      const read = readPrintedNumber(number, total)
      assert.deepEqual([read.number, read.totalInSet, read.setCode], wanted, String(number))
    }
  })
}
