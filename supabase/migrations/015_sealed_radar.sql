-- Radar de producto cerrado: sobres opcionales, país, prioridad y alertas.

alter table public.sealed_products
  alter column packs_count drop not null;

alter table public.sealed_products
  drop constraint if exists sealed_products_packs_count_check;

alter table public.sealed_products
  add constraint sealed_products_packs_count_check
  check (packs_count is null or packs_count > 0);

alter table public.sealed_products
  add column if not exists country_code text not null default 'MX',
  add column if not exists priority text not null default 'normal',
  add column if not exists in_stock boolean not null default true,
  add column if not exists last_alerted_price_mxn numeric,
  add column if not exists tcgcsv_group_id integer,
  add column if not exists created_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sealed_products_country_code_check'
      and conrelid = 'public.sealed_products'::regclass
  ) then
    alter table public.sealed_products
      add constraint sealed_products_country_code_check
      check (country_code ~ '^[A-Z]{2}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'sealed_products_priority_check'
      and conrelid = 'public.sealed_products'::regclass
  ) then
    alter table public.sealed_products
      add constraint sealed_products_priority_check
      check (priority in ('hot', 'normal'));
  end if;
end $$;

comment on column public.sealed_products.packs_count is
  'Sobres del producto. Null si no se pudo inferir; el costo por sobre no se muestra.';
comment on column public.sealed_products.priority is
  'hot: drop vigilado cada 5 min. normal: catálogo.';
comment on column public.sealed_products.last_alerted_price_mxn is
  'Último precio avisado por Telegram.';

create index if not exists sealed_products_country_priority_updated_idx
  on public.sealed_products (country_code, priority, updated_at desc);

notify pgrst, 'reload schema';
