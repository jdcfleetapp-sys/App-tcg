-- El día de los topes y de las estadísticas empieza a las 00:00 de la Ciudad de México, no a las 00:00 UTC (18:00 en
-- México). La app dice «Mañana»: antes el tope volvía a cero esa misma tarde.
-- `list_stores()` reúne las tiendas de Mercado en una consulta. Se puede correr más de una vez.

create or replace function public.mexico_day(p_at timestamptz default now())
returns date
language sql
stable
set search_path = ''
as $$
  select (p_at at time zone 'America/Mexico_City')::date;
$$;

comment on function public.mexico_day(timestamptz) is
  'Día de calendario en la Ciudad de México. Lo usan los topes diarios y las estadísticas por día.';

revoke all on function public.mexico_day(timestamptz) from public, anon, authenticated;
grant execute on function public.mexico_day(timestamptz) to service_role;

alter table public.scan_quota alter column scan_date set default public.mexico_day();
alter table public.listing_stats_daily alter column day set default public.mexico_day();

comment on column public.scan_quota.scan_date is 'Día en hora de la Ciudad de México.';
comment on column public.listing_stats_daily.day is 'Día en hora de la Ciudad de México.';

-- Igual que en 005, salvo el día.
create or replace function public.consume_scan_quota(p_subject text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  next_count integer;
begin
  if p_subject is null or char_length(btrim(p_subject)) = 0 or char_length(btrim(p_subject)) > 80 then
    raise exception 'subject invalid';
  end if;

  insert into public.scan_quota as quota (subject, scan_date, scan_count)
  values (btrim(p_subject), public.mexico_day(), 1)
  on conflict (subject, scan_date)
  do update set scan_count = quota.scan_count + 1
  where quota.scan_count < 40
  returning scan_count into next_count;

  return next_count;
end;
$fn$;

-- Igual que en 026, salvo el día.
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
  values (btrim(p_subject), public.mexico_day(), p_amount)
  on conflict (subject, scan_date)
  do update set scan_count = quota.scan_count + p_amount
  where quota.scan_count + p_amount <= p_limit
  returning scan_count into next_count;

  return next_count;
end;
$fn$;

-- Igual que en 028, salvo el día.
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
    public.mexico_day(),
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
      and stats.day > public.mexico_day() - least(greatest(coalesce(p_days, 30), 1), 365)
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

-- Igual que en 030, salvo el día.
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
  today constant date := public.mexico_day();
  first_day constant date := today - (days - 1);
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
    select profile.id, (quota.scan_date + 1)::timestamp at time zone 'America/Mexico_City' - interval '1 second'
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
    where stats.day > today - days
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
  -- Una fila por día del periodo, en hora de México como los contadores, aunque no haya actividad.
  calendar as (
    select generate_series(first_day, today, interval '1 day')::date as day
  ),
  daily_users as (
    select (created_at at time zone 'America/Mexico_City')::date as day, count(*) as total
    from public.profiles
    where created_at >= first_day::timestamp at time zone 'America/Mexico_City'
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
        select coalesce(sum(scan_count), 0) from public.scan_quota where subject = 'global:scan' and scan_date = today
      ),
      'graded_today', (
        select coalesce(sum(scan_count), 0) from public.scan_quota
        where starts_with(subject, 'graded:') and scan_date = today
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

-- Mismas tiendas que `get_store`, con sus publicaciones vigentes ya contadas. Sin WhatsApp ni redes.
create or replace function public.list_stores()
returns table (
  seller_id uuid,
  store_slug text,
  store_name text,
  avatar_url text,
  store_logo_url text,
  city text,
  state text,
  ships boolean,
  meets_in_person boolean,
  active_listings integer,
  last_listing_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    profile.id,
    profile.store_slug,
    coalesce(application.store_name, '@' || profile.username, 'Vendedor verificado'),
    profile.avatar_url,
    profile.store_logo_url,
    application.city,
    application.state,
    application.ships,
    application.meets_in_person,
    coalesce(active.total, 0)::integer,
    active.last_at
  from public.profiles as profile
  join public.seller_applications as application on application.user_id = profile.id
  left join (
    select listing.user_id, count(*) as total, max(listing.created_at) as last_at
    from public.market_listings as listing
    where listing.status = 'active' and listing.expires_at > now()
    group by listing.user_id
  ) as active on active.user_id = profile.id
  where profile.store_slug is not null
    and application.status = 'approved'
    and (profile.is_verified_seller or exists (select 1 from public.app_admins where user_id = profile.id));
$$;

comment on function public.list_stores() is
  'Tiendas con página pública y sus publicaciones vigentes, para Mercado. No devuelve datos de contacto.';

revoke all on function public.list_stores() from public, anon;
grant execute on function public.list_stores() to authenticated, service_role;

notify pgrst, 'reload schema';
