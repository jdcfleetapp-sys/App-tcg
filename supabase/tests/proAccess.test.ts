/** Aplica las migraciones reales en un Postgres en memoria y prueba PRO de punta a punta en SQL. Sin red. */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const DIR = fileURLToPath(new URL('../migrations/', import.meta.url))

/** Lo mínimo de Supabase que las migraciones dan por hecho. */
const PLATFORM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;
  create schema extensions; create schema auth; create schema storage; create schema cron;
  grant usage on schema auth, public, extensions, storage to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner uuid, owner_id text, metadata jsonb, created_at timestamptz default now());
  create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'), 1) - 1] $$;
  create table cron.job (jobname text);
  create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
  create function cron.unschedule(text) returns boolean language sql as $$ select true $$;
`

let db: PGlite
let count = 0

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}

async function newUser(): Promise<string> {
  count += 1
  const id = `00000000-0000-4000-8000-${String(count).padStart(12, '0')}`
  await rows('insert into auth.users (id, email) values ($1, $2)', [id, `u${count}@a.test`])
  return id
}

/** Ejecuta como la app: con el rol y la sesión de esa persona. */
async function as<T>(role: 'authenticated' | 'anon' | 'service_role', uid: string | null, work: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${role}; select set_config('test.uid', '${uid ?? ''}', false);`)
  try {
    return await work()
  } finally {
    await db.exec(`reset role; select set_config('test.uid', '', false);`)
  }
}

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString()

type Event = {
  provider?: string; id?: string; at?: string; user: string; external?: string; status?: string; end?: string; cancel?: boolean | null; revoke?: boolean
}

function apply(event: Event): Promise<string> {
  count += 1
  return as('service_role', null, async () => {
    const [row] = await rows<{ result: string }>(
      `select public.apply_store_subscription_event($1,$2,'X',$3,$4,$5,'kardexia_pro_monthly','kardexia_pro','production',$6,$7,$8,$9) as result`,
      [
        event.provider ?? 'apple', event.id ?? `evt_${count}`, event.at ?? day(0), event.user, event.external ?? `tx_${event.user}`,
        event.status ?? 'active', event.end ?? day(30), event.cancel === undefined ? false : event.cancel, event.revoke ?? false,
      ],
    )
    return row!.result
  })
}

function transfer(from: string, to: string, options: { id?: string; at?: string } = {}): Promise<string> {
  count += 1
  return as('service_role', null, async () => {
    const [row] = await rows<{ result: string }>('select public.transfer_store_subscription($1,$2,$3,$4::uuid[],$5::uuid[]) as result', [
      'apple', options.id ?? `tr_${count}`, options.at ?? day(0), [from], [to],
    ])
    return row!.result
  })
}

type Access = { is_pro: boolean; provider: string | null; status: string | null; cancel_at_period_end: boolean; store_product_id: string | null }
const access = async (user: string) => (await rows<Access>('select * from public.pro_access($1)', [user]))[0]!
const stripe = (user: string, status = 'active', end = day(30), cancel = false) =>
  rows(
    `insert into public.subscriptions (user_id, stripe_customer_id, stripe_subscription_id, external_subscription_id, store_product_id, status, current_period_end, cancel_at_period_end)
     values ($1::uuid, 'cus_' || $1::uuid, 'sub_' || $1::uuid, 'sub_' || $1::uuid, 'price_1', $2, $3, $4)`,
    [user, status, end, cancel],
  )
const grant = (user: string, end = day(30)) => rows('insert into public.pro_grants (user_id, expires_at) values ($1, $2)', [user, end])

let legacy: string

