/** Día de los topes en hora de México y lista de tiendas, sobre las migraciones reales. Sin red. */
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import type { PGlite } from '@electric-sql/pglite'
import { migratedDatabase } from './platform.ts'

let db: PGlite

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

async function as<T>(role: string, work: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${role}`)
  try {
    return await work()
  } finally {
    await db.exec('reset role')
  }
}

before(async () => {
  db = await migratedDatabase()
})

const mexicoDay = async (at: string) => (await rows<{ day: string }>('select public.mexico_day($1::timestamptz)::text as day', [at]))[0]!.day

describe('mexico_day', () => {
  it('de 18:00 a 23:59 en México sigue siendo hoy, aunque en UTC ya sea mañana', async () => {
    assert.equal(await mexicoDay('2026-12-25T23:59:59Z'), '2026-12-25') // 17:59:59
    assert.equal(await mexicoDay('2026-12-26T00:00:00Z'), '2026-12-25') // 18:00
    assert.equal(await mexicoDay('2026-12-26T05:59:59Z'), '2026-12-25') // 23:59:59
    assert.equal(await mexicoDay('2026-12-26T06:00:00Z'), '2026-12-26') // 00:00
  })

  it('no cambia en verano y coincide con el calendario al cambiar de año', async () => {
    assert.equal(await mexicoDay('2026-07-02T05:59:59Z'), '2026-07-01')
    assert.equal(await mexicoDay('2026-07-02T06:00:00Z'), '2026-07-02')
    assert.equal(await mexicoDay('2027-01-01T03:00:00Z'), '2026-12-31')
  })
})

describe('topes diarios', () => {
  it('cuentan en el día de México y vuelven a cero con el siguiente', async () => {
    const use = () => rows<{ used: number | null }>(`select public.consume_daily_quota('user:a', 2) as used`)
    await as('service_role', async () => {
      assert.deepEqual([(await use())[0]!.used, (await use())[0]!.used, (await use())[0]!.used], [1, 2, null])
      await rows(`select public.consume_scan_quota('user:b')`)
      await rows(`insert into public.scan_quota (subject, scan_count) values ('user:c', 1)`)
    })
    const [saved] = await rows('select count(*)::int as total, bool_and(scan_date = public.mexico_day()) as mexico from public.scan_quota')
    assert.deepEqual(saved, { total: 3, mexico: true })
    // Al pasar la medianoche lo usado queda en el día anterior.
    await rows(`update public.scan_quota set scan_date = scan_date - 1 where subject = 'user:a'`)
    assert.equal((await as('service_role', use))[0]!.used, 1)
  })

  it('ninguna función de topes o estadísticas se quedó con el día UTC', async () => {
    const left = await rows<{ proname: string }>(
      `select proname from pg_proc where pronamespace = 'public'::regnamespace and prosrc ilike '%current_date%' order by 1`,
    )
    // El historial de precios sí es por día UTC.
    assert.deepEqual(left.map((row) => row.proname), ['record_card_price_snapshot', 'snapshot_cached_prices'])
  })

  it('las estadísticas del administrador terminan en el día de México', async () => {
    await db.exec(`insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'admin@a.test');
      insert into public.app_admins (user_id) values ('00000000-0000-4000-8000-0000000000aa');
      insert into public.scan_quota (subject, scan_count) values ('global:scan', 7);
      select set_config('test.uid', '00000000-0000-4000-8000-0000000000aa', false);`)
    const [row] = await rows<{ stats: { ai: { scans_today: number }; daily_series: { day: string; scans: number; new_users: number }[] }; today: string }>(
      'select public.get_admin_stats(7) as stats, public.mexico_day()::text as today',
    )
    await db.exec(`select set_config('test.uid', '', false)`)
    assert.equal(row!.stats.ai.scans_today, 7)
    assert.equal(row!.stats.daily_series.length, 7)
    const last = row!.stats.daily_series.at(-1)!
    assert.deepEqual([last.day, last.scans, last.new_users], [row!.today, 7, 1])
  })
})

describe('list_stores', () => {
  it('trae las mismas tiendas que get_store, con sus publicaciones vigentes', async () => {
    const id = (n: number) => `00000000-0000-4000-8000-0000000000b${n}`
    // Se siembra sin disparadores: aquí importa la consulta, no las reglas para publicar.
    await db.exec(`set session_replication_role = replica`)
    for (const n of [1, 2, 3]) {
      await rows('insert into auth.users (id, email) values ($1, $2)', [id(n), `s${n}@a.test`])
      await rows('insert into public.profiles (id, store_slug, is_verified_seller) values ($1, $2, $3)', [id(n), `tienda-${n}`, n !== 3])
      await rows(
        `insert into public.seller_applications (user_id, store_name, seller_type, city, state, about, ships, instagram_url, contact_whatsapp, status) values ($1, $2, 'online', 'Mérida', 'Yucatán', 'Vendo cartas sueltas y producto cerrado en Mérida y con envío.', true, 'https://www.instagram.com/demo', '5215512345678', 'approved')`,
        [id(n), `Tienda ${n}`],
      )
    }
    for (const [status, days] of [['active', 5], ['active', 9], ['active', -1], ['paused', 5]] as const) {
      await rows(
        `insert into public.market_listings (user_id, category, card_id, card_name, set_name, language, condition, price_mxn, stock, store_name, city, state, contact_whatsapp, status, expires_at)
         values ($1, 'card', 'x-1', 'Carta', 'Set', 'EN', 'NM', 10, 1, 'Tienda 1', 'Mérida', 'Yucatán', '5215512345678', $2, now() + make_interval(days => $3))`,
        [id(1), status, days],
      )
    }
    await db.exec(`set session_replication_role = origin`)

    const listed = await as('authenticated', () => rows('select * from public.list_stores() order by store_slug'))
    assert.deepEqual(listed.map((row) => [row.store_slug, row.active_listings, row.last_listing_at !== null]), [
      ['tienda-1', 2, true],
      ['tienda-2', 0, false],
    ])
    for (const row of listed) {
      assert.equal('whatsapp' in row, false)
      const [single] = await rows('select * from public.get_store($1)', [row.store_slug])
      for (const key of ['seller_id', 'store_name', 'avatar_url', 'store_logo_url', 'city', 'state', 'ships', 'meets_in_person']) {
        assert.deepEqual(row[key], single![key], key)
      }
    }
    assert.equal((await rows(`select * from public.get_store('tienda-3')`)).length, 0)
    await assert.rejects(as('anon', () => rows('select * from public.list_stores()')), /permission denied/)
  })
})
