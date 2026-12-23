-- Página pública de tienda: /tienda/:slug.

-- 1. Dirección de la tienda. Nadie la edita desde el cliente: 019 limita UPDATE por columna.
alter table public.profiles add column if not exists store_slug text;

alter table public.profiles drop constraint if exists profiles_store_slug_format;
alter table public.profiles
  add constraint profiles_store_slug_format check (
    store_slug is null or (char_length(store_slug) <= 60 and store_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
  );
create unique index if not exists profiles_store_slug_key on public.profiles (store_slug);

comment on column public.profiles.store_slug is
  'Dirección pública de la tienda. Se asigna una vez, al aprobar la solicitud, para no romper enlaces compartidos.';

create or replace function public.slugify(p_text text)
returns text
language sql
immutable
set search_path = ''
as $fn$
  select btrim(
    left(
      btrim(
        regexp_replace(
          lower(regexp_replace(normalize(coalesce(p_text, ''), NFD), '[\u0300-\u036f]', '', 'g')),
          '[^a-z0-9]+', '-', 'g'
        ),
        '-'
      ),
      48
    ),
    '-'
  );
$fn$;

comment on function public.slugify(text) is 'Minúsculas, sin acentos y con guiones: `Dragón TCG` → `dragon-tcg`.';

create or replace function public.assign_store_slug(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  base text;
  candidate text;
  suffix integer := 1;
begin
  if exists (select 1 from public.profiles where id = p_user and store_slug is not null) then
    return;
  end if;

  select coalesce(
    nullif(public.slugify(application.store_name), ''),
    nullif(public.slugify(profile.username), ''),
    'vendedor'
  )
  into base
  from public.profiles as profile
  left join public.seller_applications as application on application.user_id = profile.id
  where profile.id = p_user;
  if base is null then
    return;
  end if;

  -- Una asignación a la vez, para que dos tiendas con el mismo nombre no choquen.
  perform pg_advisory_xact_lock(hashtext('store_slug'));
  candidate := base;
  while exists (select 1 from public.profiles where store_slug = candidate) loop
    suffix := suffix + 1;
    candidate := base || '-' || suffix;
  end loop;
  update public.profiles set store_slug = candidate where id = p_user;
end;
$fn$;

comment on function public.assign_store_slug(uuid) is 'Interna: da dirección a una tienda que no tiene. No cambia la que ya existe.';

create or replace function public.assign_slug_on_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform public.assign_store_slug(new.user_id);
  return null;
end;
$fn$;

drop trigger if exists seller_applications_assign_slug on public.seller_applications;
create trigger seller_applications_assign_slug
  after insert or update of status on public.seller_applications
  for each row
  when (new.status = 'approved')
  execute function public.assign_slug_on_approval();

-- 2. Datos públicos. seller_applications sigue cerrada: aquí no salen dirección, fotos, correo ni notas.
create or replace function public.get_store(p_slug text)
returns table (
  seller_id uuid,
  store_slug text,
  store_name text,
  store_type text,
  avatar_url text,
  about text,
  city text,
  state text,
  ships boolean,
  meets_in_person boolean,
  whatsapp text,
  facebook_url text,
  instagram_url text,
  website_url text
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    profile.id,
    profile.store_slug,
    coalesce(application.store_name, '@' || profile.username, 'Vendedor verificado'),
    application.seller_type,
    profile.avatar_url,
    application.about,
    application.city,
    application.state,
    application.ships,
    application.meets_in_person,
    application.contact_whatsapp,
    application.facebook_url,
    application.instagram_url,
    application.website_url
  from public.profiles as profile
  join public.seller_applications as application on application.user_id = profile.id
  where profile.store_slug = lower(p_slug)
    and application.status = 'approved'
    and (profile.is_verified_seller or exists (select 1 from public.app_admins where user_id = profile.id));
$fn$;

comment on function public.get_store(text) is
  'Datos públicos de una tienda verificada. Sin filas si no existe o perdió la verificación.';

revoke all on function public.slugify(text) from public, anon, authenticated;
revoke all on function public.assign_store_slug(uuid) from public, anon, authenticated;
revoke all on function public.assign_slug_on_approval() from public, anon, authenticated;
revoke all on function public.get_store(text) from public, anon, authenticated;
grant execute on function public.get_store(text) to anon, authenticated, service_role;

-- 3. Tiendas que ya estaban aprobadas.
do $do$
declare
  approved record;
begin
  for approved in
    select user_id from public.seller_applications where status = 'approved' order by reviewed_at nulls last, submitted_at
  loop
    perform public.assign_store_slug(approved.user_id);
  end loop;
end;
$do$;

notify pgrst, 'reload schema';
