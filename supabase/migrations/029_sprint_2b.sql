-- Logo y banner de tienda, estadísticas para administradores, y anuncios y avisos personales.

-- 1. Imágenes de tienda, aparte de la foto personal.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-branding', 'store-branding', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']::text[])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.is_store_branding_url(p_user uuid, p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select p_url is null
    or (
      char_length(p_url) <= 300
      and starts_with(
        p_url,
        'https://ouvqxykjvgbqqvdwcvcq.supabase.co/storage/v1/object/public/store-branding/' || p_user::text || '/'
      )
      and substr(
        p_url,
        char_length('https://ouvqxykjvgbqqvdwcvcq.supabase.co/storage/v1/object/public/store-branding/' || p_user::text || '/') + 1
      ) ~ '^[a-zA-Z0-9-]+\.(webp|jpg|jpeg|png)$'
    );
$fn$;

comment on function public.is_store_branding_url(uuid, text) is
  'Null o una imagen de la carpeta propia en el bucket store-branding. La usan los CHECK de profiles.';

revoke all on function public.is_store_branding_url(uuid, text) from public, anon, authenticated;
-- handle_new_user() inserta en profiles y evalúa los CHECK.
grant execute on function public.is_store_branding_url(uuid, text) to authenticated, service_role, supabase_auth_admin;

alter table public.profiles
  add column if not exists store_logo_url text,
  add column if not exists store_banner_url text;

alter table public.profiles
  drop constraint if exists profiles_store_logo_url_trusted,
  drop constraint if exists profiles_store_banner_url_trusted;
alter table public.profiles
  add constraint profiles_store_logo_url_trusted check (public.is_store_branding_url(id, store_logo_url)),
  add constraint profiles_store_banner_url_trusted check (public.is_store_branding_url(id, store_banner_url));

comment on column public.profiles.store_logo_url is 'Logo de la tienda. Se escribe con set_store_image().';
comment on column public.profiles.store_banner_url is 'Portada de la tienda. Se escribe con set_store_image().';

-- Las columnas no tienen GRANT de UPDATE: así solo una tienda verificada puede cambiarlas.
create or replace function public.set_store_image(p_kind text, p_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  caller uuid := (select auth.uid());
begin
  if caller is null or not public.can_publish_listings() then
    raise exception 'Solo las tiendas verificadas pueden cambiar sus imágenes.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('logo', 'banner') then
    raise exception 'Imagen desconocida.' using errcode = 'P0001';
  end if;
  if not public.is_store_branding_url(caller, p_url) then
    raise exception 'La imagen tiene que ser una subida por tu tienda.' using errcode = 'P0001';
  end if;
  if p_url is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'store-branding'
      and name = caller::text || '/' || substring(p_url from '[^/]+$')
  ) then
    raise exception 'No encontré la imagen. Súbela otra vez.' using errcode = 'P0001';
  end if;

  if p_kind = 'logo' then
    update public.profiles set store_logo_url = p_url where id = caller;
  else
    update public.profiles set store_banner_url = p_url where id = caller;
  end if;
end;
$fn$;

comment on function public.set_store_image(text, text) is
  'Cambia o quita (null) el logo o el banner de la tienda de quien llama. Exige que el archivo exista en su carpeta.';

revoke all on function public.set_store_image(text, text) from public, anon, authenticated;
grant execute on function public.set_store_image(text, text) to authenticated;

-- El bucket es público para leer por enlace; esta política solo deja listar los archivos propios.
drop policy if exists store_branding_select_own on storage.objects;
create policy store_branding_select_own on storage.objects for select to authenticated
  using (bucket_id = 'store-branding' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 6 = logo y banner, más los que los reemplazan antes de borrar los anteriores.
drop policy if exists store_branding_insert_own on storage.objects;
create policy store_branding_insert_own on storage.objects for insert to authenticated
  with check (
    bucket_id = 'store-branding'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.can_publish_listings())
    and public.my_object_count('store-branding') < 6
  );

drop policy if exists store_branding_update_own on storage.objects;
create policy store_branding_update_own on storage.objects for update to authenticated
  using (bucket_id = 'store-branding' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (
    bucket_id = 'store-branding'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.can_publish_listings())
  );

drop policy if exists store_branding_delete_own on storage.objects;
create policy store_branding_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'store-branding' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Cambia lo que devuelve, así que se crea de nuevo. get_store_listings() la usa por nombre y sigue igual.
drop function if exists public.get_store(text);
create function public.get_store(p_slug text)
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
  website_url text,
  store_logo_url text,
  store_banner_url text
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
    application.website_url,
    profile.store_logo_url,
    profile.store_banner_url
  from public.profiles as profile
  join public.seller_applications as application on application.user_id = profile.id
  where profile.store_slug = lower(p_slug)
    and application.status = 'approved'
    and (profile.is_verified_seller or exists (select 1 from public.app_admins where user_id = profile.id));
$fn$;

comment on function public.get_store(text) is
  'Datos públicos de una tienda verificada. Sin filas si no existe o perdió la verificación.';

revoke all on function public.get_store(text) from public, anon, authenticated;
grant execute on function public.get_store(text) to anon, authenticated, service_role;

-- 2. Estadísticas del negocio. Solo totales: no salen correos ni datos de personas.
create or replace function public.get_admin_stats(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  days constant integer := least(greatest(coalesce(p_days, 30), 1), 365);
  since constant timestamptz := now() - make_interval(days => days);
  week constant timestamptz := now() - interval '7 days';
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver las estadísticas.' using errcode = '42501';
  end if;

  with activity as (
    select binder.user_id, binder.created_at as seen_at from public.binders as binder
    union all
    select binder.user_id, card.created_at
    from public.binder_cards as card
    join public.binders as binder on binder.id = card.binder_id
    union all
    select trade.user_id, trade.created_at from public.trades as trade
    union all
    -- El escáner guarda el día, no la hora.
    select profile.id, quota.scan_date::timestamptz + interval '1 day' - interval '1 second'
    from public.scan_quota as quota
    join public.profiles as profile on quota.subject = 'user:' || profile.id::text
    where quota.scan_count > 0
  ),
  events as (
    select
      listing.user_id,
      sum(stats.views) as views,
      sum(stats.whatsapp_clicks) as whatsapp_clicks,
      sum(stats.link_clicks) as link_clicks
    from public.listing_stats_daily as stats
    join public.market_listings as listing on listing.id = stats.listing_id
    where stats.day > current_date - days
    group by listing.user_id
  ),
  active_listings as (
    select user_id, count(*) as total
    from public.market_listings
    where status = 'active' and expires_at > now()
    group by user_id
  ),
  stores as (
    select
      profile.id,
      coalesce(application.store_name, '@' || profile.username, 'Vendedor verificado') as name,
      profile.store_slug
    from public.profiles as profile
    left join public.seller_applications as application
      on application.user_id = profile.id and application.status = 'approved'
    where profile.is_verified_seller
      or (application.user_id is not null and exists (select 1 from public.app_admins where user_id = profile.id))
  ),
  ranking as (
    select
      store.name,
      store.store_slug,
      coalesce(listed.total, 0) as active_listings,
      coalesce(event.views, 0) as views,
      coalesce(event.whatsapp_clicks, 0) as whatsapp_clicks,
      coalesce(event.link_clicks, 0) as link_clicks
    from stores as store
    left join active_listings as listed on listed.user_id = store.id
    left join events as event on event.user_id = store.id
    order by coalesce(event.whatsapp_clicks, 0) + coalesce(event.link_clicks, 0) desc, coalesce(event.views, 0) desc, store.name
    limit 20
  )
  select jsonb_build_object(
    'days', days,
    'users', jsonb_build_object(
      'total', (select count(*) from public.profiles),
      'new_7d', (select count(*) from public.profiles where created_at >= week),
      'new_period', (select count(*) from public.profiles where created_at >= since),
      'active_7d', (select count(distinct user_id) from activity where seen_at >= week),
      'active_period', (select count(distinct user_id) from activity where seen_at >= since)
    ),
    'content', jsonb_build_object(
      'binders', (select count(*) from public.binders),
      'cards', (select coalesce(sum(quantity), 0) from public.binder_cards),
      'watchlist', (select count(*) from public.user_watchlist),
      'trades', (select count(*) from public.trades)
    ),
    'ai', jsonb_build_object(
      'scans_today', (
        select coalesce(sum(scan_count), 0) from public.scan_quota where subject = 'global:scan' and scan_date = current_date
      ),
      'graded_today', (
        select coalesce(sum(scan_count), 0) from public.scan_quota
        where starts_with(subject, 'graded:') and scan_date = current_date
      )
    ),
    'market', jsonb_build_object(
      'stores', (select count(*) from stores),
      'pending', (select count(*) from public.seller_applications where status = 'pending'),
      'active_listings', (select coalesce(sum(total), 0) from active_listings),
      'views', (select coalesce(sum(views), 0) from events),
      'whatsapp_clicks', (select coalesce(sum(whatsapp_clicks), 0) from events),
      'link_clicks', (select coalesce(sum(link_clicks), 0) from events)
    ),
    'ranking', coalesce(
      (select jsonb_agg(to_jsonb(ranking) order by whatsapp_clicks + link_clicks desc, views desc, name) from ranking),
      '[]'::jsonb
    )
  )
  into result;
  return result;
end;
$fn$;

comment on function public.get_admin_stats(integer) is
  'Solo admin. Totales de usuarios, contenido, uso de IA de hoy y Mercado en los últimos p_days días (1 a 365).';

revoke all on function public.get_admin_stats(integer) from public, anon, authenticated;
grant execute on function public.get_admin_stats(integer) to authenticated;

-- 3. Anuncios para todas las cuentas. `action_url` solo admite rutas de la app: nunca otro sitio ni `javascript:`.
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  kind text not null,
  action_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  constraint announcements_kind_check check (kind in ('release', 'announcement', 'maintenance')),
  constraint announcements_text_check check (
    char_length(btrim(title)) between 1 and 120 and char_length(btrim(body)) between 1 and 1000
  ),
  constraint announcements_action_url_check check (
    action_url is null
    or (char_length(action_url) <= 300 and action_url ~ '^/[^[:space:]<>"\\]*$' and position('//' in action_url) = 0)
  )
);

comment on table public.announcements is 'Novedades, notas de versión y avisos de mantenimiento para todas las cuentas.';

create index if not exists announcements_created_idx on public.announcements (created_at desc);

alter table public.announcements enable row level security;
revoke all on table public.announcements from public, anon, authenticated;
grant select, insert, update, delete on table public.announcements to authenticated, service_role;

drop policy if exists announcements_select_current on public.announcements;
create policy announcements_select_current on public.announcements for select to authenticated
  using ((is_active and (expires_at is null or expires_at > now())) or (select public.is_admin()));
drop policy if exists announcements_insert_admin on public.announcements;
create policy announcements_insert_admin on public.announcements for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists announcements_update_admin on public.announcements;
create policy announcements_update_admin on public.announcements for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists announcements_delete_admin on public.announcements;
create policy announcements_delete_admin on public.announcements for delete to authenticated
  using ((select public.is_admin()));

create table if not exists public.announcement_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, announcement_id)
);

