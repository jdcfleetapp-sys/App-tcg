import { describe, expect, it } from 'vitest'
import { galleryAsset, resolveCardImageCandidates } from '../../lib/cardImages'
import { getSetCards } from '../../services/sets'
import { searchCards } from '../../services/tcgdex'
import { expandImageCandidates } from './CardImage'

describe('imagen de Trainer Gallery y otras subcolecciones', () => {
  it('apunta al set principal, donde TCGdex guarda la foto', () => {
    expect(galleryAsset('swsh9tg-TG11', 'es')).toBe('https://assets.tcgdex.net/es/swsh/swsh9/TG11')
    expect(galleryAsset('swsh12.5gg-GG01', 'en')).toBe('https://assets.tcgdex.net/en/swsh/swsh12.5/GG01')
    expect(galleryAsset('swsh4.5sv-SV001', 'en')).toBe('https://assets.tcgdex.net/en/swsh/swsh4.5/SV001')
    expect(galleryAsset('swsh9-11', 'en')).toBeNull()
    expect(galleryAsset('cel25cc-CC002', 'en')).toBeNull()
  })

  it('TG11/30 tiene foto real en la búsqueda y en el catálogo', async () => {
    const hit = (await searchCards('Eevee')).find((card) => card.id === 'swsh9tg-TG11')
    expect(hit?.imageUrl).toBe('https://assets.tcgdex.net/es/swsh/swsh9/TG11/low.webp')
    const { cards } = await getSetCards('swsh9tg')
    expect(cards.every((card) => card.imageFromApi && card.imageEn?.includes('/swsh9/TG'))).toBe(true)
    expect((await fetch(hit!.imageUrl!, { method: 'HEAD' })).status).toBe(200)
  })

  it('en Detalle pide la versión alta y, si falla, la misma baja del carrusel y luego TCGplayer', () => {
    const market = 'https://tcgplayer-cdn.tcgplayer.com/product/1_200w.jpg'
    const small = resolveCardImageCandidates({ imageUrl: `${galleryAsset('swsh9tg-TG11', 'es')}/low.webp`, imageMarket: market }, 'ES-LATAM')
    const big = expandImageCandidates(small, 'high')
    expect(big[0]).toMatch(/\/es\/.*TG11\/high\.webp$/)
    expect(big.indexOf(small[0]!)).toBeGreaterThan(0)
    expect(big).toContain(market)
    expect(expandImageCandidates(small, 'grid').filter((url) => !big.includes(url))).toEqual([])
  })
})

describe('sets que nunca tuvieron foto en español', () => {
  it('piden la foto en inglés desde el principio', () => {
    for (const path of ['base/base4/4', 'ex/ex1/70', 'dp/dp1/3', 'sm/smp/SM01']) {
      const spanish = resolveCardImageCandidates({ imageUrl: `https://assets.tcgdex.net/es/${path}/low.webp` }, 'ES-LATAM')
      const english = resolveCardImageCandidates({ imageEn: `https://assets.tcgdex.net/en/${path}` }, 'ES-LATAM')
      expect(spanish[0]).toBe(`https://assets.tcgdex.net/en/${path}/low.webp`)
      expect([...spanish, ...english, ...expandImageCandidates(spanish, 'high')].filter((url) => url.includes('/es/'))).toEqual([])
    }
  })

  it('los que sí la tienen siguen en español', () => {
    for (const path of ['sm/sm3/20', 'sv/sv03.5/006', 'swsh/swshp/SWSH020', 'hgss/hgss1/1']) {
      expect(resolveCardImageCandidates({ imageEn: `https://assets.tcgdex.net/en/${path}` }, 'ES-LATAM')[0]).toContain('/es/')
    }
  })
})
