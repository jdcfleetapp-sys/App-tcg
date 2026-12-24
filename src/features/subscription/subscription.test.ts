import { expect, it } from 'vitest'
import { hasGrant, isProSubscription } from '../../services/subscription'
import type { PricedBinderLine } from '../binders/binderPricing'
import { readCheckoutReturn } from './checkoutReturn'
import { inventoryCsv } from './inventoryCsv'

const NOW = Date.parse('2026-12-23T00:00:00Z')
const until = (status: string, periodEnd: string | null) =>
  isProSubscription({ status, periodEnd, cancelAtPeriodEnd: false, revokedReason: null }, NOW)

it('PRO depende del estado y de la vigencia', () => {
  expect(until('active', '2027-01-20T00:00:00Z')).toBe(true)
  expect(until('past_due', '2027-01-20T00:00:00Z')).toBe(true)
  expect(until('active', '2026-12-21T00:00:00Z')).toBe(true)
  expect(until('active', '2026-12-19T00:00:00Z')).toBe(false)
  expect(until('canceled', '2027-01-20T00:00:00Z')).toBe(false)
  expect(until('active', null)).toBe(false)
  expect(isProSubscription(null, NOW)).toBe(false)
  const paid = { status: 'active', periodEnd: '2027-01-20T00:00:00Z', cancelAtPeriodEnd: false }
  expect(isProSubscription({ ...paid, revokedReason: 'refund' }, NOW)).toBe(false)
  expect(hasGrant({ subscription: null, grantUntil: '2026-12-24T06:00:00Z' }, NOW)).toBe(true)
  expect(hasGrant({ subscription: null, grantUntil: '2026-12-22T06:00:00Z' }, NOW)).toBe(false)
})

it('solo reconoce los regresos de Stripe conocidos', () => {
  expect(readCheckoutReturn('?suscripcion=ok')).toBe('ok')
  expect(readCheckoutReturn('?suscripcion=otra')).toBeNull()
  expect(readCheckoutReturn('')).toBeNull()
})

it('el CSV escapa comillas, comas y fórmulas', () => {
  const line = {
    name: 'Pikachu, "Surf"', setName: 'Base', numberLabel: '58', language: 'EN', condition: 'NM', variant: 'normal', quantity: 2,
    gradingCompany: null, grade: null, certNumber: null, pricePaid: 10.5, intercambio: 100, efectivo: 85,
  } as PricedBinderLine
  const [header, row] = inventoryCsv([{ folder: '=HYPERLINK("x")', line }]).split('\r\n')
  expect(header!.startsWith('\uFEFFCarpeta,')).toBe(true)
  expect(row!.startsWith(`"'=HYPERLINK(""x"")","Pikachu, ""Surf""",Base,58,EN,NM,`)).toBe(true)
  expect(row!.endsWith(',2,,,,10.5,100,85')).toBe(true)
})