comment on table public.announcement_reads is 'Qué anuncios leyó cada persona.';

create index if not exists announcement_reads_announcement_idx on public.announcement_reads (announcement_id);

alter table public.announcement_reads enable row level security;
revoke all on table public.announcement_reads from public, anon, authenticated;
grant select, insert, delete on table public.announcement_reads to authenticated;
grant select, insert, update, delete on table public.announcement_reads to service_role;

drop policy if exists announcement_reads_select_own on public.announcement_reads;
create policy announcement_reads_select_own on public.announcement_reads for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists announcement_reads_insert_own on public.announcement_reads;
create policy announcement_reads_insert_own on public.announcement_reads for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists announcement_reads_delete_own on public.announcement_reads;
create policy announcement_reads_delete_own on public.announcement_reads for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Avisos personales. Solo los crea la base; la persona los lee, los marca y los borra.
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null,
  action_url text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint user_notifications_text_check check (
    char_length(btrim(title)) between 1 and 120
    and char_length(btrim(body)) between 1 and 1000
    and char_length(kind) between 1 and 40
  ),
  constraint user_notifications_action_url_check check (
    action_url is null
    or (char_length(action_url) <= 300 and action_url ~ '^/[^[:space:]<>"\\]*$' and position('//' in action_url) = 0)
  )
);

