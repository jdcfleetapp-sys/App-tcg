-- Solicitudes para vender y administradores de la app.

-- 1. Administradores. Nadie la lee ni la escribe desde el cliente: solo is_admin().
create table if not exists public.app_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.app_admins is
  'Cuentas que revisan solicitudes de vendedor. Se administra por SQL.';

alter table public.app_admins enable row level security;
revoke all on table public.app_admins from public, anon, authenticated;
grant select, insert, update, delete on table public.app_admins to service_role;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$fn$;

comment on function public.is_admin() is 'Verdadero si quien llama está en app_admins.';

revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated, service_role;

create or replace function public.can_publish_listings()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $fn$
  select public.is_admin()
    or exists (
      select 1
      from public.profiles as profile
      where profile.id = (select auth.uid())
        and profile.is_verified_seller
    );
$fn$;

-- 2. Nombre de usuario con formato fijo, porque aparece junto a las publicaciones.
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles
  add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_]{3,20}$');

-- 3. Solicitudes. El cliente solo lee; escribe a través de las funciones de abajo.
create table if not exists public.seller_applications (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  status text not null default 'pending',
  seller_type text not null,
  store_name text,
  contact_whatsapp text not null,
  city text not null,
  state text not null,
  address text,
  ships boolean not null default false,
  meets_in_person boolean not null default false,
  facebook_url text,
  instagram_url text,
  website_url text,
  photo_paths text[] not null default '{}',
  about text not null,
  review_note text,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  submitted_at timestamptz not null default now(),
  constraint seller_applications_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint seller_applications_type_check check (seller_type in ('physical', 'online', 'both', 'individual')),
  constraint seller_applications_store_check check (
    seller_type = 'individual' or (store_name is not null and char_length(store_name) between 2 and 80)
  ),
  constraint seller_applications_address_check check (
    (address is null or char_length(address) between 8 and 200)
    and (seller_type not in ('physical', 'both') or address is not null)
  ),
  constraint seller_applications_delivery_check check (ships or meets_in_person),
  constraint seller_applications_facebook_check check (
    facebook_url is null or facebook_url ~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me)/[^[:space:]<>"]{1,200}$'
  ),
  constraint seller_applications_instagram_check check (
    instagram_url is null or instagram_url ~* '^https://(www\.)?instagram\.com/[^[:space:]<>"]{1,100}$'
  ),
  constraint seller_applications_website_check check (
    website_url is null or website_url ~* '^https?://[a-z0-9.-]+\.[a-z]{2,}([/?#][^[:space:]<>"]{0,200})?$'
  ),
  constraint seller_applications_links_check check (
    seller_type = 'individual' or coalesce(facebook_url, instagram_url, website_url) is not null
  ),
  constraint seller_applications_photos_check check (
    cardinality(photo_paths) <= 4
    and (seller_type not in ('physical', 'both') or cardinality(photo_paths) >= 1)
  ),
  constraint seller_applications_whatsapp_check check (contact_whatsapp ~ '^[0-9]{10,15}$'),
  constraint seller_applications_city_check check (char_length(city) between 2 and 80),
  constraint seller_applications_state_check check (char_length(state) between 2 and 80),
  constraint seller_applications_about_check check (char_length(about) between 20 and 600),
  constraint seller_applications_note_check check (review_note is null or char_length(review_note) <= 300)
);

comment on table public.seller_applications is
  'Solicitud de cada usuario para publicar cartas en Mercado. Una por cuenta.';

create index if not exists seller_applications_status_idx
  on public.seller_applications (status, submitted_at);
create index if not exists seller_applications_reviewed_by_idx
  on public.seller_applications (reviewed_by) where reviewed_by is not null;

alter table public.seller_applications enable row level security;
revoke all on table public.seller_applications from public, anon, authenticated;
grant select on table public.seller_applications to authenticated;
grant select, insert, update, delete on table public.seller_applications to service_role;

