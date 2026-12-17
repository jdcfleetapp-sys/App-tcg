-- Intercambios cerrados, mercado P2P y fotos WebP.
-- El Tracker sigue leyendo solo el catálogo y el caché oficial.
-- Plan PRO: sube free_active_limit dentro de enforce_free_listing_cap (hoy 15).

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  counterparty_name text,
  give_percent numeric not null default 100,
  receive_percent numeric not null default 100,
  give_total_mxn numeric not null default 0,
  receive_total_mxn numeric not null default 0,
  cash_diff_mxn numeric not null default 0,
  currency_display text not null default 'MXN',
  notes text,
  synced_binder_id uuid references public.binders (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint trades_give_percent_check check (give_percent > 0 and give_percent <= 200),
  constraint trades_receive_percent_check check (receive_percent > 0 and receive_percent <= 200),
  constraint trades_currency_display_check check (currency_display in ('MXN', 'USD'))
);

comment on table public.trades is
  'Intercambios cerrados del usuario. cash_diff_mxn > 0: el usuario recibe efectivo; < 0: el usuario da efectivo; 0: sin efectivo.';

create index trades_user_created_idx on public.trades (user_id, created_at desc);
create index trades_synced_binder_idx on public.trades (synced_binder_id) where synced_binder_id is not null;

create table public.trade_items (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.trades (id) on delete cascade,
  side text not null,
  card_id text not null,
  card_name text not null,
  set_name text,
  image_url text,
  language text not null,
  condition text not null,
  variant text not null default 'normal',
  quantity integer not null default 1,
  unit_value_mxn numeric not null default 0,
  binder_card_id uuid references public.binder_cards (id) on delete set null,
  photos jsonb not null default '[]'::jsonb,
  constraint trade_items_side_check check (side in ('give', 'receive')),
  constraint trade_items_language_check check (language in ('ES-LATAM', 'EN')),
  constraint trade_items_condition_check check (condition in ('NM', 'LP', 'MP', 'HP', 'DMG')),
  constraint trade_items_variant_check check (char_length(btrim(variant)) > 0),
  constraint trade_items_quantity_check check (quantity > 0),
  constraint trade_items_photos_array check (jsonb_typeof(photos) = 'array')
);

comment on column public.trade_items.photos is
  'Arreglo de fotos {fullPath, thumbPath, fullUrl, thumbUrl, provider}. Vacío si la carta no trae foto física.';

create index trade_items_trade_id_idx on public.trade_items (trade_id);
create index trade_items_binder_card_idx on public.trade_items (binder_card_id) where binder_card_id is not null;

create table public.market_listings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  card_id text not null,
  card_name text not null,
  set_name text,
  local_id text,
  official_image_url text,
  binder_card_id uuid references public.binder_cards (id) on delete set null,
  language text not null,
  condition text not null,
  variant text not null default 'normal',
  listing_type text not null,
  price_mxn numeric,
  photos jsonb not null default '[]'::jsonb,
  city text,
  state text,
  contact_whatsapp text,
  notes text,
  status text not null default 'active',
  expires_at timestamptz not null default (now() + interval '30 days'),
  sold_at timestamptz,
  photos_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint market_listings_language_check check (language in ('ES-LATAM', 'EN')),
  constraint market_listings_condition_check check (condition in ('NM', 'LP', 'MP', 'HP', 'DMG')),
  constraint market_listings_variant_check check (char_length(btrim(variant)) > 0),
  constraint market_listings_type_check check (listing_type in ('sale', 'trade', 'both')),
  constraint market_listings_price_check check (price_mxn is null or price_mxn >= 0),
  constraint market_listings_price_required check (
    (listing_type = 'trade') or (price_mxn is not null and price_mxn > 0)
  ),
  constraint market_listings_photos_array check (
    jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 4
  ),
  constraint market_listings_status_check check (status in ('active', 'sold', 'expired', 'paused'))
);

comment on table public.market_listings is
  'Capa de mercado, separada del catálogo y del precio oficial del Tracker. card_id es el id de TCGdex.';

comment on column public.market_listings.official_image_url is
  'Miniatura oficial de respaldo cuando se borran las fotos físicas tras una venta o la caducidad.';

comment on column public.market_listings.photos is
  'Hasta 4 fotos WebP: {fullPath, thumbPath, fullUrl, thumbUrl, provider}. full = lado largo 1200, thumb = 400.';

create index market_listings_card_active_idx
  on public.market_listings (card_id, price_mxn)
  where status = 'active';

create index market_listings_user_status_idx on public.market_listings (user_id, status);

create index market_listings_expires_idx
  on public.market_listings (expires_at)
  where status = 'active';

create index market_listings_binder_card_idx
  on public.market_listings (binder_card_id)
  where binder_card_id is not null;

alter table public.trades enable row level security;
alter table public.trade_items enable row level security;
alter table public.market_listings enable row level security;

create policy trades_select_own
  on public.trades
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy trades_insert_own
  on public.trades
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy trades_update_own
  on public.trades
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy trades_delete_own
  on public.trades
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy trade_items_select_own
  on public.trade_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.trades as trade
      where trade.id = trade_id
        and trade.user_id = (select auth.uid())
    )
  );

create policy trade_items_insert_own
  on public.trade_items
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.trades as trade
      where trade.id = trade_id
        and trade.user_id = (select auth.uid())
    )
  );

create policy trade_items_update_own
  on public.trade_items
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.trades as trade
      where trade.id = trade_id
        and trade.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.trades as trade
      where trade.id = trade_id
        and trade.user_id = (select auth.uid())
    )
  );

