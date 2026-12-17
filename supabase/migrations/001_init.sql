-- Fase 0: perfiles, carpetas, caché de precios y producto cerrado.
-- pgcrypto ya está en extensions; gen_random_uuid() vive en pg_catalog (PostgreSQL 17).
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.binders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  is_public boolean not null default true,
  share_slug text unique not null,
  created_at timestamptz not null default now()
);

create table public.binder_cards (
  id uuid primary key default gen_random_uuid(),
  binder_id uuid not null references public.binders (id) on delete cascade,
  card_id text not null,
  language text constraint binder_cards_language_check check (language in ('ES-LATAM', 'EN')),
  condition text constraint binder_cards_condition_check check (condition in ('NM', 'LP', 'MP', 'HP', 'DMG')),
  quantity integer not null default 1 constraint binder_cards_quantity_check check (quantity > 0),
  price_paid_mxn numeric,
  created_at timestamptz not null default now()
);

create table public.card_prices_cache (
  card_id text primary key,
  name_en text not null,
  name_es text,
  set_name text,
  local_id text,
  rarity text,
  image_url text,
  tcg_usd numeric,
  cm_eur numeric,
  base_en_mxn numeric,
  latam_mxn numeric,
  confidence text constraint card_prices_cache_confidence_check check (
    confidence in ('Mercado LATAM', 'Referencia Híbrida', 'Estimado ES')
  ),
  updated_at timestamptz not null default now()
);

create table public.sealed_products (
  id uuid primary key default gen_random_uuid(),
  set_name text not null,
  product_name text not null,
  product_type text not null,
  language text not null,
  packs_count integer not null constraint sealed_products_packs_count_check check (packs_count > 0),
  msrp_mxn numeric,
  best_price_mxn numeric,
  store_name text,
  affiliate_url text,
  image_url text,
  updated_at timestamptz not null default now()
);

create index binders_user_id_idx on public.binders (user_id);
create index binder_cards_binder_id_idx on public.binder_cards (binder_id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  insert into public.profiles (id, avatar_url)
  values (
    new.id,
    nullif(
      btrim(
        coalesce(
          new.raw_user_meta_data ->> 'avatar_url',
          new.raw_user_meta_data ->> 'picture'
        )
      ),
      ''
    )
  )
  on conflict (id) do nothing;

  return new;
end;
$fn$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to supabase_auth_admin;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.binders enable row level security;
alter table public.binder_cards enable row level security;
alter table public.card_prices_cache enable row level security;
alter table public.sealed_products enable row level security;

create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (true);

create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy binders_select_public_or_owner
  on public.binders
  for select
  to anon, authenticated
  using (is_public or (select auth.uid()) = user_id);

create policy binders_insert_own
  on public.binders
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy binders_update_own
  on public.binders
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy binders_delete_own
  on public.binders
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy binder_cards_select_public_or_owner
  on public.binder_cards
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and (binder.is_public or binder.user_id = (select auth.uid()))
    )
  );

create policy binder_cards_insert_own
  on public.binder_cards
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and binder.user_id = (select auth.uid())
    )
  );

create policy binder_cards_update_own
  on public.binder_cards
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and binder.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and binder.user_id = (select auth.uid())
    )
  );

create policy binder_cards_delete_own
  on public.binder_cards
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and binder.user_id = (select auth.uid())
    )
  );

create policy card_prices_cache_select_public
  on public.card_prices_cache
  for select
  to anon, authenticated
  using (true);

create policy sealed_products_select_public
  on public.sealed_products
  for select
  to anon, authenticated
  using (true);

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.binders from public, anon, authenticated;
revoke all on table public.binder_cards from public, anon, authenticated;
revoke all on table public.card_prices_cache from public, anon, authenticated;
revoke all on table public.sealed_products from public, anon, authenticated;

grant select on table public.profiles to anon, authenticated;
grant update on table public.profiles to authenticated;

grant select on table public.binders to anon, authenticated;
grant insert, update, delete on table public.binders to authenticated;
-- anon tiene INSERT para que un cliente sin sesión reciba el rechazo de RLS
-- (sin este GRANT el error sería "permission denied", no la política).
grant insert on table public.binders to anon;

grant select on table public.binder_cards to anon, authenticated;
grant insert, update, delete on table public.binder_cards to authenticated;

grant select on table public.card_prices_cache to anon, authenticated;
grant select on table public.sealed_products to anon, authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.binders,
  public.binder_cards,
  public.card_prices_cache,
  public.sealed_products
to service_role;

notify pgrst, 'reload schema';
