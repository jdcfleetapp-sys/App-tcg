-- Kardexia PRO: una sola suscripción. Stripe manda; esta tabla es la copia que escribe el webhook.

create table public.subscriptions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text unique,
  status text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- Suscripción a la que se le quitó PRO por un reembolso total o una disputa. Una nueva no queda afectada.
  revoked_subscription_id text,
  revoked_reason text,
  revoked_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint subscriptions_revoked_check check (
    (revoked_subscription_id is null and revoked_reason is null and revoked_at is null)
    or (revoked_subscription_id is not null and revoked_reason in ('refund', 'dispute') and revoked_at is not null)
  )
);

comment on table public.subscriptions is
  'Suscripción PRO por usuario. Solo la escriben las Edge Functions de cobro (service_role).';

alter table public.subscriptions enable row level security;

revoke all on table public.subscriptions from public, anon, authenticated;
grant select on table public.subscriptions to authenticated;
grant select, insert, update, delete on table public.subscriptions to service_role;

create policy subscriptions_select_own on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

-- PRO dado a mano (cortesías, pagos por SPEI). Va aparte: el webhook de Stripe nunca lo toca, ni al revés.
create table public.pro_grants (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  note text,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pro_grants_note_check check (note is null or char_length(btrim(note)) between 1 and 200)
);

comment on table public.pro_grants is
  'PRO otorgado por un administrador hasta una fecha. Solo se escribe con admin_set_user_pro().';

alter table public.pro_grants enable row level security;

revoke all on table public.pro_grants from public, anon, authenticated;
-- La nota y quién lo dio son internos.
grant select (user_id, expires_at) on table public.pro_grants to authenticated;
grant select on table public.pro_grants to service_role;

create policy pro_grants_select_own on public.pro_grants for select to authenticated
  using (user_id = (select auth.uid()));

-- `past_due` conserva el acceso mientras Stripe reintenta el cobro. Los 3 días de margen cubren un
-- webhook atrasado; si nunca llega, el acceso termina solo.
create function public.user_is_pro(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1
    from public.subscriptions
    where user_id = p_user
      and status in ('active', 'trialing', 'past_due')
      and current_period_end > now() - interval '3 days'
      and (revoked_subscription_id is null or stripe_subscription_id is distinct from revoked_subscription_id)
  )
  or exists (
    select 1 from public.pro_grants where user_id = p_user and expires_at > now()
  );
$fn$;

comment on function public.user_is_pro(uuid) is 'Si una cuenta tiene PRO. Solo para las Edge Functions.';

revoke all on function public.user_is_pro(uuid) from public, anon, authenticated;
grant execute on function public.user_is_pro(uuid) to service_role;

create function public.is_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select public.user_is_pro((select auth.uid()));
$fn$;

comment on function public.is_pro() is 'Si quien llama tiene PRO. La usan los topes de carpetas y publicaciones.';

revoke all on function public.is_pro() from public, anon, authenticated;
grant execute on function public.is_pro() to authenticated, service_role;

-- Igual que en 010, sin tope para PRO. Al terminar PRO las carpetas se conservan; solo no se crean más.
create or replace function public.enforce_free_binder_cap()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  free_binder_limit constant integer := 5;
  binder_count integer;
begin
  perform 1
  from public.profiles
  where id = new.user_id
    and id = (select auth.uid())
  for update;

  if not found then
    raise exception 'Perfil no encontrado';
  end if;

  -- is_pro() mira a quien llama, que aquí ya se comprobó que es el dueño.
  if public.is_pro() then
    return new;
  end if;

  select count(*)
  into binder_count
  from public.binders
  where user_id = new.user_id;

  if binder_count >= free_binder_limit then
    raise exception 'Puedes tener hasta % carpetas en la cuenta gratuita.', free_binder_limit
      using errcode = '23514';
  end if;

  return new;
end;
$fn$;

comment on function public.enforce_free_binder_cap() is
  'Rechaza la carpeta número 6 en la cuenta gratuita. PRO no tiene tope.';

-- Igual que en 026, con 100 publicaciones activas para PRO.
create or replace function public.enforce_free_listing_cap()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  active_limit integer := 15;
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

  -- is_admin() e is_pro() miran a quien llama, que aquí ya se comprobó que es el dueño.
  if public.is_admin() then
    return new;
  end if;
  if public.is_pro() then
    active_limit := 100;
  end if;

  select count(*)
  into active_count
  from public.market_listings
  where user_id = new.user_id
    and status = 'active'
    and expires_at > now()
    and id <> new.id;

  if active_count >= active_limit then
    raise exception 'Llegaste a tu límite de % publicaciones activas.', active_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$fn$;

-- Administración de PRO. El correo se busca completo: no sirve para recorrer cuentas.
create function public.admin_find_pro_user(p_email text)
returns table (
  user_id uuid,
  email text,
  username text,
  is_pro boolean,
  stripe_status text,
  stripe_until timestamptz,
  stripe_canceling boolean,
  revoked_reason text,
  grant_until timestamptz,
  grant_note text
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede ver esto.' using errcode = '42501';
  end if;

  return query
  select
    profile.id,
    account.email::text,
    profile.username::text,
    public.user_is_pro(profile.id),
    subscription.status,
    subscription.current_period_end,
    coalesce(subscription.cancel_at_period_end, false),
    case when subscription.revoked_subscription_id = subscription.stripe_subscription_id then subscription.revoked_reason end,
    given.expires_at,
    given.note
  from auth.users as account
  join public.profiles as profile on profile.id = account.id
  left join public.subscriptions as subscription on subscription.user_id = profile.id
  left join public.pro_grants as given on given.user_id = profile.id
  where lower(account.email) = lower(btrim(p_email))
  limit 1;
end;
$fn$;

comment on function public.admin_find_pro_user(text) is 'Solo admin. Estado PRO de la cuenta con ese correo exacto.';

revoke all on function public.admin_find_pro_user(text) from public, anon, authenticated;
grant execute on function public.admin_find_pro_user(text) to authenticated;

create function public.admin_set_user_pro(p_user uuid, p_until date, p_note text default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  today constant date := (now() at time zone 'America/Mexico_City')::date;
  ends_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar PRO.' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'No encontré esa cuenta.' using errcode = 'P0001';
  end if;

  if p_until is null then
    -- Se conserva la fila como registro.
    update public.pro_grants
    set expires_at = now(), granted_by = (select auth.uid()), updated_at = now()
    where user_id = p_user and expires_at > now();
    return null;
  end if;

  if p_until < today or p_until > today + 1830 then
    raise exception 'La fecha tiene que ser de hoy a 5 años.' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) > 200 then
    raise exception 'La nota puede tener hasta 200 caracteres.' using errcode = 'P0001';
  end if;

  -- El día elegido cuenta completo, en hora del centro de México.
  ends_at := (p_until + 1)::timestamp at time zone 'America/Mexico_City';
  insert into public.pro_grants (user_id, expires_at, note, granted_by)
  values (p_user, ends_at, nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()))
  on conflict (user_id) do update
  set expires_at = excluded.expires_at, note = excluded.note, granted_by = excluded.granted_by, updated_at = now();
  return ends_at;
end;
$fn$;

comment on function public.admin_set_user_pro(uuid, date, text) is
  'Solo admin. Da o extiende PRO hasta el final de ese día; con null lo quita. No toca la suscripción de Stripe.';

revoke all on function public.admin_set_user_pro(uuid, date, text) from public, anon, authenticated;
grant execute on function public.admin_set_user_pro(uuid, date, text) to authenticated;

notify pgrst, 'reload schema';
