import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { trimStorageIfNeeded } from '../../lib/storage'
import { chooseCard, type ScanItem } from './scanBatch'
import { activeScanMode, savedScanMode, saveScanMode } from './scanMode'
import { dropPhoto, keepOnlyPhotos, keepPhoto, livePhoto } from './scanPhotos'

describe('modo del escáner', () => {
  const data = new Map<string, string>()
  beforeEach(() => {
    data.clear()
    vi.stubGlobal('localStorage', {
      get length() {
        return data.size
      },
      key: (index: number) => [...data.keys()][index] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('empieza en 1 carta y recuerda el último modo, también tras limpiar cachés', () => {
    expect(savedScanMode()).toBe('card')
    saveScanMode('page')
    data.set('app_tcg_cache', 'x'.repeat(1_200_000))
    trimStorageIfNeeded()
    expect(savedScanMode()).toBe('page')
    saveScanMode('card')
    expect(savedScanMode()).toBe('card')
  })

  it('Página se restaura al recargar, también antes de confirmar el plan, y solo cae a 1 carta sin PRO', () => {
    saveScanMode('page')
    expect(activeScanMode(savedScanMode(), { ready: false, pro: false })).toBe('page')
    expect(activeScanMode(savedScanMode(), { ready: true, pro: true })).toBe('page')
    expect(activeScanMode(savedScanMode(), { ready: true, pro: false })).toBe('card')
    // Dejar de ser PRO no borra la elección: vuelve si renueva.
    expect(savedScanMode()).toBe('page')
    expect(activeScanMode('card', { ready: true, pro: true })).toBe('card')
  })

  it('un valor desconocido o un navegador sin almacenamiento vuelve a 1 carta', () => {
    data.set('app-tcg.scanMode.v1', 'otro')
    expect(savedScanMode()).toBe('card')
    vi.stubGlobal('localStorage', undefined)
    saveScanMode('page')
    expect(savedScanMode()).toBe('card')
  })
})

describe('Tu foto', () => {
  it('sigue viva hasta que la carta sale del lote, aunque se reemplace la coincidencia', async () => {
    const [first, second] = [keepPhoto('a', new Blob(['a'])), keepPhoto('b', new Blob(['b']))]
    const item = { id: 'a', previewUrl: first, candidates: [], language: 'EN', confidence: 'review' } as unknown as ScanItem
    const chosen = chooseCard(item, { id: 'me06-071' } as Parameters<typeof chooseCard>[1], 'EN')
    expect(chosen.previewUrl).toBe(livePhoto('a'))
    expect(await (await fetch(first)).text()).toBe('a')

    await keepOnlyPhotos(['b'])
    expect(livePhoto('a')).toBeNull()
    expect(livePhoto('b')).toBe(second)
    dropPhoto('b')
    await expect(fetch(second)).rejects.toThrow()
  })
})
