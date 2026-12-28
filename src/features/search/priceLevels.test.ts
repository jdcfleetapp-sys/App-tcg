import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { PriceGuideModal } from '../../components/PriceGuideModal'
import { calculateCardPrices } from '../../engine/priceEngine'
import { levelOfPercent, PRICE_LEVEL_LABEL } from '../../lib/priceLevels'

const plain = (text: string) => text.replaceAll('\u00a0', ' ')

it('los tres niveles conservan sus cálculos con el nombre nuevo', () => {
  expect(Object.values(PRICE_LEVEL_LABEL).map(plain)).toEqual([
    'Mercado (100 %)',
    'Trato / Efectivo (85 %)',
    'Precio en tienda (115 %)',
    'Venta a tienda (80 %)',
    'Liquidación / Lote (70 %)',
  ])
  const quote = calculateCardPrices({ tcgUsd: 10, cmEur: null, usdToMxn: 20, rarity: 'Rare', condition: 'LP', language: 'EN' })
  expect([quote.intercambio, quote.efectivo, quote.tienda]).toEqual([170, 144.5, 195.5])
})

it('Cambios nombra solo los porcentajes que son un nivel', () => {
  expect([115, 100, 85, 80, 70].map(levelOfPercent)).toEqual([
    PRICE_LEVEL_LABEL.tienda,
    PRICE_LEVEL_LABEL.mercado,
    PRICE_LEVEL_LABEL.trato,
    PRICE_LEVEL_LABEL.venta,
    PRICE_LEVEL_LABEL.liquidacion,
  ])
})

it('la explicación dice los mismos números que el cálculo', () => {
  const html = plain(renderToStaticMarkup(createElement(PriceGuideModal, { onClose: () => undefined })).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')
  for (const text of ['60 % Cardmarket', '40 % TCGplayer', 'máximo del 90 %', 'NM 100 %', 'LP 85 %', 'MP 70 %', 'HP 50 %', 'DMG 30 %', 'Mercado (100 %)', 'Trato / Efectivo (85 %)', 'Precio en tienda (115 %)', 'Venta a tienda (80 %)', 'Liquidación / Lote (70 %)']) {
    expect(html).toContain(text)
  }
  expect(html).toContain('Precio en tienda (115 %)')
  expect(html).not.toContain('Intercambio (')
})
