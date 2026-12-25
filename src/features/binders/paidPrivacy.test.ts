import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))

const PRIVATE = ['price_paid_mxn', 'cert_number', 'graded_value_mxn', 'notes']
const folder = 'supabase/migrations'
const migrations = readdirSync(folder)
  .sort()
  .map((name) => readFileSync(`${folder}/${name}`, 'utf8'))

describe('el costo pagado no sale en vistas públicas', () => {
  it('get_public_binder no lo lee en su última versión', () => {
    const bodies = migrations.flatMap((sql) =>
      [...sql.matchAll(/create or replace function public\.get_public_binder[\s\S]*?as (\$\w*\$)([\s\S]*?)\1/gi)].map((match) => match[2]!),
    )
    const latest = bodies.at(-1)!
    expect(latest).toContain('binder_cards')
    for (const column of PRIVATE) expect(latest).not.toContain(column)
    // Tampoco la fila completa, que lo incluiría sin nombrarlo.
    expect(latest).not.toMatch(/to_jsonb\s*\(\s*card\s*\)|card\.\*|row_to_json/i)
  })

  it('la carpeta de /c/:slug lo descarta aunque el servidor llegara a mandarlo', async () => {
    const card = { id: '1', card_id: 'sv03.5-1', language: 'EN', condition: 'NM', variant: 'normal', quantity: 1, grading_company: 'PSA', grade: '10' }
    rpc.mockResolvedValue({
      data: { name: 'Carpeta', share_slug: 'abc', owner_name: null, cards: [{ ...card, price_paid_mxn: 999, cert_number: '123', graded_value_mxn: 5000, notes: 'nota secreta' }] },
      error: null,
    })
    const { getPublicBinder } = await import('../../services/binders')
    const binder = await getPublicBinder('abc')
    expect(binder!.cards[0]).toMatchObject({ card_id: 'sv03.5-1', price_paid_mxn: null, cert_number: null, graded_value_mxn: null, notes: null })
    expect(JSON.stringify(binder)).not.toMatch(/999|5000|123|secreta/)
  })
})
