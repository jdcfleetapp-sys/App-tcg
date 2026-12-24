import { describe, expect, it } from 'vitest'
import { internalPath } from '../../lib/internalPath'
import { announcementFrom, badgeLabel, buildFeed, personalFrom, unreadCount, withRead } from './feed'

const announcement = (id: string, day: string, extra = {}) =>
  announcementFrom({ id, title: id, body: 'x', kind: 'release', is_active: true, created_at: `2026-12-${day}T10:00:00Z`, ...extra })
const personal = (id: string, day: string, read_at: string | null = null) =>
  personalFrom({ id, title: id, body: 'x', kind: 'seller_review', read_at, created_at: `2026-12-${day}T10:00:00Z` })

const JOINED = '2026-12-05T00:00:00Z'

describe('campana', () => {
  const feed = buildFeed(
    {
      announcements: [announcement('nuevo', '20'), announcement('leido', '10'), announcement('previo', '01')],
      readIds: new Set(['leido']),
      personal: [personal('aviso', '15'), personal('visto', '22', '2026-12-22T11:00:00Z')],
    },
    JOINED,
  )

  it('une las dos fuentes, de lo más reciente a lo más antiguo', () => {
    expect(feed.map((item) => item.id)).toEqual(['visto', 'nuevo', 'aviso', 'leido', 'previo'])
  })

  it('cuenta solo lo no leído y no los anuncios anteriores a la cuenta', () => {
    expect(feed.filter((item) => !item.read).map((item) => item.id)).toEqual(['nuevo', 'aviso'])
    expect(unreadCount(feed)).toBe(2)
    const unknown = buildFeed({ announcements: [announcement('previo', '01')], readIds: new Set(), personal: [] }, null)
    expect(unreadCount(unknown)).toBe(1)
  })

  it('marca uno o todos sin tocar la lista original', () => {
    const one = withRead(feed, feed[1])
    expect(unreadCount(one)).toBe(1)
    expect(unreadCount(withRead(feed))).toBe(0)
    expect(unreadCount(feed)).toBe(2)
  })

  it('no confunde un anuncio y un aviso con el mismo id', () => {
    const same = buildFeed({ announcements: [announcement('a', '20')], readIds: new Set(), personal: [personal('a', '21')] }, JOINED)
    expect(withRead(same, same[0]).map((item) => item.read)).toEqual([true, false])
  })

  it('resume el globo', () => {
    expect([0, 1, 9, 10].map(badgeLabel)).toEqual([null, '1', '9', '9+'])
  })
})

describe('internalPath', () => {
  it('acepta rutas de la app', () => {
    for (const path of ['/', '/mercado', '/tienda/draco-store', '/expansiones/sv1?orden=precio#top']) expect(internalPath(path)).toBe(path)
  })

  it('rechaza otros sitios y texto que el navegador interpretaría distinto', () => {
    const bad = ['', 'mercado', '//evil.com', '/a//b', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com', '/\t/evil.com', '/a b', '/a"b', null, 3, `/${'a'.repeat(300)}`]
    for (const path of bad) expect(internalPath(path)).toBeNull()
    expect(announcement('x', '20', { action_url: '//evil.com' }).actionUrl).toBeNull()
  })
})
