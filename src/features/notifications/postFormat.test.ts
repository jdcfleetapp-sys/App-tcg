import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { announcementImageUrl } from '../../lib/trustedAvatar'
import { PostBody } from './PostBody'
import { excerpt, parsePost } from './postFormat'

describe('parsePost', () => {
  it('separa subtítulos, párrafos y viñetas', () => {
    expect(parsePost('Hola\nsegunda línea\n\n## Qué cambia\n- Uno\n- Dos\nCierre\r\n\r\nFin')).toEqual([
      { type: 'paragraph', lines: ['Hola', 'segunda línea'] },
      { type: 'heading', text: 'Qué cambia' },
      { type: 'list', items: ['Uno', 'Dos'] },
      { type: 'paragraph', lines: ['Cierre'] },
      { type: 'paragraph', lines: ['Fin'] },
    ])
  })

  it('deja como texto lo que solo se parece al formato', () => {
    expect(parsePost('#hashtag\n-5 grados\n##\n-')).toEqual([{ type: 'paragraph', lines: ['#hashtag', '-5 grados', '##', '-'] }])
    expect(parsePost(' \n\n')).toEqual([])
  })

  it('no produce HTML a partir del mensaje', () => {
    const evil = '<img src=x onerror=alert(1)>\n\n## <script>alert(1)</script>\n- [x](javascript:alert(1))'
    const html = renderToStaticMarkup(createElement(PostBody, { body: evil }))
    expect(html).not.toMatch(/<(img|script|a)\b/)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('&lt;script&gt;')
  })
})

describe('excerpt', () => {
  it('prefiere el resumen y si no, recorta el mensaje sin marcas', () => {
    expect(excerpt('Corto', 'Largo')).toBe('Corto')
    expect(excerpt(null, '## Título\n- Uno\n- Dos')).toBe('Título Uno, Dos')
    const long = excerpt(null, 'palabra '.repeat(60))
    expect(long.length).toBeLessThanOrEqual(141)
    expect(long).toMatch(/palabra…$/)
  })
})

describe('announcementImageUrl', () => {
  const project = 'https://db.supabase.co'
  const base = `${project}/storage/v1/object/public/announcement-images/`

  it('acepta solo portadas del bucket propio', () => {
    expect(announcementImageUrl(`${base}a1-b2.webp`, project)).toBe(`${base}a1-b2.webp`)
    const bad = [null, '', 'javascript:alert(1)', 'https://evil.test/a.webp', `${base}a.svg`, `${base}a.webp?x=1`, `${base}../avatars/a.webp`, `${base}x/a.webp`, `${project}/storage/v1/object/public/avatars/a.webp`]
    for (const url of bad) expect(announcementImageUrl(url, project)).toBeNull()
  })
})
