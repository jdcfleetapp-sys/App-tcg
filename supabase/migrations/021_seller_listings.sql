-- Publicaciones de vendedores verificados: cartas y producto sellado, con vigencia de 14 días.

-- 1. Columnas nuevas. `card_name` es el título en ambos casos; `card_id` solo aplica a cartas.
alter table public.market_listings
  add column if not exists category text not null default 'card',
  add column if not exists sealed_type text,
  add column if not exists is_graded boolean not null default false,
  add column if not exists grading_company text,
  add column if not exists grade text,
  add column if not exists stock integer not null default 1,
  add column if not exists purchase_url text,
  add column if not exists store_name text;

alter table public.market_listings
  alter column card_id drop not null,
  alter column condition drop not null,
  alter column listing_type set default 'sale',
  alter column expires_at set default (now() + interval '14 days');

alter table public.market_listings
  drop constraint if exists market_listings_category_check,
  drop constraint if exists market_listings_kind_check,
  drop constraint if exists market_listings_graded_check,
  drop constraint if exists market_listings_stock_check,
  drop constraint if exists market_listings_title_check,
  drop constraint if exists market_listings_purchase_url_check,
  drop constraint if exists market_listings_official_image_check;

alter table public.market_listings
  add constraint market_listings_category_check check (category in ('card', 'sealed')),
  add constraint market_listings_kind_check check (
    case category
      when 'card' then card_id is not null and sealed_type is null and (is_graded or condition is not null)
      else
        card_id is null and condition is null and not is_graded and sealed_type is not null
        and sealed_type in ('ETB', 'Booster Box', 'Booster Bundle', 'UPC', 'Tin / Colección', 'Blister', 'Otro')
    end
  ),
  add constraint market_listings_graded_check check (
    case
      when is_graded then
        condition is null and grading_company is not null and grade is not null
        and grading_company in ('PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'Otra')
        and grade in ('10 Black Label', '10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1')
        and (grade <> '10 Black Label' or grading_company = 'BGS')
      else grading_company is null and grade is null
    end
  ),
  add constraint market_listings_stock_check check (stock between 1 and 999),
  add constraint market_listings_title_check check (char_length(btrim(card_name)) between 2 and 160),
  add constraint market_listings_purchase_url_check check (
    purchase_url is null
    or (char_length(purchase_url) <= 500 and purchase_url ~* '^https?://[a-z0-9.-]+\.[a-z]{2,}([/?#:][^[:space:]<>"]*)?$')
  ),
  add constraint market_listings_official_image_check check (
    official_image_url is null or official_image_url ~* '^https://[^[:space:]<>"]+$'
  );

comment on column public.market_listings.store_name is
  'Nombre verificado del vendedor. Lo escribe apply_listing_rules(): el cliente no puede elegirlo.';
comment on column public.market_listings.contact_whatsapp is
  'WhatsApp verificado, solo si no hay purchase_url. Lo escribe apply_listing_rules().';
comment on column public.market_listings.expires_at is
  'Vigencia de 14 días desde que se crea o renueva. Vencida no se borra: el dueño puede renovarla.';

create index if not exists market_listings_browse_idx
  on public.market_listings (country_code, category, expires_at)
  where status = 'active';

-- 2. Reglas que no dependen del cliente: vigencia, datos del vendedor y dueño de las fotos.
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
  new.store_name := seller.store_name;
  new.city := seller.city;
  new.state := seller.state;
  new.contact_whatsapp := case when new.purchase_url is null then seller.contact_whatsapp end;

  if new.status = 'active' and new.purchase_url is null and new.contact_whatsapp is null then
    raise exception 'Agrega tus datos de tienda para que puedan contactarte por WhatsApp.' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

comment on function public.apply_listing_rules() is
  'Fija la vigencia máxima y copia nombre, ciudad y WhatsApp de la solicitud aprobada.';

revoke all on function public.apply_listing_rules() from public, anon, authenticated;

-- El nombre va antes que market_listings_free_cap: los triggers corren en orden alfabético.
drop trigger if exists market_listings_apply_rules on public.market_listings;
create trigger market_listings_apply_rules
  before insert or update on public.market_listings
  for each row
  execute function public.apply_listing_rules();

-- Mismo tope de 15, pero las vencidas ya no ocupan lugar.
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

-- 3. Solo vendedores verificados o admins escriben, y solo en lo suyo.
drop policy if exists market_listings_update_own on public.market_listings;
create policy market_listings_update_own
  on public.market_listings
  for update
  to authenticated
  using ((select auth.uid()) = user_id and (select public.can_publish_listings()))
  with check ((select auth.uid()) = user_id and (select public.can_publish_listings()));

drop policy if exists market_listings_delete_own on public.market_listings;
create policy market_listings_delete_own
  on public.market_listings
  for delete
  to authenticated
  using ((select auth.uid()) = user_id and (select public.can_publish_listings()));

-- Antes cualquier cuenta podía subir archivos sin límite a este bucket público.
drop policy if exists listing_photos_insert_own on storage.objects;
create policy listing_photos_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'listing-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.can_publish_listings())
    and public.my_object_count('listing-photos') < 400
  );

