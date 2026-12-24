import { expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import type { PricedBinderLine } from '../binders/binderPricing'
import { paidTotals } from './profileStats'

const line = (patch: Partial<PricedBinderLine>) => ({ quantity: 1, pricePaid: null, intercambio: null, ...patch }) as PricedBinderLine

it('Rendimiento cuenta las cartas con costo y precio, por copia; con el precio de hoy arranca en cero', () => {
  expect(paidTotals([line({ quantity: 3, pricePaid: 100, intercambio: 100 })])).toEqual({ paidMxn: 300, paidValueMxn: 300 })
  expect(paidTotals([line({ pricePaid: 50, intercambio: 80 }), line({ intercambio: 500 }), line({ pricePaid: 70 })])).toEqual({ paidMxn: 50, paidValueMxn: 80 })
  expect(paidTotals([line({ intercambio: 10 })]).paidMxn).toBeNull()
})
