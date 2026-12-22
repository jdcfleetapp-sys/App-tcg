-- Caché global de slabs y país para escalar Mercado.

create table if not exists public.graded_prices_cache (
  cache_key text primary key,
  card_id text not null,
  grading_company text not null,
  grade text not null,
  median_usd numeric,
  sample_count integer not null default 0,
  source text not null default 'pokemonpricetracker',
  updated_at timestamptz not null default now(),
  constraint graded_prices_cache_key_check check (char_length(btrim(cache_key)) > 0),
  constraint graded_prices_cache_card_id_check check (char_length(btrim(card_id)) > 0),
  constraint graded_prices_cache_company_check check (grading_company in ('PSA', 'BGS', 'CGC', 'TAG', 'ACE', 'SGC')),
  constraint graded_prices_cache_grade_check check (char_length(btrim(grade)) > 0),
  constraint graded_prices_cache_median_check check (median_usd is null or median_usd >= 0),
  constraint graded_prices_cache_sample_check check (sample_count >= 0)
);

comment on table public.graded_prices_cache is
  'Caché global de medianas gradeadas. La escribe solo la Edge Function graded-prices.';

create index if not exists graded_prices_cache_card_updated_idx
  on public.graded_prices_cache (card_id, updated_at desc);

alter table public.graded_prices_cache enable row level security;

drop policy if exists graded_prices_cache_select_public on public.graded_prices_cache;
create policy graded_prices_cache_select_public
  on public.graded_prices_cache
  for select
  to anon, authenticated
  using (true);

revoke all on table public.graded_prices_cache from public, anon, authenticated;
grant select on table public.graded_prices_cache to anon, authenticated;
grant select, insert, update, delete on table public.graded_prices_cache to service_role;

alter table public.profiles
  add column if not exists country_code text not null default 'MX';

alter table public.market_listings
  add column if not exists country_code text not null default 'MX';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_country_code_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_country_code_check
      check (country_code ~ '^[A-Z]{2}$');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'market_listings_country_code_check'
      and conrelid = 'public.market_listings'::regclass
  ) then
    alter table public.market_listings
      add constraint market_listings_country_code_check
      check (country_code ~ '^[A-Z]{2}$');
  end if;
end $$;

comment on column public.profiles.country_code is
  'País activo del perfil, ISO 3166-1 alpha-2.';
comment on column public.market_listings.country_code is
  'País del Mercado donde se publicó el anuncio.';

create index if not exists market_listings_country_status_idx
  on public.market_listings (country_code, status);

drop function if exists public.get_card_market_summary(text);

create function public.get_card_market_summary(p_card_id text, p_country_code text default 'MX')
returns table (active_count bigint, min_price_mxn numeric)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select
    count(*)::bigint,
    min(listing.price_mxn)
  from public.market_listings as listing
  where listing.status = 'active'
    and listing.expires_at > now()
    and listing.card_id = p_card_id
    and listing.country_code = coalesce(nullif(btrim(p_country_code), ''), 'MX');
$fn$;

comment on function public.get_card_market_summary(text, text) is
  'Puente del Tracker: copias activas y menor precio en el país pedido.';

revoke all on function public.get_card_market_summary(text, text) from public, anon, authenticated;
grant execute on function public.get_card_market_summary(text, text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
