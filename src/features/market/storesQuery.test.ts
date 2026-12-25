import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({ rpc: [] as string[], from: [] as string[], data: [] as unknown[], error: null as { message: string } | null }))

vi.mock('../../lib/supabase', () => {
  const query = {
    order: () => query,
    range: async (from: number, to: number) => ({ data: calls.data.slice(from, to + 1), error: calls.error }),
  }
  return {
    supabase: {
      rpc: (name: string) => (calls.rpc.push(name), query),
      from: (name: string) => (calls.from.push(name), query),
    },
  }
})

const { listStores } = await import('../../services/stores')

const row = (index: number, patch: Record<string, unknown> = {}) => ({
  seller_id: `u${index}`,
  store_slug: `tienda-${index}`,
  store_name: ` Tienda ${index} `,
  avatar_url: null,
  store_logo_url: null,
  city: 'Mérida',
  state: 'Yucatán',
  ships: true,
  meets_in_person: false,
  active_listings: 2,
  last_listing_at: '2026-12-20T00:00:00+00:00',
  ...patch,
})

describe('listStores', () => {
  beforeEach(() => Object.assign(calls, { rpc: [], from: [], data: [], error: null }))

  it('hace una sola consulta sin importar cuántas tiendas haya', async () => {
    calls.data = Array.from({ length: 60 }, (_, index) => row(index))
    expect(await listStores()).toHaveLength(60)
    expect(calls.rpc).toEqual(['list_stores'])
    expect(calls.from).toEqual([])
  })

  it('lee el conteo y deja sin fecha a la tienda sin publicaciones', async () => {
    calls.data = [row(1), row(2, { active_listings: 0, last_listing_at: null, city: null })]
    const [first, second] = await listStores()
    expect(first).toEqual({
      sellerId: 'u1', slug: 'tienda-1', name: 'Tienda 1', photoUrl: null, city: 'Mérida', state: 'Yucatán',
      ships: true, meetsInPerson: false, listings: 2, lastListingAt: '2026-12-20T00:00:00+00:00',
    })
    expect(second).toMatchObject({ listings: 0, lastListingAt: null, city: '' })
  })

  it('si falla, avisa en español', async () => {
    calls.error = { message: 'permission denied' }
    await expect(listStores()).rejects.toThrow('No pude cargar las tiendas.')
  })
})