create policy trade_items_delete_own
  on public.trade_items
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.trades as trade
      where trade.id = trade_id
        and trade.user_id = (select auth.uid())
    )
  );

create policy market_listings_select_visible
  on public.market_listings
  for select
  to anon, authenticated
  using (
    (status = 'active' and expires_at > now())
    or (select auth.uid()) = user_id
  );

create policy market_listings_insert_own
  on public.market_listings
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy market_listings_update_own
  on public.market_listings
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy market_listings_delete_own
  on public.market_listings
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Tope de la cuenta gratuita. El número vive aquí para poder subirlo en Plan PRO
-- sin reescribir las políticas.
create function public.enforce_free_listing_cap()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  free_active_limit constant integer := 15;
  active_count integer;
begin
  if new.status is distinct from 'active' then
    return new;
  end if;

  perform 1
  from public.profiles
  where id = new.user_id
    and id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Perfil no encontrado';
  end if;

  select count(*)
  into active_count
  from public.market_listings
  where user_id = new.user_id
    and status = 'active'
    and id <> new.id;

  if active_count >= free_active_limit then
    raise exception 'Puedes tener hasta % publicaciones activas en la cuenta gratuita.', free_active_limit
      using errcode = '23514';
  end if;

  return new;
end;
$fn$;

comment on function public.enforce_free_listing_cap() is
  'Rechaza la publicación activa número 16. free_active_limit = 15 hasta que exista Plan PRO.';

create trigger market_listings_free_cap
  before insert or update on public.market_listings
  for each row
  execute function public.enforce_free_listing_cap();

create function public.touch_market_listing_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  new.updated_at = now();
  return new;
end;
$fn$;

create trigger market_listings_set_updated_at
  before update on public.market_listings
  for each row
  execute function public.touch_market_listing_updated_at();

create function public.get_card_market_summary(p_card_id text)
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
    and listing.card_id = p_card_id;
$fn$;

comment on function public.get_card_market_summary(text) is
  'Puente del Tracker: cuántas copias activas hay y el menor precio, sin devolver listados.';

-- Solo un conteo. SECURITY DEFINER porque trades no es público; no devuelve filas.
create function public.get_seller_trade_count(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $fn$
  select count(*)::bigint
  from public.trades
  where user_id = p_user_id;
$fn$;

comment on function public.get_seller_trade_count(uuid) is
  'Reputación inicial: intercambios cerrados de un perfil. No expone el detalle.';

-- Limpieza semanal (service_role). Programar con pg_cron o una Edge Function:
--   select public.purge_expired_listing_photos();
-- Borra objetos del bucket y vacía photos cuando expires_at < now() - 7 días
-- y photos_deleted_at sigue vacío. También marca activas vencidas como expired.
create function public.purge_expired_listing_photos()
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  removed integer := 0;
begin
  delete from storage.objects as object
  using public.market_listings as listing
  cross join lateral jsonb_array_elements(listing.photos) as photo
  where listing.photos_deleted_at is null
    and listing.expires_at < now() - interval '7 days'
    and jsonb_typeof(listing.photos) = 'array'
    and object.bucket_id = 'listing-photos'
    and object.name in (photo ->> 'fullPath', photo ->> 'thumbPath');

  update public.market_listings
  set
    photos = '[]'::jsonb,
    photos_deleted_at = now(),
    status = case when status = 'active' then 'expired' else status end
  where photos_deleted_at is null
    and expires_at < now() - interval '7 days';

  get diagnostics removed = row_count;
  return removed;
end;
$fn$;

comment on function public.purge_expired_listing_photos() is
  'Cron semanal: borra fotos de publicaciones con expires_at < now() - 7 días y photos_deleted_at null.';

revoke all on function public.enforce_free_listing_cap() from public, anon, authenticated;
revoke all on function public.touch_market_listing_updated_at() from public, anon, authenticated;
revoke all on function public.get_card_market_summary(text) from public, anon, authenticated;
revoke all on function public.get_seller_trade_count(uuid) from public, anon, authenticated;
revoke all on function public.purge_expired_listing_photos() from public, anon, authenticated;

-- El trigger corre como el usuario que escribe. Sin EXECUTE, el INSERT/UPDATE falla.
grant execute on function public.enforce_free_listing_cap() to authenticated, service_role;
grant execute on function public.touch_market_listing_updated_at() to authenticated, service_role;
grant execute on function public.get_card_market_summary(text) to anon, authenticated, service_role;
grant execute on function public.get_seller_trade_count(uuid) to anon, authenticated, service_role;
grant execute on function public.purge_expired_listing_photos() to service_role;

revoke all on table public.trades from public, anon, authenticated;
revoke all on table public.trade_items from public, anon, authenticated;
revoke all on table public.market_listings from public, anon, authenticated;

grant select, insert, update, delete on table public.trades to authenticated;
grant select, insert, update, delete on table public.trade_items to authenticated;
grant select on table public.market_listings to anon, authenticated;
grant insert, update, delete on table public.market_listings to authenticated;

grant select, insert, update, delete on table
  public.trades,
  public.trade_items,
  public.market_listings
to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 524288, array['image/webp']::text[]);

create policy listing_photos_select_public
  on storage.objects
  for select
  to public
  using (bucket_id = 'listing-photos');

create policy listing_photos_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy listing_photos_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy listing_photos_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

notify pgrst, 'reload schema';
