-- Ubicación y entregas por publicación, y conteo diario de vistas y clics para vendedores.

-- 1. Publicaciones. `state` y `city` ya existían (007), pero copiaban siempre los de la tienda.
alter table public.market_listings
  add column if not exists state text,
  add column if not exists city text,
  add column if not exists delivery_personal boolean not null default false,
  add column if not exists delivery_shipping boolean not null default true,
  add column if not exists delivery_pickup boolean not null default false;

-- Las que ya existen toman ubicación y entregas de su tienda. Sin triggers, para no mover
-- `updated_at` ni volver a validar publicaciones viejas.
alter table public.market_listings disable trigger user;

update public.market_listings as listing
set
  city = case when nullif(btrim(coalesce(listing.state, '')), '') is null then application.city else listing.city end,
  state = coalesce(nullif(btrim(coalesce(listing.state, '')), ''), application.state),
  delivery_personal = application.meets_in_person,
  delivery_shipping = application.ships or not application.meets_in_person
from public.seller_applications as application
where application.user_id = listing.user_id
  and application.status = 'approved';

update public.market_listings
set ships = delivery_shipping, meets_in_person = delivery_personal
where ships is distinct from delivery_shipping or meets_in_person is distinct from delivery_personal;

alter table public.market_listings enable trigger user;

alter table public.market_listings
  drop constraint if exists market_listings_delivery_check,
  drop constraint if exists market_listings_place_check;
alter table public.market_listings
  add constraint market_listings_delivery_check check (delivery_personal or delivery_shipping or delivery_pickup),
  add constraint market_listings_place_check check (
    (state is null or char_length(state) between 2 and 80) and (city is null or char_length(city) between 2 and 80)
  );

comment on column public.market_listings.state is
  'Estado de México donde está el producto. Vacío al guardar: apply_listing_rules() usa el de la tienda.';
comment on column public.market_listings.delivery_personal is 'Entrega personal.';
comment on column public.market_listings.delivery_shipping is 'Envío nacional.';
comment on column public.market_listings.delivery_pickup is 'Recoger en tienda.';
comment on column public.market_listings.ships is
  'Copia de delivery_shipping, igual que meets_in_person de delivery_personal, para versiones anteriores de la app.';

-- Igual que en 026, salvo ubicación y entregas: ahora las elige el vendedor en cada publicación.
create or replace function public.apply_listing_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  longest constant timestamptz := now() + interval '14 days';
  seller record;
begin
  if tg_op = 'INSERT' then
    new.expires_at := longest;
    new.created_at := now();
  else
    new.expires_at := least(new.expires_at, longest);
    new.created_at := old.created_at;
    new.user_id := old.user_id;
  end if;

  -- Una publicación solo puede apuntar a una carta de las carpetas del propio vendedor.
  if new.binder_card_id is not null and not exists (
    select 1
    from public.binder_cards as card
    join public.binders as binder on binder.id = card.binder_id
    where card.id = new.binder_card_id
      and binder.user_id = new.user_id
  ) then
    raise exception 'Esa carta no pertenece a tus carpetas.' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(new.photos) as photo
    where not starts_with(coalesce(photo ->> 'fullPath', ''), new.user_id::text || '/' || new.id::text || '/')
      or not starts_with(coalesce(photo ->> 'thumbPath', ''), new.user_id::text || '/' || new.id::text || '/')
  ) then
    raise exception 'Una de las fotos no pertenece a esta publicación.' using errcode = 'P0001';
  end if;

  select
    coalesce(application.store_name, '@' || profile.username, 'Vendedor verificado') as store_name,
    application.contact_whatsapp,
    application.city,
    application.state
  into seller
  from public.profiles as profile
  left join public.seller_applications as application
    on application.user_id = profile.id and application.status = 'approved'
  where profile.id = new.user_id;

  new.purchase_url := nullif(btrim(coalesce(new.purchase_url, '')), '');
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.store_name := seller.store_name;
  new.state := nullif(btrim(coalesce(new.state, '')), '');
  new.city := nullif(btrim(coalesce(new.city, '')), '');
  -- Estado y ciudad van juntos: sin estado se usan los dos de la tienda.
  if new.state is null then
    new.state := seller.state;
    new.city := seller.city;
  end if;
  new.ships := new.delivery_shipping;
  new.meets_in_person := new.delivery_personal;
  new.contact_whatsapp := case when new.purchase_url is null then seller.contact_whatsapp end;

  if new.status = 'active' and new.purchase_url is null and new.contact_whatsapp is null then
    raise exception 'Agrega tus datos de tienda para que puedan contactarte por WhatsApp.' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

