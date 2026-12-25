/** Postgres en memoria con las migraciones reales, para probar SQL sin red. */
import { readdirSync, readFileSync } from 'node:fs'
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

/** `before` corre justo antes de cada migración, para sembrar datos como los que ya había en producción. */
export async function migratedDatabase(before?: (file: string, db: PGlite) => Promise<void>): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pgcrypto } })
  await db.exec(PLATFORM)
  for (const file of readdirSync(DIR).filter((name) => name.endsWith('.sql')).sort()) {
    await before?.(file, db)
    await db.exec(readFileSync(`${DIR}${file}`, 'utf8')).catch((error: Error) => {
      throw new Error(`${file}: ${error.message}`)
    })
  }
  return db
}
