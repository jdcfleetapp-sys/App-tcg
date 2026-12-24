import { describe, expect, it } from 'vitest'
import { centerRegion, droppedPhoto, fileProblem, sizeProblem } from './galleryPhoto'
import { boxRegion } from './pageBox'

describe('foto de la galería', () => {
  it('Tu foto se recorta con el tamaño real de la imagen, sea vertical, horizontal o captura', () => {
    // La misma carta, al centro de la foto: ocupa la misma proporción en cada una.
    for (const [width, height] of [[3000, 4000], [4000, 3000], [1080, 2340], [960, 960]] as const) {
      const region = boxRegion([400, 400, 600, 600], width, height)!
      expect(region.sx).toBeCloseTo(width * 0.394)
      expect(region.sy).toBeCloseTo(height * 0.394)
      expect(region.sw).toBeCloseTo(width * 0.212)
      expect(region.sh).toBeCloseTo(height * 0.212)
      const edge = boxRegion([800, 800, 1000, 1000], width, height)!
      expect(edge.sx + edge.sw).toBeLessThanOrEqual(width)
      expect(edge.sy + edge.sh).toBeLessThanOrEqual(height)
    }
  })

  it('en 1 carta toma el centro sin deformar', () => {
    for (const [width, height] of [[3000, 4000], [4000, 3000], [1080, 2340]] as const) {
      const { sx, sy, sw, sh } = centerRegion(width, height)
      expect(sw / sh).toBeCloseTo(2.5 / 3.5)
      expect(sx * 2 + sw).toBeCloseTo(width)
      expect(sy * 2 + sh).toBeCloseTo(height)
    }
  })

  it('explica por qué un archivo no sirve', () => {
    expect(fileProblem({ type: 'application/pdf', size: 1000 })).toContain('no es una foto')
    expect(fileProblem({ type: 'image/svg+xml', size: 1000 })).toContain('JPG')
    expect(fileProblem({ type: 'image/jpeg', size: 31 * 1024 * 1024 })).toContain('30 MB')
    expect(fileProblem({ type: 'image/jpeg', size: 0 })).toContain('No pude abrir')
    for (const type of ['image/jpeg', 'image/webp', 'image/heic', '']) expect(fileProblem({ type, size: 5_000_000 })).toBeNull()
    expect(sizeProblem(150, 900)).toContain('muy pequeña')
    expect(sizeProblem(720, 960)).toBeNull()
  })

  it('al pegar o soltar usa la primera foto', () => {
    const text = new File(['a'], 'a.txt', { type: 'text/plain' })
    const photo = new File(['b'], 'b.png', { type: 'image/png' })
    expect(droppedPhoto([text, photo])).toBe(photo)
    expect(droppedPhoto([text])).toBe(text)
    expect(droppedPhoto([])).toBeNull()
  })
})
