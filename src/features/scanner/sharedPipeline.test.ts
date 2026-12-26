import { describe, expect, it } from 'vitest'
import { isProRow } from '@kardexia/shared/account/proAccess'
import { cardImageList, expandImageCandidates, resolveCardImageCandidates } from '@kardexia/shared/catalog/cardImages'
import { saveCopy } from '@kardexia/shared/collection/saveCopy'
import type { BinderCardRow } from '@kardexia/shared/collection/binders'
import { configurePlatform } from '@kardexia/shared/platform/platform'
import { CASH_SHARE, calculateCardPrices } from '@kardexia/shared/pricing/priceEngine'
import { quoteVariant } from '@kardexia/shared/pricing/quoteVariant'
import { CARD_RATIO, centerRegion, cornerRegion, sizeProblem } from '@kardexia/shared/scanner/photoGeometry'
import { itemQuote, todayPrice, type ScanItem } from '@kardexia/shared/scanner/scanBatch'

const FX = { usdToMxn: 20, eurToMxn: 22 }

type Call = { table: string; op: string; payload?: unknown; filter?: [string, unknown] }

function fakeSupabase(calls: Call[]) {
  return {
    from(table: string) {
      const call: Call = { table, op: 'select' }
      calls.push(call)
      const builder = {
        insert(payload: unknown) {
          Object.assign(call, { op: 'insert', payload })
          return builder
        },
        update(payload: unknown) {
          Object.assign(call, { op: 'update', payload })
          return builder
        },
        eq(column: string, value: unknown) {
          call.filter = [column, value]
          return builder
        },
        select: () => builder,
        single: () => builder,
        then(resolve: (value: unknown) => void) {
          resolve(call.op === 'insert' ? { data: call.payload, error: null } : { data: null, error: null })
        },
      }
      return builder
    },
  }
}

function row(patch: Partial<BinderCardRow> = {}): BinderCardRow {
  return {
    id: 'row-1',
    binder_id: 'b1',
    card_id: 'base1-4',
    language: 'ES-LATAM',
    condition: 'NM',
    variant: 'normal',
    quantity: 1,
    price_paid_mxn: 100,
    grading_company: null,
    grade: null,
    cert_number: null,
    graded_value_mxn: null,
    ...patch,
  }
}

const copy = { cardId: 'base1-4', language: 'ES-LATAM' as const, condition: 'NM' as const, variant: 'normal', quantity: 2, pricePaidMxn: 200 }

describe('saveCopy', () => {
  it('a la misma copia le suma la cantidad y promedia lo pagado', async () => {
    const calls: Call[] = []
    configurePlatform({ supabase: () => fakeSupabase(calls) as never })
    const next = await saveCopy([row()], 'b1', copy)
    expect(calls).toEqual([{ table: 'binder_cards', op: 'update', payload: { quantity: 3, price_paid_mxn: expect.any(Number) }, filter: ['id', 'row-1'] }])
    expect(next[0]?.quantity).toBe(3)
  })

  it('sin precio pagado solo cambia la cantidad', async () => {
    const calls: Call[] = []
    configurePlatform({ supabase: () => fakeSupabase(calls) as never })
    await saveCopy([row()], 'b1', { ...copy, pricePaidMxn: null })
    expect(calls[0]?.payload).toEqual({ quantity: 3 })
  })

  it('otra condición es otra fila, con el id pedido', async () => {
    const calls: Call[] = []
    configurePlatform({ supabase: () => fakeSupabase(calls) as never })
    const next = await saveCopy([row()], 'b1', { ...copy, condition: 'LP', rowId: '0b0b0b0b-0000-4000-8000-000000000001' })
    expect(calls[0]).toMatchObject({ op: 'insert', payload: { id: '0b0b0b0b-0000-4000-8000-000000000001', condition: 'LP', quantity: 2, binder_id: 'b1' } })
    expect(next).toHaveLength(2)
  })

  it('un reintento con la fila ya guardada no escribe otra vez', async () => {
    const calls: Call[] = []
    configurePlatform({ supabase: () => fakeSupabase(calls) as never })
    const cards = [row({ id: 'r-ya' })]
    expect(await saveCopy(cards, 'b1', { ...copy, rowId: 'r-ya' })).toBe(cards)
    expect(calls).toEqual([])
  })
})

describe('precios del lote', () => {
  const item = {
    id: 'i1',
    selectedId: 'base1-4',
    status: 'ready',
    variant: 'holo',
    variants: [{ id: 'holo', label: 'Holo', priceMxn: null, tcgUsd: 10, cmEur: null }],
    rarity: 'Rare Holo',
    condition: 'NM',
    language: 'EN',
    quantity: 1,
  } as unknown as ScanItem

  it('Mercado es el 100 % y Trato / Efectivo el 85 %', () => {
    const quote = itemQuote(item, FX)
    expect(quote?.intercambio).toBe(todayPrice(item, FX))
    expect(quote?.efectivo).toBe(calculateCardPrices({ tcgUsd: 10, cmEur: null, ...FX, rarity: 'Rare Holo', condition: 'NM', language: 'EN' }).efectivo)
    expect(CASH_SHARE).toBe(0.85)
  })

  it('sin carta elegida no hay precio', () => {
    expect(itemQuote({ ...item, selectedId: null }, FX)).toBeNull()
  })

  it('quoteVariant usa el mismo motor de precios', () => {
    const variant = { id: 'holo', label: 'Holo', tcgUsd: 10, cmEur: 8 } as never
    expect(quoteVariant(variant, { rarity: 'Rare', condition: 'LP', language: 'ES-LATAM', fx: FX })).toEqual(
      calculateCardPrices({ tcgUsd: 10, marketUsd: 10, cmEur: 8, ...FX, rarity: 'Rare', condition: 'LP', language: 'ES-LATAM' }),
    )
  })
})

describe('plan', () => {
  it('solo `is_pro: true` de my_pro_access es PRO', () => {
    expect(isProRow([{ is_pro: true }])).toBe(true)
    expect(isProRow([{ is_pro: false }])).toBe(false)
    expect(isProRow([])).toBe(false)
    expect(isProRow({ is_pro: true })).toBe(false)
  })
})

describe('geometría de la foto', () => {
  it('el centro tiene forma de carta y la esquina cabe dentro', () => {
    const center = centerRegion(1200, 1600)
    expect(center.sw / center.sh).toBeCloseTo(CARD_RATIO, 5)
    const corner = cornerRegion(914, 1280)
    expect(corner.sx + corner.sw).toBeLessThanOrEqual(914)
    expect(corner.sy + corner.sh).toBeLessThanOrEqual(1280)
    expect(Math.max(corner.width, corner.height)).toBe(512)
    expect(sizeProblem(150, 900)).toMatch(/muy pequeña/)
    expect(sizeProblem(900, 1200)).toBeNull()
  })
})

describe('cardImageList', () => {
  it('es el mismo orden que arma la ficha de la web', () => {
    const hit = { imageUrl: 'https://assets.tcgdex.net/es/swsh/swsh1/1', imageFallbackUrl: null, imageMarket: 'https://tcgplayer-cdn.tcgplayer.com/product/1_200w.jpg' }
    const base = resolveCardImageCandidates(hit, 'ES-LATAM')
    expect(cardImageList(hit, 'ES-LATAM', 'high')).toEqual(expandImageCandidates(base.includes(hit.imageMarket) ? base : [...base, hit.imageMarket], 'high'))
    expect(cardImageList(hit, 'ES-LATAM', 'grid')[0]).toContain('/es/swsh/swsh1/1/low.webp')
  })
})