drop policy if exists seller_applications_select_own on public.seller_applications;
create policy seller_applications_select_own
  on public.seller_applications
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.submit_seller_application(p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  caller uuid := (select auth.uid());
  photos text[] := coalesce(
    (select array_agg(item) from jsonb_array_elements_text(
      case when jsonb_typeof(p_data -> 'photo_paths') = 'array' then p_data -> 'photo_paths' else '[]'::jsonb end
    ) as item),
    '{}'
  );
begin
  if caller is null then
    raise exception 'Inicia sesión para enviar la solicitud.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = caller and is_verified_seller) then
    raise exception 'Tu cuenta ya es de vendedor verificado.' using errcode = 'P0001';
  end if;
  -- Cada foto tiene que existir en la carpeta de quien envía.
  if exists (
    select 1 from unnest(photos) as path
    where split_part(path, '/', 1) <> caller::text
      or not exists (select 1 from storage.objects where bucket_id = 'seller-photos' and name = path)
  ) then
    raise exception 'No encontré una de las fotos. Súbela otra vez.' using errcode = 'P0001';
  end if;

  insert into public.seller_applications as current (
    user_id, seller_type, store_name, contact_whatsapp, city, state, address, ships, meets_in_person,
    facebook_url, instagram_url, website_url, photo_paths, about
  )
  values (
    caller,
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
    status = 'pending',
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
    reviewed_by = null,
    reviewed_at = null,
    submitted_at = now();
end;
$fn$;

comment on function public.submit_seller_application(jsonb) is
  'Crea o reenvía la solicitud de quien llama. Siempre queda pendiente.';

create or replace function public.review_seller_application(
  p_user_id uuid,
  p_approve boolean,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede revisar solicitudes.' using errcode = '42501';
  end if;

  update public.seller_applications
  set
    status = case when p_approve then 'approved' else 'rejected' end,
    review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = (select auth.uid()),
    reviewed_at = now()
  where user_id = p_user_id;
  if not found then
    raise exception 'No encontré esa solicitud.' using errcode = 'P0002';
  end if;

  update public.profiles set is_verified_seller = p_approve where id = p_user_id;

  -- Sin verificación, sus cartas dejan de mostrarse.
  if not p_approve then
    update public.market_listings set status = 'paused' where user_id = p_user_id and status = 'active';
  end if;
end;
$fn$;

comment on function public.review_seller_application(uuid, boolean, text) is
  'Solo admin. Aprueba o rechaza; rechazar a un vendedor ya aprobado le quita la verificación y pausa sus publicaciones.';

create or replace function public.list_seller_applications()
returns table (
  user_id uuid,
  email text,
  display_name text,
  username text,
  avatar_url text,
  member_since timestamptz,
  status text,
  seller_type text,
  store_name text,
  contact_whatsapp text,
  city text,
  state text,
  address text,
  ships boolean,
  meets_in_person boolean,
  facebook_url text,
  instagram_url text,
  website_url text,
  photo_paths text[],
  about text,
  review_note text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  trade_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver las solicitudes.' using errcode = '42501';
  end if;
  return query
    select
      application.user_id,
      account.email::text,
      coalesce(account.raw_user_meta_data ->> 'full_name', account.raw_user_meta_data ->> 'name')::text,
      profile.username,
      profile.avatar_url,
      profile.created_at,
      application.status,
      application.seller_type,
      application.store_name,
      application.contact_whatsapp,
      application.city,
      application.state,
      application.address,
      application.ships,
      application.meets_in_person,
      application.facebook_url,
      application.instagram_url,
      application.website_url,
      application.photo_paths,
      application.about,
      application.review_note,
      application.submitted_at,
      application.reviewed_at,
      (select count(*) from public.trades as trade where trade.user_id = application.user_id)
    from public.seller_applications as application
    join public.profiles as profile on profile.id = application.user_id
    join auth.users as account on account.id = application.user_id
    order by (application.status = 'pending') desc, application.submitted_at desc
    limit 200;
end;
$fn$;

comment on function public.list_seller_applications() is 'Solo admin. Solicitudes con los datos de la cuenta.';

create or replace function public.pending_seller_applications()
returns integer
language sql
stable
security definer
set search_path = ''
as $fn$
  select case
    when public.is_admin() then (select count(*)::integer from public.seller_applications where status = 'pending')
  end;
$fn$;

comment on function public.pending_seller_applications() is
  'Solicitudes por revisar si quien llama es admin; null para los demás.';

revoke all on function public.submit_seller_application(jsonb) from public, anon, authenticated;
revoke all on function public.review_seller_application(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.list_seller_applications() from public, anon, authenticated;
revoke all on function public.pending_seller_applications() from public, anon, authenticated;
grant execute on function public.submit_seller_application(jsonb) to authenticated;
grant execute on function public.review_seller_application(uuid, boolean, text) to authenticated;
grant execute on function public.list_seller_applications() to authenticated;
grant execute on function public.pending_seller_applications() to authenticated;

-- 4. Fotos. El plan gratuito da 1 GB: archivos chicos y pocos por persona.
-- `seller-photos` es privado (solo dueño y admin); `avatars` es público.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('seller-photos', 'seller-photos', false, 409600, array['image/webp']::text[]),
  ('avatars', 'avatars', true, 102400, array['image/webp']::text[])
on conflict (id) do nothing;

create or replace function public.my_object_count(p_bucket text)
returns integer
language sql
stable
security definer
set search_path = ''
as $fn$
  select count(*)::integer
  from storage.objects
  where bucket_id = p_bucket
    and (storage.foldername(name))[1] = (select auth.uid())::text;
$fn$;

comment on function public.my_object_count(text) is
  'Archivos propios en un bucket. Las políticas de storage la usan como tope por persona.';

create or replace function public.is_my_submitted_photo(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1 from public.seller_applications
    where user_id = (select auth.uid()) and p_path = any (photo_paths)
  );
$fn$;

comment on function public.is_my_submitted_photo(text) is
  'La foto forma parte de la solicitud enviada, así que no se puede borrar.';

revoke all on function public.my_object_count(text) from public, anon, authenticated;
revoke all on function public.is_my_submitted_photo(text) from public, anon, authenticated;
grant execute on function public.my_object_count(text) to authenticated;
grant execute on function public.is_my_submitted_photo(text) to authenticated;

drop policy if exists seller_photos_select on storage.objects;
create policy seller_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'seller-photos'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin()))
  );

-- 8 = las 4 enviadas más las 4 que pueden reemplazarlas.
drop policy if exists seller_photos_insert_own on storage.objects;
create policy seller_photos_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'seller-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.my_object_count('seller-photos') < 8
  );

drop policy if exists seller_photos_delete_own on storage.objects;
create policy seller_photos_delete_own on storage.objects for delete to authenticated
  using (
    bucket_id = 'seller-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not public.is_my_submitted_photo(name)
  );

drop policy if exists avatars_select_own on storage.objects;
create policy avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.my_object_count('avatars') < 3
  );

drop policy if exists avatars_delete_own on storage.objects;
create policy avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

notify pgrst, 'reload schema';

-- Para nombrar a un administrador:
--   insert into public.app_admins (user_id)
--   select id from auth.users where lower(email) = lower('correo@ejemplo.com')
--   on conflict do nothing;
