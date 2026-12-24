-- Tope diario de escaneos editable, series por día en las estadísticas y anuncios con resumen, portada y botón.

-- 1. Ajustes de la app. scan-card los lee con service_role.
create table if not exists public.app_settings (
  key text primary key,
  value_int integer,
  updated_at timestamptz not null default now(),
  -- También cubre el UPDATE directo, que no pasa por set_scan_daily_limit().
  constraint app_settings_scan_limit_check check (
    key <> 'scan_global_daily_limit' or (value_int is not null and value_int between 100 and 100000)
  )
);

comment on table public.app_settings is 'Ajustes de operación que un administrador cambia sin desplegar.';

insert into public.app_settings (key, value_int)
values ('scan_global_daily_limit', 1000)
on conflict (key) do nothing;

alter table public.app_settings enable row level security;
revoke all on table public.app_settings from public, anon, authenticated;
grant select, update (value_int, updated_at) on table public.app_settings to authenticated;
grant select, insert, update, delete on table public.app_settings to service_role;

drop policy if exists app_settings_select_admin on public.app_settings;
create policy app_settings_select_admin on public.app_settings for select to authenticated
  using ((select public.is_admin()));
drop policy if exists app_settings_update_admin on public.app_settings;
create policy app_settings_update_admin on public.app_settings for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.set_scan_daily_limit(p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar el tope.' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 100 and 100000 then
    raise exception 'El tope tiene que estar entre 100 y 100,000.' using errcode = 'P0001';
  end if;
  insert into public.app_settings (key, value_int, updated_at)
  values ('scan_global_daily_limit', p_limit, now())
  on conflict (key) do update set value_int = excluded.value_int, updated_at = excluded.updated_at;
  return p_limit;
end;
$fn$;

comment on function public.set_scan_daily_limit(integer) is
  'Solo admin. Cambia el tope diario de escaneos de todas las cuentas (100 a 100,000) y lo devuelve.';

revoke all on function public.set_scan_daily_limit(integer) from public, anon, authenticated;
grant execute on function public.set_scan_daily_limit(integer) to authenticated;

-- 2. Estadísticas: misma función de la 029, con el tope actual y una serie por día.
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
  first_day constant date := current_date - (days - 1);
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
  ),
  -- Una fila por día del periodo, en UTC como los contadores, aunque no haya actividad.
  calendar as (
    select generate_series(first_day, current_date, interval '1 day')::date as day
  ),
  daily_users as (
    select (created_at at time zone 'UTC')::date as day, count(*) as total
    from public.profiles
    where created_at >= first_day::timestamp at time zone 'UTC'
    group by 1
  ),
  daily_ai as (
    select
      scan_date as day,
      sum(scan_count) filter (where subject = 'global:scan') as scans,
      sum(scan_count) filter (where starts_with(subject, 'graded:')) as graded
    from public.scan_quota
    where scan_date >= first_day
    group by scan_date
  ),
  daily_market as (
    select stats.day, sum(stats.views) as views, sum(stats.whatsapp_clicks) as whatsapp_clicks, sum(stats.link_clicks) as link_clicks
    from public.listing_stats_daily as stats
    where stats.day >= first_day
    group by stats.day
  )
  select jsonb_build_object(
    'days', days,
    'scan_global_daily_limit', coalesce(
      (select value_int from public.app_settings where key = 'scan_global_daily_limit'),
      1000
    ),
    'daily_series', (
      select jsonb_agg(
        jsonb_build_object(
          'day', calendar.day,
          'new_users', coalesce(daily_users.total, 0),
          'scans', coalesce(daily_ai.scans, 0),
          'graded_lookups', coalesce(daily_ai.graded, 0),
          'listing_views', coalesce(daily_market.views, 0),
          'whatsapp_clicks', coalesce(daily_market.whatsapp_clicks, 0),
          'link_clicks', coalesce(daily_market.link_clicks, 0)
        )
        order by calendar.day
      )
      from calendar
      left join daily_users on daily_users.day = calendar.day
      left join daily_ai on daily_ai.day = calendar.day
      left join daily_market on daily_market.day = calendar.day
    ),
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
  'Solo admin. Totales, serie diaria sin huecos y tope de escaneos de los últimos p_days días (1 a 365).';

revoke all on function public.get_admin_stats(integer) from public, anon, authenticated;
grant execute on function public.get_admin_stats(integer) to authenticated;

-- 3. Anuncios con resumen, portada y texto del botón. Las portadas viven en un bucket que solo escriben administradores.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('announcement-images', 'announcement-images', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']::text[])
on conflict (id) do update
set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

alter table public.announcements
  add column if not exists summary text,
  add column if not exists image_url text,
  add column if not exists cta_label text;

alter table public.announcements
  drop constraint if exists announcements_text_check,
  drop constraint if exists announcements_extras_check,
  drop constraint if exists announcements_image_url_check;
alter table public.announcements
  add constraint announcements_text_check check (
    char_length(btrim(title)) between 1 and 120 and char_length(btrim(body)) between 1 and 5000
  ),
  add constraint announcements_extras_check check (
    (summary is null or char_length(btrim(summary)) between 1 and 200)
    and (cta_label is null or char_length(btrim(cta_label)) between 1 and 40)
  ),
  add constraint announcements_image_url_check check (
    image_url is null
    or (
      char_length(image_url) <= 300
      and image_url ~ '^https://ouvqxykjvgbqqvdwcvcq\.supabase\.co/storage/v1/object/public/announcement-images/[a-zA-Z0-9-]+\.(webp|jpg|jpeg|png)$'
    )
  );

comment on column public.announcements.summary is 'Texto corto para la campana. Si falta se usa el inicio de body.';
comment on column public.announcements.image_url is 'Portada en el bucket announcement-images.';
comment on column public.announcements.cta_label is 'Texto del botón que abre action_url.';

-- El bucket es público para leer por enlace; esta política solo permite listar.
drop policy if exists announcement_images_select_admin on storage.objects;
create policy announcement_images_select_admin on storage.objects for select to authenticated
  using (bucket_id = 'announcement-images' and (select public.is_admin()));
drop policy if exists announcement_images_insert_admin on storage.objects;
create policy announcement_images_insert_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'announcement-images' and (select public.is_admin()));
drop policy if exists announcement_images_update_admin on storage.objects;
create policy announcement_images_update_admin on storage.objects for update to authenticated
  using (bucket_id = 'announcement-images' and (select public.is_admin()))
  with check (bucket_id = 'announcement-images' and (select public.is_admin()));
drop policy if exists announcement_images_delete_admin on storage.objects;
create policy announcement_images_delete_admin on storage.objects for delete to authenticated
  using (bucket_id = 'announcement-images' and (select public.is_admin()));

notify pgrst, 'reload schema';