before(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } })
  await db.exec(PLATFORM)
  for (const file of readdirSync(DIR).filter((name) => name.endsWith('.sql')).sort()) {
    if (file.startsWith('033')) {
      // Datos como los que ya hay en producción antes de esta migración.
      legacy = await newUser()
      await rows(
        `insert into public.subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end) values ($1, 'cus_old', 'sub_old', 'active', $2)`,
        [legacy, day(20)],
      )
      await grant(legacy)
    }
    await db.exec(readFileSync(`${DIR}${file}`, 'utf8')).catch((error: Error) => {
      throw new Error(`${file}: ${error.message}`)
    })
  }
})

describe('migración', () => {
  it('conserva la suscripción de Stripe y la cortesía', async () => {
    const [row] = await rows('select provider, external_subscription_id, entitlement_id, environment from public.subscriptions where user_id = $1', [legacy])
    assert.deepEqual(row, { provider: 'stripe', external_subscription_id: 'sub_old', entitlement_id: 'kardexia_pro', environment: 'production' })
    assert.equal((await rows('select 1 from public.pro_grants where user_id = $1', [legacy])).length, 1)
    assert.equal((await access(legacy)).provider, 'stripe')
  })
  it('no admite proveedores desconocidos ni la misma compra dos veces', async () => {
    const [a, b] = [await newUser(), await newUser()]
    const add = (user: string, provider: string) =>
      rows(`insert into public.subscriptions (user_id, provider, external_subscription_id) values ($1, $2, 'misma')`, [user, provider])
    await add(a, 'apple')
    await add(b, 'google')
    await assert.rejects(add(b, 'apple'), /subscriptions_provider_external_idx/)
    await assert.rejects(add(b, 'amazon'), /check/)
  })
})

describe('pro_access', () => {
  it('sin nada devuelve una fila gratuita', async () => {
    const free = await access(await newUser())
    assert.deepEqual([free.is_pro, free.provider], [false, null])
  })
  it('reconoce los cuatro orígenes', async () => {
    const [s, a, g, m] = [await newUser(), await newUser(), await newUser(), await newUser()]
    await stripe(s)
    await apply({ user: a })
    await apply({ user: g, provider: 'google' })
    await grant(m)
    for (const [user, provider, product] of [
      [s, 'stripe', 'price_1'], [a, 'apple', 'kardexia_pro_monthly'], [g, 'google', 'kardexia_pro_monthly'], [m, 'manual', null],
    ] as const) {
      const result = await access(user)
      assert.deepEqual([result.is_pro, result.provider, result.status, result.store_product_id], [true, provider, 'active', product])
      assert.equal((await rows<{ pro: boolean }>('select public.user_is_pro($1) as pro', [user]))[0]!.pro, true)
    }
  })
  it('prioridad: vigente, luego pagada, luego la que se renueva y dura más', async () => {
    const paid = await newUser()
    await grant(paid, day(900))
    await apply({ user: paid })
    assert.equal((await access(paid)).provider, 'apple')

    const expired = await newUser()
    await stripe(expired, 'canceled')
    await grant(expired)
    assert.equal((await access(expired)).provider, 'manual')

    const both = await newUser()
    await stripe(both, 'active', day(40), true)
    await apply({ user: both, end: day(10) })
    assert.equal((await access(both)).provider, 'apple')
  })
  it('vencida hace más de 3 días o con otro estado no da PRO', async () => {
    const user = await newUser()
    await apply({ user, end: day(-4) })
    assert.equal((await access(user)).is_pro, false)
    await apply({ user, end: day(-2) })
    assert.equal((await access(user)).is_pro, true)
  })
})