comment on function public.apply_listing_rules() is
  'Fija la vigencia máxima, copia nombre y WhatsApp de la solicitud aprobada y completa la ubicación si falta.';

-- Igual que en 021, y además mueve las publicaciones que seguían en la ubicación anterior de la tienda.
create or replace function public.update_seller_details(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  caller uuid := (select auth.uid());
  verified public.seller_applications;
  details jsonb := p_data;
begin
  if caller is null or not public.can_publish_listings() then
    raise exception 'Solo los vendedores verificados pueden editar sus datos de tienda.' using errcode = '42501';
  end if;

  -- Nombre, tipo y fotos son lo que se revisó: ya no cambian desde aquí.
  select * into verified from public.seller_applications where user_id = caller and status = 'approved';
  if found then
    details := details || jsonb_build_object(
      'seller_type', verified.seller_type,
      'store_name', verified.store_name,
      'photo_paths', to_jsonb(verified.photo_paths)
    );
  end if;
  perform public.save_seller_application(caller, details, 'approved');

  -- Dispara apply_listing_rules(): el contacto nuevo llega a todas. La ubicación, solo a las que
  -- usaban la de la tienda; vacía, el trigger pone la nueva.
  update public.market_listings
  set
    updated_at = now(),
    city = case when state is not distinct from verified.state and city is not distinct from verified.city then null else city end,
    state = case when state is not distinct from verified.state and city is not distinct from verified.city then null else state end
  where user_id = caller;
end;
$fn$;

-- 2. Catálogo público de una tienda, con las entregas. Cambia lo que devuelve, así que se crea de nuevo.
drop function if exists public.get_store_listings(text);
create function public.get_store_listings(p_slug text)
returns table (
  id uuid,
  user_id uuid,
  category text,
  card_id text,
  card_name text,
  set_name text,
  local_id text,
  official_image_url text,
  language text,
  condition text,
  variant text,
  is_graded boolean,
  grading_company text,
  grade text,
  sealed_type text,
  pack_count integer,
  description text,
  ships boolean,
  meets_in_person boolean,
  delivery_personal boolean,
  delivery_shipping boolean,
  delivery_pickup boolean,
  price_mxn numeric,
  stock integer,
  purchase_url text,
  photos jsonb,
  store_name text,
  city text,
  state text,
  contact_whatsapp text,
  status text,
  expires_at timestamptz,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    listing.id,
    listing.user_id,
    listing.category::text,
    listing.card_id::text,
    listing.card_name::text,
    listing.set_name::text,
    listing.local_id::text,
    listing.official_image_url::text,
    listing.language::text,
    listing.condition::text,
    listing.variant::text,
    listing.is_graded,
    listing.grading_company::text,
    listing.grade::text,
    listing.sealed_type::text,
    listing.pack_count::integer,
    listing.description::text,
    listing.ships,
    listing.meets_in_person,
    listing.delivery_personal,
    listing.delivery_shipping,
    listing.delivery_pickup,
    listing.price_mxn,
    listing.stock::integer,
    listing.purchase_url::text,
    listing.photos,
    listing.store_name::text,
    listing.city::text,
    listing.state::text,
    listing.contact_whatsapp::text,
    listing.status::text,
    listing.expires_at,
    listing.created_at
  from public.get_store(p_slug) as store
  join public.market_listings as listing on listing.user_id = store.seller_id
  where listing.status = 'active'
    and listing.expires_at > now()
  order by listing.created_at desc
  limit 200;
$fn$;

comment on function public.get_store_listings(text) is
  'Publicaciones activas y vigentes de una tienda verificada. No incluye binder_card_id.';

revoke all on function public.get_store_listings(text) from public, anon, authenticated;
grant execute on function public.get_store_listings(text) to anon, authenticated, service_role;

-- 3. Conteo diario. Solo números: no guarda quién vio ni quién hizo clic.
create table if not exists public.listing_stats_daily (
  listing_id uuid not null references public.market_listings (id) on delete cascade,
  day date not null default current_date,
  views integer not null default 0,
  whatsapp_clicks integer not null default 0,
  link_clicks integer not null default 0,
  primary key (listing_id, day),
  constraint listing_stats_daily_counts_check check (views >= 0 and whatsapp_clicks >= 0 and link_clicks >= 0)
);

comment on table public.listing_stats_daily is
  'Vistas y clics por publicación y día. La escribe track_listing_event(); el cliente solo lee lo suyo.';

alter table public.listing_stats_daily enable row level security;
revoke all on table public.listing_stats_daily from public, anon, authenticated;
grant select on table public.listing_stats_daily to authenticated;
grant select, insert, update, delete on table public.listing_stats_daily to service_role;

drop policy if exists listing_stats_daily_select_own on public.listing_stats_daily;
create policy listing_stats_daily_select_own
  on public.listing_stats_daily
  for select
  to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1
      from public.market_listings as listing
      where listing.id = listing_id
        and listing.user_id = (select auth.uid())
    )
  );

