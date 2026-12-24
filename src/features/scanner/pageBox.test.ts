import { describe, expect, it } from 'vitest'
import { boxRegion, eachLimited } from './pageBox'

describe('recorte de una carta dentro de la página', () => {
  it('convierte la posición a píxeles con un margen', () => {
    const region = boxRegion([400, 300, 600, 500], 1000, 2000)
    expect(region?.sx).toBeCloseTo(294)
    expect(region?.sy).toBeCloseTo(788)
    expect(region?.sw).toBeCloseTo(212)
    expect(region?.sh).toBeCloseTo(424)
  })

  it('no se sale de la foto', () => {
    expect(boxRegion([0, 0, 1000, 1000], 900, 1200)).toEqual({ sx: 0, sy: 0, sw: 900, sh: 1200 })
  })

  it('descarta posiciones que no sirven', () => {
    expect(boxRegion(null, 900, 1200)).toBeNull()
    expect(boxRegion([1, 2, 3], 900, 1200)).toBeNull()
    expect(boxRegion([600, 300, 400, 500], 900, 1200)).toBeNull()
    expect(boxRegion([400, 300, 410, 310], 900, 1200)).toBeNull()
  })
})

describe('búsqueda de las cartas de la página', () => {
  it('procesa todas sin pasar del máximo a la vez', async () => {
    const done: number[] = []
    let running = 0
    let peak = 0
    await eachLimited([1, 2, 3, 4, 5, 6, 7, 8, 9], 3, async (item) => {
      running += 1
      peak = Math.max(peak, running)
      await Promise.resolve()
      running -= 1
      done.push(item)
    })
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(peak).toBe(3)
  })
})