describe('avisos de tienda', () => {
  it('repetido, atrasado o de una cuenta borrada no cambia nada', async () => {
    const user = await newUser()
    assert.equal(await apply({ user, id: 'uno' }), 'applied')
    assert.equal(await apply({ user, id: 'uno', status: 'expired' }), 'duplicate')
    assert.equal(await apply({ user, at: day(-1), status: 'expired' }), 'stale')
    assert.equal((await access(user)).is_pro, true)
    assert.equal(await apply({ user: '99999999-9999-4999-8999-999999999999' }), 'unknown_user')
  })
  it('cancelar conserva PRO; vencer y quedar en pausa lo quitan', async () => {
    const user = await newUser()
    await apply({ user })
    await apply({ user, cancel: true })
    assert.deepEqual([(await access(user)).is_pro, (await access(user)).cancel_at_period_end], [true, true])
    await apply({ user, status: 'expired', end: day(0), cancel: null })
    assert.equal((await access(user)).is_pro, false)
    await apply({ user })
    await apply({ user, status: 'paused', cancel: null })
    assert.equal((await access(user)).is_pro, false)
  })
  it('un reembolso quita PRO y una renovación posterior con el mismo id lo devuelve', async () => {
    const user = await newUser()
    await apply({ user })
    await apply({ user, status: 'canceled', cancel: true, revoke: true })
    assert.equal((await access(user)).is_pro, false)
    const [row] = await rows('select revoked_reason, revoked_at is not null as dated from public.subscriptions where user_id = $1', [user])
    assert.deepEqual(row, { revoked_reason: 'refund', dated: true })
    // Cancelar después del reembolso no lo reactiva.
    await apply({ user, cancel: true })
    assert.equal((await access(user)).is_pro, false)
    await apply({ user })
    assert.equal((await access(user)).is_pro, true)
  })
  it('el fin de la gracia no se acorta con el aviso gemelo', async () => {
    const user = await newUser()
    await apply({ user, end: day(-5) })
    await apply({ user, status: 'past_due', end: day(6), cancel: null })
    await apply({ user, status: 'past_due', end: day(-5), cancel: true })
    assert.deepEqual([(await access(user)).is_pro, (await access(user)).status], [true, 'past_due'])
  })
  it('vencer una compra vieja no toca la nueva', async () => {
    const user = await newUser()
    await apply({ user, provider: 'google', external: 'GPA.1', end: day(1) })
    assert.equal(await apply({ user, provider: 'google', external: 'GPA.2' }), 'applied')
    assert.equal(await apply({ user, provider: 'google', external: 'GPA.1', status: 'expired', cancel: null }), 'superseded')
    assert.equal((await access(user)).is_pro, true)
    assert.equal((await rows('select 1 from public.subscriptions where user_id = $1', [user])).length, 1)
  })
})

describe('TRANSFER', () => {
  const owned = async (user: string) => (await rows('select 1 from public.subscriptions where user_id = $1', [user])).length
  it('cambia de dueño sin duplicar, aunque el destino ya tuviera una', async () => {
    const [from, to] = [await newUser(), await newUser()]
    await apply({ user: from })
    await apply({ user: to, status: 'expired', end: day(-20) })
    assert.equal(await transfer(from, to, { id: 'mover' }), 'applied')
    assert.equal(await transfer(from, to, { id: 'mover' }), 'duplicate')
    assert.deepEqual([(await access(from)).is_pro, (await access(to)).is_pro, await owned(from), await owned(to)], [false, true, 0, 1])
  })
  it('atrasado no deshace un aviso más nuevo, y no toca Stripe', async () => {
    const [from, to] = [await newUser(), await newUser()]
    await stripe(from)
    await apply({ user: from })
    assert.equal(await transfer(from, to, { at: day(-1) }), 'nothing_to_move')
    assert.equal(await transfer(from, to), 'applied')
    assert.equal((await access(from)).provider, 'stripe')
  })
})

