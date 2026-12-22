-- Búsquedas automáticas del radar de producto cerrado y badges de cumplimiento.

create table if not exists public.sealed_watch_queries (
  id uuid primary key default gen_random_uuid(),
  query text not null,
  source text not null default 'all',
  language text not null default 'ES-LATAM',
  min_price_per_pack_mxn numeric not null default 75,
  max_price_per_pack_mxn numeric not null default 165,
  require_trusted_fulfillment boolean not null default false,
  priority text not null default 'hot',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint sealed_watch_queries_query_check check (char_length(btrim(query)) > 0),
  constraint sealed_watch_queries_source_check check (source in ('all', 'mercadolibre', 'amazon')),
  constraint sealed_watch_queries_language_check check (char_length(btrim(language)) > 0),
  constraint sealed_watch_queries_min_price_check check (min_price_per_pack_mxn > 0),
  constraint sealed_watch_queries_max_price_check check (max_price_per_pack_mxn >= min_price_per_pack_mxn),
  constraint sealed_watch_queries_priority_check check (priority in ('hot', 'normal'))
);

comment on table public.sealed_watch_queries is
  'Búsquedas completas que el radar escanea en Mercado Libre MX y Amazon MX.';
comment on column public.sealed_watch_queries.query is
  'Término completo, por ejemplo Pokemon TCG 30th o Pokemon Delta Reign.';
comment on column public.sealed_watch_queries.min_price_per_pack_mxn is
  'Piso por sobre: descarta estafas y piratería.';
comment on column public.sealed_watch_queries.max_price_per_pack_mxn is
  'Techo por sobre: descarta precios de revendedor.';
comment on column public.sealed_watch_queries.require_trusted_fulfillment is
  'Si es true, solo acepta Full, tienda oficial o Amazon MX.';

create index if not exists sealed_watch_queries_active_priority_idx
  on public.sealed_watch_queries (priority, source)
  where is_active;

alter table public.sealed_watch_queries enable row level security;

drop policy if exists sealed_watch_queries_select_public on public.sealed_watch_queries;
create policy sealed_watch_queries_select_public
  on public.sealed_watch_queries
  for select
  to anon, authenticated
  using (true);

revoke all on table public.sealed_watch_queries from public, anon, authenticated;
grant select on table public.sealed_watch_queries to anon, authenticated;
grant select, insert, update, delete on table public.sealed_watch_queries to service_role;

alter table public.sealed_products
  add column if not exists external_id text,
  add column if not exists seller_badge text,
  add column if not exists fulfillment_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sealed_products_external_id_key'
      and conrelid = 'public.sealed_products'::regclass
  ) then
    alter table public.sealed_products
      add constraint sealed_products_external_id_key unique (external_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'sealed_products_fulfillment_type_check'
      and conrelid = 'public.sealed_products'::regclass
  ) then
    alter table public.sealed_products
      add constraint sealed_products_fulfillment_type_check
      check (
        fulfillment_type is null
        or fulfillment_type in ('full', 'official_store', 'amazon_mx', 'third_party')
      );
  end if;
end $$;

comment on column public.sealed_products.external_id is
  'Id externo para upsert: MLM… de Mercado Libre o ASIN de Amazon.';
comment on column public.sealed_products.seller_badge is
  'Badge de confianza: Tienda Oficial, Full, MercadoLíder o Amazon MX.';
comment on column public.sealed_products.fulfillment_type is
  'full, official_store, amazon_mx o third_party.';

notify pgrst, 'reload schema';