comment on table public.user_notifications is
  'Avisos de cada persona. Los inserta la base (SECURITY DEFINER o service_role), nunca el cliente.';

create index if not exists user_notifications_user_idx on public.user_notifications (user_id, created_at desc);

alter table public.user_notifications enable row level security;
revoke all on table public.user_notifications from public, anon, authenticated;
grant select, delete, update (read_at) on table public.user_notifications to authenticated;
grant select, insert, update, delete on table public.user_notifications to service_role;

drop policy if exists user_notifications_select_own on public.user_notifications;
create policy user_notifications_select_own on public.user_notifications for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists user_notifications_update_own on public.user_notifications;
create policy user_notifications_update_own on public.user_notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists user_notifications_delete_own on public.user_notifications;
create policy user_notifications_delete_own on public.user_notifications for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Igual que en 027, y además avisa a la persona del resultado.
create or replace function public.review_seller_application(
  p_user_id uuid,
  p_approve boolean,
  p_note text default null,
  p_submitted_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  current_version timestamptz;
  previous_status text;
  reason constant text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede revisar solicitudes.' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'Falta decidir si se aprueba.' using errcode = 'P0001';
  end if;

  select submitted_at, status into current_version, previous_status
  from public.seller_applications
  where user_id = p_user_id
  for update;
  if not found then
    raise exception 'No encontré esa solicitud.' using errcode = 'P0002';
  end if;
  if p_submitted_at is distinct from current_version then
    raise exception 'La solicitud cambió mientras la revisabas. Vuelve a leerla antes de decidir.'
      using errcode = 'P0001';
  end if;

  update public.seller_applications
  set
    status = case when p_approve then 'approved' else 'rejected' end,
    review_note = reason,
    reviewed_by = (select auth.uid()),
    reviewed_at = now()
  where user_id = p_user_id;

  update public.profiles set is_verified_seller = p_approve where id = p_user_id;

  -- Sin verificación, sus cartas dejan de mostrarse.
  if not p_approve then
    update public.market_listings set status = 'paused' where user_id = p_user_id and status = 'active';
  end if;

  insert into public.user_notifications (user_id, kind, action_url, title, body)
  values (
    p_user_id,
    'seller_review',
    '/perfil',
    case
      when p_approve then 'Tu tienda fue aprobada'
      when previous_status = 'approved' then 'Tu tienda ya no está verificada'
      else 'Tu solicitud de vendedor no fue aprobada'
    end,
    case
      when p_approve then 'Ya puedes publicar en Mercado. Agrega el logo y el banner de tu tienda desde tu perfil.'
      when previous_status = 'approved' then 'Pausamos tus publicaciones activas.' || coalesce(' Motivo: ' || reason, '')
      else 'Puedes corregir los datos y enviarla otra vez.' || coalesce(' Motivo: ' || reason, '')
    end
  );
end;
$fn$;

comment on function public.review_seller_application(uuid, boolean, text, timestamptz) is
  'Solo admin. Exige el submitted_at que se revisó y avisa a la persona. Rechazar a un vendedor aprobado le quita la verificación y pausa sus publicaciones.';

notify pgrst, 'reload schema';
