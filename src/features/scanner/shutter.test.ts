import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createShutter } from './shutter'

describe('disparador', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('un doble toque toma una sola foto', async () => {
    const busy: boolean[] = []
    const shutter = createShutter((value) => busy.push(value))
    const capture = vi.fn(async () => 'foto')
    const shots = await Promise.all([shutter.shoot(1500, capture), shutter.shoot(1500, capture)])
    expect(shots).toEqual(['foto', null])
    expect(capture).toHaveBeenCalledTimes(1)
    // La foto ya está, pero sigue en enfriamiento.
    await vi.advanceTimersByTimeAsync(1400)
    expect(await shutter.shoot(1500, capture)).toBeNull()
    await vi.advanceTimersByTimeAsync(100)
    expect(await shutter.shoot(1500, capture)).toBe('foto')
    expect(busy).toEqual([true, false, true])
  })

  it('una captura lenta lo mantiene ocupado hasta que entra al lote, sin sumar otra espera', async () => {
    const shutter = createShutter(() => undefined)
    const slow = shutter.shoot(1500, () => new Promise((resolve) => setTimeout(() => resolve('lenta'), 4000)))
    await vi.advanceTimersByTimeAsync(3999)
    expect(shutter.ready()).toBe(false)
    await vi.advanceTimersByTimeAsync(2)
    expect(await slow).toBe('lenta')
    expect(shutter.ready()).toBe(true)
  })

  it('si la captura falla, vuelve a quedar libre', async () => {
    const shutter = createShutter(() => undefined)
    await expect(shutter.shoot(1000, () => Promise.reject(new Error('cámara')))).rejects.toThrow('cámara')
    await vi.advanceTimersByTimeAsync(1000)
    expect(shutter.ready()).toBe(true)
  })
})