-- 4. Datos de tienda. El guardado común queda interno; cada RPC decide el estado.
create or replace function public.save_seller_application(p_user uuid, p_data jsonb, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  photos text[] := coalesce(
    (select array_agg(item) from jsonb_array_elements_text(
      case when jsonb_typeof(p_data -> 'photo_paths') = 'array' then p_data -> 'photo_paths' else '[]'::jsonb end
    ) as item),
    '{}'
  );
begin
  -- Cada foto tiene que existir en la carpeta de quien envía.
  if exists (
    select 1 from unnest(photos) as path
    where split_part(path, '/', 1) <> p_user::text
      or not exists (select 1 from storage.objects where bucket_id = 'seller-photos' and name = path)
  ) then
    raise exception 'No encontré una de las fotos. Súbela otra vez.' using errcode = 'P0001';
  end if;

  insert into public.seller_applications as current (
    user_id, status, seller_type, store_name, contact_whatsapp, city, state, address, ships, meets_in_person,
    facebook_url, instagram_url, website_url, photo_paths, about
  )
  values (
    p_user,
    p_status,
    coalesce(p_data ->> 'seller_type', ''),
    nullif(btrim(coalesce(p_data ->> 'store_name', '')), ''),
    regexp_replace(coalesce(p_data ->> 'whatsapp', ''), '[^0-9]', '', 'g'),
    btrim(coalesce(p_data ->> 'city', '')),
    btrim(coalesce(p_data ->> 'state', '')),
    nullif(btrim(coalesce(p_data ->> 'address', '')), ''),
    coalesce(p_data -> 'ships' = 'true'::jsonb, false),
    coalesce(p_data -> 'meets_in_person' = 'true'::jsonb, false),
    nullif(btrim(coalesce(p_data ->> 'facebook_url', '')), ''),
    nullif(btrim(coalesce(p_data ->> 'instagram_url', '')), ''),
    nullif(btrim(coalesce(p_data ->> 'website_url', '')), ''),
    photos,
    btrim(coalesce(p_data ->> 'about', ''))
  )
  on conflict (user_id) do update
  set
    status = excluded.status,
    seller_type = excluded.seller_type,
    store_name = excluded.store_name,
    contact_whatsapp = excluded.contact_whatsapp,
    city = excluded.city,
    state = excluded.state,
    address = excluded.address,
    ships = excluded.ships,
    meets_in_person = excluded.meets_in_person,
    facebook_url = excluded.facebook_url,
    instagram_url = excluded.instagram_url,
    website_url = excluded.website_url,
    photo_paths = excluded.photo_paths,
    about = excluded.about,
    review_note = null,
    reviewed_by = case when excluded.status = 'pending' then null else current.reviewed_by end,
    reviewed_at = case when excluded.status = 'pending' then null else current.reviewed_at end,
    submitted_at = case when excluded.status = 'pending' then now() else current.submitted_at end;
end;
$fn$;

comment on function public.save_seller_application(uuid, jsonb, text) is
  'Interna: valida y guarda la solicitud. Solo la llaman submit_seller_application y update_seller_details.';

create or replace function public.submit_seller_application(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null then
    raise exception 'Inicia sesión para enviar la solicitud.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = caller and is_verified_seller) then
    raise exception 'Tu cuenta ya es de vendedor verificado.' using errcode = 'P0001';
  end if;
  perform public.save_seller_application(caller, p_data, 'pending');
end;
$fn$;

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

  -- Dispara apply_listing_rules() para que sus publicaciones tomen el contacto nuevo.
  update public.market_listings set updated_at = now() where user_id = caller;
end;
$fn$;

comment on function public.update_seller_details(jsonb) is
  'Edita contacto, ubicación, entregas y links de un vendedor verificado y actualiza sus publicaciones.';

revoke all on function public.save_seller_application(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.submit_seller_application(jsonb) from public, anon, authenticated;
revoke all on function public.update_seller_details(jsonb) from public, anon, authenticated;
grant execute on function public.submit_seller_application(jsonb) to authenticated;
grant execute on function public.update_seller_details(jsonb) to authenticated;

notify pgrst, 'reload schema';
