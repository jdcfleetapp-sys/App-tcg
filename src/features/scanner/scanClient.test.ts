import { describe, expect, it } from 'vitest'
import { localLogoUrl } from '@kardexia/shared/data/localLogoFiles'
import { safeGetItem } from '@kardexia/shared/lib/storage'
import { configurePlatform, type KeyValueStore } from '@kardexia/shared/platform/platform'
import { classifyInvokeError, dropFailedScan, readInvokeError, ScanCallError, ScanQuotaError, scanCard, scanPage, selectedHit, toScanRead } from '@kardexia/shared/scanner/scanClient'
import { savedScanMode, saveScanMode } from '@kardexia/shared/scanner/scanMode'
import type { ScanItem } from '@kardexia/shared/scanner/scanBatch'

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

function answer(status: number, body: unknown) {
  return { name: 'FunctionsHttpError', context: new Response(JSON.stringify(body), { status }) }
}

function serverReplies(reply: { data?: unknown; error?: unknown }) {
  const calls: unknown[] = []
  configurePlatform({
    supabase: () =>
      ({
        functions: {
          invoke: async (name: string, options: unknown) => {
            calls.push({ name, options })
            return { data: reply.data ?? null, error: reply.error ?? null }
          },
        },
      }) as never,
  })
  return calls
}

describe('lectura de scan-card', () => {
  it('limpia número, total y confianza como la web', () => {
    const read = toScanRead({ game: 'pokemon', name: ' Charizard ', number: '#004/102', totalInSet: 102, confidence: 'LOW', remaining: 7 })
    expect(read).toMatchObject({ game: 'pokemon', name: 'Charizard', number: '4', totalInSet: 102, unsure: true, remaining: 7, unlimited: false })
  })

  it('una cuenta sin tope no muestra lecturas restantes', () => {
    expect(toScanRead({ game: 'pokemon', name: 'Pikachu', remaining: 3, unlimited: true }).remaining).toBeNull()
  })

  it('descarta números vacíos y lo que no es Pokémon', () => {
    const read = toScanRead({ game: 'magic', name: 'Island', number: 'none', setCode: 'no válido!' })
    expect(read).toMatchObject({ game: 'other', number: null, setCode: null })
  })
})

describe('errores de scan-card en español', () => {
  it('sin red o con tiempo agotado', async () => {
    expect(await readInvokeError({ name: 'FunctionsFetchError' })).toBe('No hay conexión para analizar la imagen.')
    expect(await readInvokeError({ name: 'TimeoutError' })).toMatch(/tardó demasiado/)
    expect(await readInvokeError(null)).toBe('No hay conexión para analizar la imagen.')
  })

  it('usa el texto del servidor y nunca queda vacío', async () => {
    expect(await readInvokeError(answer(403, { error: 'Escanear una página completa es parte de Kardexia PRO.' }))).toMatch(/PRO/)
    expect(await readInvokeError(answer(502, {}))).toBe('Error del servidor al analizar la imagen.')
    expect(await readInvokeError(answer(429, {}))).toBe('Límite diario de escaneos alcanzado')
  })

  it('un 429 no se confunde con falta de red y no deja la toma en el lote', async () => {
    const quota = answer(429, { error: 'Hoy ya usaste las 10 lecturas del escáner.' })
    expect(classifyInvokeError(quota)).toBe('quota')
    expect(await readInvokeError(quota)).toMatch(/10 lecturas/)
    expect(await readInvokeError(quota)).not.toMatch(/No hay conexión/)
    expect(classifyInvokeError({ name: 'FunctionsHttpError', context: { status: 429 } })).toBe('quota')
    expect(dropFailedScan(new ScanQuotaError('tope'))).toBe(true)
    expect(dropFailedScan(new ScanCallError('No hay conexión para analizar la imagen.', 'network'))).toBe(true)
  })

  it('el tope diario llega como ScanQuotaError con el aviso del servidor', async () => {
    serverReplies({ error: answer(429, { error: 'Hoy ya usaste las 10 lecturas del escáner.' }) })
    await expect(scanCard('img', '')).rejects.toSatisfy(
      (error: unknown) => error instanceof ScanQuotaError && error.message === 'Hoy ya usaste las 10 lecturas del escáner.',
    )
    await expect(scanCard('img', '', 'Se apagó el automático.')).rejects.toThrow('Se apagó el automático.')
  })

  it('una página manda el modo y el tamaño, y devuelve las lecturas restantes', async () => {
    const calls = serverReplies({ data: { cards: [{ game: 'pokemon', name: 'Mew', number: '151', box: [0, 0, 500, 330] }], remaining: 4, unlimited: false } })
    const page = await scanPage('img', '1800x1350')
    expect(page).toMatchObject({ remaining: 4, unlimited: false, cards: [{ read: { name: 'Mew', number: '151' }, box: [0, 0, 500, 330] }] })
    expect(calls[0]).toMatchObject({ name: 'scan-card', options: { body: { mode: 'page', cardImageBase64: 'img', imageSize: '1800x1350' } } })
  })

  it('una página sin cartas es un error claro', async () => {
    serverReplies({ data: { cards: [], remaining: 4 } })
    await expect(scanPage('img', '100x100')).rejects.toThrow(/No encontré cartas/)
  })
})

describe('plataforma inyectada', () => {
  it('el modo de escaneo se guarda en el almacenamiento de la app', () => {
    const store = memoryStore()
    configurePlatform({ storage: () => store })
    saveScanMode('page')
    expect(store.data.get('app-tcg.scanMode.v1')).toBe('page')
    expect(savedScanMode()).toBe('page')
    expect(safeGetItem('otra')).toBeNull()
  })

  it('sin almacenamiento todo sigue funcionando', () => {
    configurePlatform({ storage: () => null })
    saveScanMode('page')
    expect(savedScanMode()).toBe('card')
  })

  it('los logos propios salen del origen configurado', () => {
    expect(localLogoUrl('30th.webp')).toBe('/logos/30th.webp')
    configurePlatform({ logoOrigin: 'https://kardexia.app' })
    expect(localLogoUrl('30th.webp')).toBe('https://kardexia.app/logos/30th.webp')
    expect(localLogoUrl('no-existe.webp')).toBeNull()
  })
})

describe('selectedHit', () => {
  it('devuelve el candidato elegido', () => {
    const item = { candidates: [{ id: 'a' }, { id: 'b' }], selectedId: 'b' } as unknown as ScanItem
    expect(selectedHit(item)?.id).toBe('b')
    expect(selectedHit({ ...item, selectedId: 'z' })).toBeNull()
  })
})