create or replace function public.track_listing_event(p_listing_id uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  owner_id uuid;
begin
  -- Un evento que no cuenta se ignora sin error: medir nunca debe estorbar a quien compra.
  if p_event is null or p_event not in ('view', 'whatsapp', 'link') then
    return;
  end if;

  select listing.user_id
  into owner_id
  from public.market_listings as listing
  where listing.id = p_listing_id
    and listing.status = 'active'
    and listing.expires_at > now();

  -- No existe, ya no está vigente o es su propio dueño quien la abre.
  if owner_id is null or owner_id = (select auth.uid()) then
    return;
  end if;

  insert into public.listing_stats_daily as stats (listing_id, day, views, whatsapp_clicks, link_clicks)
  values (
    p_listing_id,
    current_date,
    (p_event = 'view')::integer,
    (p_event = 'whatsapp')::integer,
    (p_event = 'link')::integer
  )
  on conflict (listing_id, day) do update
  set
    views = stats.views + excluded.views,
    whatsapp_clicks = stats.whatsapp_clicks + excluded.whatsapp_clicks,
    link_clicks = stats.link_clicks + excluded.link_clicks;
end;
$fn$;

comment on function public.track_listing_event(uuid, text) is
  'Suma 1 a view, whatsapp o link del día. Ignora publicaciones no vigentes y al propio dueño.';

create or replace function public.get_seller_stats_summary(p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  with per_listing as (
    select
      stats.listing_id,
      sum(stats.views) as views,
      sum(stats.whatsapp_clicks) as whatsapp_clicks,
      sum(stats.link_clicks) as link_clicks
    from public.listing_stats_daily as stats
    join public.market_listings as listing on listing.id = stats.listing_id
    where listing.user_id = (select auth.uid())
      and stats.day > current_date - least(greatest(coalesce(p_days, 30), 1), 365)
    group by stats.listing_id
  )
  select jsonb_build_object(
    'total_views', coalesce(sum(views), 0),
    'total_whatsapp_clicks', coalesce(sum(whatsapp_clicks), 0),
    'total_link_clicks', coalesce(sum(link_clicks), 0),
    'listings', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'listing_id', listing_id,
          'views', views,
          'whatsapp_clicks', whatsapp_clicks,
          'link_clicks', link_clicks
        )
      ),
      '[]'::jsonb
    )
  )
  from per_listing;
$fn$;

comment on function public.get_seller_stats_summary(integer) is
  'Vistas y clics de las publicaciones de quien llama en los últimos p_days días (1 a 365): totales y por publicación.';

revoke all on function public.track_listing_event(uuid, text) from public, anon, authenticated;
revoke all on function public.get_seller_stats_summary(integer) from public, anon, authenticated;
grant execute on function public.track_listing_event(uuid, text) to anon, authenticated;
grant execute on function public.get_seller_stats_summary(integer) to authenticated;

notify pgrst, 'reload schema';