describe('controles del servidor con PRO de tienda', () => {
  const addBinder = (user: string, index: number) =>
    rows(`insert into public.binders (user_id, name, share_slug) values ($1, 'c', $2)`, [user, `${user}-${index}`])

  it('carpetas: 5 gratis, sin tope con apple o google', async () => {
    const free = await newUser()
    await as('authenticated', free, async () => {
      for (let index = 0; index < 5; index += 1) await addBinder(free, index)
      await assert.rejects(addBinder(free, 5), /hasta 5 carpetas/)
    })
    for (const provider of ['apple', 'google']) {
      const user = await newUser()
      await apply({ user, provider })
      await as('authenticated', user, async () => {
        for (let index = 0; index < 7; index += 1) await addBinder(user, index)
      })
    }
  })
  it('publicaciones: 15 gratis, 100 con apple o google', async () => {
    const addListing = (user: string) =>
      rows(
        `insert into public.market_listings (user_id, card_id, card_name, language, condition, listing_type, price_mxn, purchase_url)
         values ($1, 'base1-1', 'Alakazam', 'EN', 'NM', 'sale', 100, 'https://tienda.test/a')`,
        [user],
      )
    const fill = async (user: string, amount: number) => {
      await rows('update public.profiles set is_verified_seller = true where id = $1', [user])
      await as('authenticated', user, async () => {
        for (let index = 0; index < amount; index += 1) await addListing(user)
      })
    }
    const free = await newUser()
    await assert.rejects(fill(free, 16), /límite de 15/)
    for (const provider of ['apple', 'google']) {
      const user = await newUser()
      await apply({ user, provider })
      await fill(user, 100)
      await assert.rejects(fill(user, 1), /límite de 100/)
    }
  })
  it('borrar la cuenta borra también la suscripción de tienda', async () => {
    const user = await newUser()
    await apply({ user })
    await rows('delete from auth.users where id = $1', [user])
    assert.equal((await rows('select 1 from public.subscriptions where user_id = $1', [user])).length, 0)
  })
})

describe('permisos', () => {
  it('el cliente no puede escribir ni ver lo ajeno', async () => {
    const [me, other] = [await newUser(), await newUser()]
    await apply({ user: me })
    await apply({ user: other })
    for (const role of ['anon', 'authenticated'] as const) {
      await as(role, me, async () => {
        for (const sql of [
          `insert into public.subscriptions (user_id, provider, external_subscription_id, status) values ('${me}', 'google', 'falsa', 'active')`,
          `update public.subscriptions set provider = 'google', current_period_end = now() + interval '9 years'`,
          `delete from public.subscriptions`,
          `insert into public.subscription_webhook_events (provider, event_id, event_type) values ('apple', 'x', 'x')`,
          `select * from public.subscription_webhook_events`,
          `insert into public.pro_grants (user_id, expires_at) values ('${me}', now() + interval '1 year')`,
          `select * from public.pro_access('${other}')`,
          `select public.apply_store_subscription_event('apple','z','X',now(),'${me}','z','p','kardexia_pro','production','active',now(),false,false)`,
          `select public.transfer_store_subscription('apple','z',now(),array['${other}']::uuid[],array['${me}']::uuid[])`,
        ]) {
          await assert.rejects(rows(sql), /permission denied/, `${role}: ${sql}`)
        }
      })
    }
    await as('authenticated', me, async () => {
      assert.equal((await rows('select user_id from public.subscriptions')).length, 1)
      assert.equal((await rows<Access>('select * from public.my_pro_access()'))[0]!.provider, 'apple')
    })
    await as('anon', null, () => assert.rejects(rows('select * from public.my_pro_access()'), /permission denied/))
  })
  it('el panel de administración distingue Stripe de la tienda', async () => {
    const [admin, user] = [await newUser(), await newUser()]
    await rows('insert into public.app_admins (user_id) values ($1)', [admin])
    await stripe(user, 'canceled')
    await apply({ user, provider: 'google' })
    const [{ email }] = await rows<{ email: string }>('select email from auth.users where id = $1', [user]) as [{ email: string }]
    await as('authenticated', admin, async () => {
      const found = await rows<Record<string, unknown>>('select * from public.admin_find_pro_user($1)', [email])
      assert.equal(found.length, 1)
      assert.deepEqual([found[0]!.is_pro, found[0]!.stripe_status, found[0]!.store_provider, found[0]!.store_status], [true, 'canceled', 'google', 'active'])
    })
  })
})
