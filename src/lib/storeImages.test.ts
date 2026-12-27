import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { storeImage, withStoreTags } from '../../api/og-store'
import { centerCrop } from './imageCompression'
import { storeImageUrl } from './trustedAvatar'
import { analyticsUrl } from './webAnalytics'

const project = 'https://db.supabase.co'
const folder = `${project}/storage/v1/object/public/store-branding/11111111-1111-4111-8111-111111111111`
const logo = `${folder}/logo-1a.webp`
const banner = `${folder}/banner-2b.jpg`
const BAD = [
  'https://evil.test/logo.webp',
  `https://evil.test/${logo}`,
  `${project}/storage/v1/object/public/avatars/11111111-1111-4111-8111-111111111111/a.webp`,
  `${folder}/../otra/logo.webp`,
  `${folder}/logo.svg`,
  `${logo}?x=1`,
  `${logo}"onerror=`,
  'javascript:alert(1)',
  '',
  null,
]

describe('imágenes de tienda', () => {
  it('acepta solo archivos del bucket propio, en la app y en la vista previa', () => {
    for (const good of [logo, banner]) assert.equal(storeImageUrl(good, project), good)
    for (const bad of BAD) {
      assert.equal(storeImageUrl(bad, project), null, String(bad))
      assert.equal(storeImage(bad, bad, project), null, String(bad))
    }
  })

  it('la vista previa prefiere el banner, luego el logo y luego la imagen de Kardexia', () => {
    assert.deepEqual(storeImage(banner, logo, project), { url: banner, type: 'image/jpeg', width: 1200, height: 400 })
    assert.deepEqual(storeImage(null, logo, project), { url: logo, type: 'image/webp', width: 400, height: 400 })
    const tags = (image: ReturnType<typeof storeImage>) =>
      withStoreTags('<html><head><title>x</title></head></html>', { slug: 's', name: 'A "B"', about: '', city: '', state: '', image })
    assert.match(tags(storeImage(banner, logo, project)), new RegExp(`og:image" content="${banner}"`))
    assert.match(tags(storeImage(null, logo, project)), /twitter:card" content="summary"/)
    assert.match(tags(null), /kardexia-og\.png/)
  })

  it('recorta al centro sin salirse de la foto', () => {
    assert.deepEqual(centerCrop(3000, 2000, 3), { left: 0, top: 500, width: 3000, height: 1000 })
    assert.deepEqual(centerCrop(4000, 1000, 3), { left: 500, top: 0, width: 3000, height: 1000 })
    assert.deepEqual(centerCrop(300, 500, 1), { left: 0, top: 100, width: 300, height: 300 })
  })
})

describe('analyticsUrl', () => {
  it('no manda códigos de acceso ni enlaces de carpetas', () => {
    assert.equal(analyticsUrl('https://k.app/?code=secreto#x'), 'https://k.app/')
    assert.equal(analyticsUrl('https://k.app/c/llave-privada'), 'https://k.app/c/carpeta')
    assert.equal(analyticsUrl('https://k.app/tienda/draco'), 'https://k.app/tienda/draco')
    assert.equal(analyticsUrl('https://k.app/carta/sv3-125?variant=holofoil'), 'https://k.app/carta/ficha')
    assert.equal(analyticsUrl('nada'), null)
  })
})
