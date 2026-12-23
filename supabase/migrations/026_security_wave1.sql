-- Ola 1 de seguridad. Solo agrega: los permisos que usa el cliente anterior se retiran en la 027,
-- cuando el cliente nuevo ya esté publicado.

-- 1. Publicaciones: igual que en 022, y además la carta citada debe ser de quien publica.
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
    application.state,
    coalesce(application.ships, false) as ships,
    coalesce(application.meets_in_person, false) as meets_in_person
  into seller
  from public.profiles as profile
  left join public.seller_applications as application
    on application.user_id = profile.id and application.status = 'approved'
  where profile.id = new.user_id;

  new.purchase_url := nullif(btrim(coalesce(new.purchase_url, '')), '');
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.store_name := seller.store_name;
  new.city := seller.city;
  new.state := seller.state;
  new.ships := seller.ships;
  new.meets_in_person := seller.meets_in_person;
  new.contact_whatsapp := case when new.purchase_url is null then seller.contact_whatsapp end;

  if new.status = 'active' and new.purchase_url is null and new.contact_whatsapp is null then
    raise exception 'Agrega tus datos de tienda para que puedan contactarte por WhatsApp.' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

-- 2. Igual que en 025, y además no revisa el tope si no cambian el estado ni la vigencia.
create or replace function public.enforce_free_listing_cap()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  free_active_limit constant integer := 15;
  active_count integer;
begin
  -- El tope solo importa si cambia lo que cuenta como activa. Sin esto, borrar una carta de la
  -- carpeta (ON DELETE SET NULL) podía fallar por las publicaciones que la citan.
  if tg_op = 'UPDATE'
    and new.status is not distinct from old.status
    and new.expires_at is not distinct from old.expires_at then
    return new;
  end if;

  if new.status is distinct from 'active' or new.expires_at <= now() then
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

  -- is_admin() mira a quien llama, que aquí ya se comprobó que es el dueño.
  if public.is_admin() then
    return new;
  end if;

  select count(*)
  into active_count
  from public.market_listings
  where user_id = new.user_id
    and status = 'active'
    and expires_at > now()
    and id <> new.id;

  if active_count >= free_active_limit then
    raise exception 'Puedes tener hasta % publicaciones activas en la cuenta gratuita.', free_active_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$fn$;

-- 3. Catálogo público de una tienda, con las mismas condiciones que get_store().
create or replace function public.get_store_listings(p_slug text)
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
grant execute on function public.get_store_listings(text) to anon, authenticated;

-- 4. Carpetas: las nuevas nacen privadas. Las que ya existen no cambian.
alter table public.binders alter column is_public set default false;

create or replace function public.get_public_binder(p_share_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select jsonb_build_object(
    'name', binder.name,
    'share_slug', binder.share_slug,
    'cards', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', card.id,
            'card_id', card.card_id,
            'language', card.language,
            'condition', card.condition,
            'variant', card.variant,
            'quantity', card.quantity,
            'grading_company', card.grading_company,
            'grade', card.grade
          )
          order by card.created_at, card.id
        )
        from public.binder_cards as card
        where card.binder_id = binder.id
      ),
      '[]'::jsonb
    )
  )
  from public.binders as binder
  where binder.share_slug = p_share_slug
    and binder.is_public;
$fn$;

comment on function public.get_public_binder(text) is
  'Carpeta pública por su enlace. Nunca incluye precio pagado, certificado, valor gradeado ni dueño. Null si es privada o no existe.';

revoke all on function public.get_public_binder(text) from public, anon, authenticated;
grant execute on function public.get_public_binder(text) to anon, authenticated;

-- 5. Topes diarios de las Edge Functions, en la misma tabla que el escáner.
create or replace function public.consume_daily_quota(p_subject text, p_limit integer, p_amount integer default 1)
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  next_count integer;
begin
  if p_subject is null or char_length(btrim(p_subject)) not between 1 and 80 then
    raise exception 'subject invalid';
  end if;
  if p_amount is null or p_amount < 1 or p_limit is null then
    raise exception 'amount invalid';
  end if;
  if p_amount > p_limit then
    return null;
  end if;

  insert into public.scan_quota as quota (subject, scan_date, scan_count)
  values (btrim(p_subject), current_date, p_amount)
  on conflict (subject, scan_date)
  do update set scan_count = quota.scan_count + p_amount
  where quota.scan_count + p_amount <= p_limit
  returning scan_count into next_count;

  return next_count;
end;
$fn$;

comment on function public.consume_daily_quota(text, integer, integer) is
  'Reserva p_amount usos del día para un sujeto (global:scan, graded:<id>, prices:<id>). NULL si pasaría el tope.';

revoke all on function public.consume_daily_quota(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_daily_quota(text, integer, integer) to service_role;

notify pgrst, 'reload schema';
