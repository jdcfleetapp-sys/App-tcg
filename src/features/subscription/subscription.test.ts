import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { hasGrant, isProSubscription, NO_PLAN, type Plan, type Subscription } from '../../services/subscription'
import type { PricedBinderLine } from '../binders/binderPricing'
import { readCheckoutReturn } from './checkoutReturn'
import { inventoryCsv } from './inventoryCsv'
import { StoreBillingNotice } from '../profile/StoreBillingNotice'
import { openSubscriptions, PlanStatus } from './PlanStatus'

const NOW = Date.parse('2026-12-23T00:00:00Z')
const until = (status: string, periodEnd: string | null) =>
  isProSubscription({ provider: 'stripe', status, periodEnd, cancelAtPeriodEnd: false, revokedReason: null }, NOW)

it('PRO depende del estado y de la vigencia', () => {
  expect(until('active', '2027-01-20T00:00:00Z')).toBe(true)
  expect(until('past_due', '2027-01-20T00:00:00Z')).toBe(true)
  expect(until('active', '2026-12-21T00:00:00Z')).toBe(true)
  expect(until('active', '2026-12-19T00:00:00Z')).toBe(false)
  expect(until('canceled', '2027-01-20T00:00:00Z')).toBe(false)
  expect(until('active', null)).toBe(false)
  expect(isProSubscription(null, NOW)).toBe(false)
  const paid = { provider: 'apple' as const, status: 'active', periodEnd: '2027-01-20T00:00:00Z', cancelAtPeriodEnd: false }
  expect(isProSubscription({ ...paid, revokedReason: 'refund' }, NOW)).toBe(false)
  expect(hasGrant({ ...NO_PLAN, grantUntil: '2026-12-24T06:00:00Z' }, NOW)).toBe(true)
  expect(hasGrant({ ...NO_PLAN, grantUntil: '2026-12-22T06:00:00Z' }, NOW)).toBe(false)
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
  expect(header!.endsWith(',Mercado c/u (MXN),Trato / Efectivo c/u (MXN)')).toBe(true)
  expect(row!.startsWith(`"'=HYPERLINK(""x"")","Pikachu, ""Surf""",Base,58,EN,NM,`)).toBe(true)
  expect(row!.endsWith(',2,,,,10.5,100,85')).toBe(true)
})

const later = new Date(Date.now() + 20 * 86_400_000).toISOString()
const bought = (provider: Subscription['provider'], extra: Partial<Subscription> = {}): Subscription => ({
  provider, status: 'active', periodEnd: later, cancelAtPeriodEnd: false, revokedReason: null, ...extra,
})
const planWith = (...subscriptions: Subscription[]): Plan => ({ isPro: true, subscriptions, grantUntil: null })
const status = (plan: Plan) => renderToStaticMarkup(createElement(PlanStatus, { plan, busy: false, opening: false, onPortal: () => {} }))
const notice = (plan: Plan) => renderToStaticMarkup(createElement(StoreBillingNotice, { plan }))

it('Stripe conserva su portal', () => {
  const html = status(planWith(bought('stripe')))
  expect(html).toContain('Se renueva el')
  expect(html).toContain('Administrar suscripción')
  expect(html).not.toContain('App Store')
  expect(notice(planWith(bought('stripe')))).toBe('')
})

it('App Store y Google Play llevan a su tienda, sin portal de Stripe ni compra', () => {
  for (const [provider, name, url] of [
    ['apple', 'App Store', 'https://apps.apple.com/account/subscriptions'],
    ['google', 'Google Play', 'https://play.google.com/store/account/subscriptions'],
  ] as const) {
    const plan = planWith(bought(provider))
    const html = status(plan)
    expect(html).toContain('Se renueva el')
    expect(html).toContain(`Administrar en ${name}`)
    expect(html).toContain(url)
    expect(html).not.toContain('Administrar suscripción')
    expect(openSubscriptions(plan)).toHaveLength(1)
    expect(status(planWith(bought(provider, { cancelAtPeriodEnd: true })))).toContain('No se renovará: conservas PRO hasta el')
    expect(notice(plan)).toContain(`contratada a través de ${name}. Eliminar tu cuenta aquí no detiene`)
    expect(notice(planWith(bought(provider, { status: 'expired' })))).toBe('')
  }
})

it('la cortesía se ve igual que antes', () => {
  const plan = { ...NO_PLAN, isPro: true, grantUntil: later }
  expect(status(plan)).toContain('sin cobro automático')
  expect(status(plan)).not.toContain('Administrar')
  expect(notice(plan)).toBe('')
  expect(status(NO_PLAN)).toBe('')
})

it('con dos suscripciones a la vez se pueden administrar ambas', () => {
  const html = status(planWith(bought('stripe'), bought('apple')))
  expect(html).toContain('Cancela una para no pagar doble')
  expect(html).toContain('Administrar suscripción')
  expect(html).toContain('Administrar en App Store')
})
