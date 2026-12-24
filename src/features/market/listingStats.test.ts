import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const events = () => rpc.mock.calls.map(([, args]) => `${args.p_event}:${args.p_listing_id}`)
/** Cargar el módulo de nuevo equivale a recargar la página: solo queda lo que guardó sessionStorage. */
async function load() {
  vi.resetModules()
  return import('../../services/listingStats')
}

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
  })
  rpc.mockReset()
  rpc.mockResolvedValue({ data: null, error: null })
})

describe('trackListingEvent', () => {
  it('cuenta cada evento una vez por publicación, también tras recargar', async () => {
    const first = await load()
    first.trackListingEvent('a', 'view')
    first.trackListingEvent('a', 'view')
    first.trackListingEvent('a', 'whatsapp')
    first.trackListingEvent('b', 'view')
    await flush()
    const second = await load()
    second.trackListingEvent('a', 'view')
    second.trackListingEvent('a', 'link')
    expect(events()).toEqual(['view:a', 'whatsapp:a', 'view:b', 'link:a'])
  })

  it('no lanza si falla la red o la base, y deja contarlo después', async () => {
    const { trackListingEvent } = await load()
    rpc.mockRejectedValueOnce(new Error('sin red'))
    expect(() => trackListingEvent('a', 'view')).not.toThrow()
    await flush()
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    trackListingEvent('a', 'view')
    await flush()
    trackListingEvent('a', 'view')
    await flush()
    trackListingEvent('a', 'view')
    expect(rpc).toHaveBeenCalledTimes(3)
  })

  it('sigue sin repetir si el navegador bloquea sessionStorage', async () => {
    const blocked = () => {
      throw new Error('bloqueado')
    }
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked })
    const { trackListingEvent } = await load()
    trackListingEvent('a', 'view')
    trackListingEvent('a', 'view')
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})

describe('getSellerStats', () => {
  it('lee totales y desglose, y aguanta una respuesta vacía', async () => {
    const { getSellerStats } = await load()
    rpc.mockResolvedValueOnce({
      data: {
        total_views: 7,
        total_whatsapp_clicks: 2,
        total_link_clicks: 0,
        listings: [{ listing_id: 'a', views: 7, whatsapp_clicks: 2, link_clicks: 0 }],
      },
      error: null,
    })
    const stats = await getSellerStats()
    expect(stats.totals).toEqual({ views: 7, whatsappClicks: 2, linkClicks: 0 })
    expect(stats.byListing.get('a')?.views).toBe(7)
    expect((await getSellerStats()).byListing.size).toBe(0)
  })
})
