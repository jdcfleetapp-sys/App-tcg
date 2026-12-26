import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CARD_RATIO } from '../../../../packages/shared/src/scanner/photoGeometry.ts'
import { CARD_LONG_SIDE, CROP_LONG_SIDE, PAGE_ATTEMPTS, cardPlan, fitLongSide, pageCardCrop, sizeLabel, toCrop } from './imagePlan.ts'

describe('fitLongSide', () => {
  it('reduce el lado largo sin cambiar la proporción', () => {
    assert.deepEqual(fitLongSide({ width: 3024, height: 4032 }, 2048), { width: 1536, height: 2048 })
    assert.deepEqual(fitLongSide({ width: 4032, height: 3024 }, 1800), { width: 1800, height: 1350 })
  })

  it('nunca agranda una foto chica', () => {
    assert.deepEqual(fitLongSide({ width: 800, height: 600 }, 2048), { width: 800, height: 600 })
  })
})

describe('toCrop', () => {
  it('redondea y no sale de la imagen', () => {
    assert.deepEqual(toCrop({ sx: -4.4, sy: 10.6, sw: 120.2, sh: 5000 }, { width: 100, height: 200 }), { originX: 0, originY: 11, width: 100, height: 189 })
  })
})

describe('cardPlan', () => {
  it('recorta la carta al centro y la deja en 1280 px de alto', () => {
    const plan = cardPlan({ width: 3024, height: 4032 })
    assert.equal(plan.crop.height, 4032)
    assert.ok(Math.abs(plan.crop.width / plan.crop.height - CARD_RATIO) < 0.002)
    assert.equal(plan.card.height, CARD_LONG_SIDE)
    assert.equal(plan.card.width, Math.round(CARD_LONG_SIDE * CARD_RATIO))
  })

  it('en una foto horizontal recorta a lo alto, centrada', () => {
    const plan = cardPlan({ width: 4032, height: 3024 })
    assert.equal(plan.crop.height, 3024)
    assert.equal(plan.crop.originX, Math.round((4032 - 3024 * CARD_RATIO) / 2))
  })

  it('en una foto muy alta recorta a lo ancho, centrada', () => {
    const plan = cardPlan({ width: 1080, height: 2400 })
    assert.equal(plan.crop.width, 1080)
    assert.equal(plan.crop.originY, Math.round((2400 - 1080 / CARD_RATIO) / 2))
  })

  it('no agranda una foto chica', () => {
    const plan = cardPlan({ width: 600, height: 840 })
    assert.equal(plan.card.height, 840)
  })

  it('la esquina del número queda dentro de la carta reducida', () => {
    const { card, corner } = cardPlan({ width: 3024, height: 4032 })
    assert.ok(corner.crop.originX + corner.crop.width <= card.width)
    assert.ok(corner.crop.originY + corner.crop.height <= card.height)
    assert.equal(Math.max(corner.size.width, corner.size.height), 512)
  })
})

describe('pageCardCrop', () => {
  it('recorta la carta del box y la reduce para la pantalla', () => {
    const plan = pageCardCrop([100, 100, 400, 400], { width: 2048, height: 1536 })
    if (!plan) throw new Error('sin recorte')
    assert.ok(plan.crop.originX < 205 && plan.crop.originY < 154)
    assert.ok(Math.max(plan.size.width, plan.size.height) <= CROP_LONG_SIDE)
  })

  it('sin box usa la foto completa', () => {
    assert.equal(pageCardCrop(null, { width: 2048, height: 1536 }), null)
    assert.equal(pageCardCrop({ nada: true }, { width: 2048, height: 1536 }), null)
  })
})

describe('página', () => {
  it('manda 1800 a 2048 px con calidad 0.82 a 0.88, primero el tamaño', () => {
    for (const attempt of PAGE_ATTEMPTS) {
      assert.ok(attempt.longSide >= 1800 && attempt.longSide <= 2048)
      assert.ok(attempt.quality >= 0.82 && attempt.quality <= 0.88)
    }
    assert.equal(PAGE_ATTEMPTS[0]!.longSide, 2048)
    assert.equal(sizeLabel({ width: 2048, height: 1536 }), '2048x1536')
  })
})
