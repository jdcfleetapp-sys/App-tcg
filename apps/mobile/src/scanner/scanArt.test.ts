import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cardImageList } from '../../../../packages/shared/src/catalog/cardImages.ts'
import { scanArtUrls } from './scanArt.ts'

const ES = 'https://assets.tcgdex.net/es/me/me06/024'
const EN = 'https://assets.tcgdex.net/en/me/me06/024'
const card = { imageUrl: `${ES}/low.webp`, imageFallbackUrl: `${EN}/low.webp`, imageEs: ES, imageEn: EN }

describe('arte de la coincidencia', () => {
  it('en EN prueba todo el arte inglés antes que el español', () => {
    const urls = scanArtUrls(cardImageList(card, 'EN', 'high'), 'EN')
    assert.equal(urls[0], `${EN}/high.webp`)
    const firstSpanish = urls.findIndex((url) => url.includes('/es/'))
    assert.ok(firstSpanish > 0)
    assert.ok(urls.slice(firstSpanish).every((url) => url.includes('/es/')))
  })

  it('en EN conserva el español como último respaldo', () => {
    const urls = cardImageList(card, 'EN', 'high')
    assert.deepEqual([...scanArtUrls(urls, 'EN')].sort(), [...urls].sort())
  })

  it('en ES-LATAM empieza por el español', () => {
    assert.equal(scanArtUrls(cardImageList(card, 'ES-LATAM', 'high'), 'ES-LATAM')[0], `${ES}/high.webp`)
  })
})
