-- PRO desde cualquier origen: Stripe (web), App Store y Google Play (RevenueCat) y cortesías.
-- `subscriptions` pasa a tener una fila por cuenta y proveedor. Las cortesías siguen en `pro_grants`.

alter table public.subscriptions
  add column provider text not null default 'stripe',
  add column external_subscription_id text,
  add column store_product_id text,
  add column entitlement_id text not null default 'pro',
  add column environment text not null default 'production',
  -- Hora del último aviso de tienda aplicado: uno más viejo que llegue tarde no lo pisa.
  add column last_event_at timestamptz;

update public.subscriptions set external_subscription_id = stripe_subscription_id;

alter table public.subscriptions
  alter column stripe_customer_id drop not null,
  drop constraint subscriptions_pkey,
  add primary key (user_id, provider),
  add constraint subscriptions_provider_check check (provider in ('stripe', 'apple', 'google', 'manual')),
  add constraint subscriptions_environment_check check (environment in ('production', 'sandbox')),
  add constraint subscriptions_provider_ids_check check (
    case provider
      when 'stripe' then stripe_customer_id is not null
      else stripe_customer_id is null and stripe_subscription_id is null
        and (provider = 'manual' or external_subscription_id is not null)
    end
  );

create unique index subscriptions_provider_external_idx
  on public.subscriptions (provider, external_subscription_id)
  where external_subscription_id is not null;

comment on table public.subscriptions is
  'Suscripción PRO por cuenta y proveedor. Solo la escriben las Edge Functions de cobro (service_role).';
comment on column public.subscriptions.external_subscription_id is
  'Stripe: igual a stripe_subscription_id. Apple y Google: original_transaction_id de RevenueCat.';

-- Avisos ya procesados. Sin id de usuario: no guarda datos de nadie.
create table public.subscription_webhook_events (
  provider text not null check (provider in ('stripe', 'apple', 'google')),
  event_id text not null check (char_length(event_id) between 1 and 200),
  event_type text not null,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

comment on table public.subscription_webhook_events is
  'Avisos de cobro ya aplicados, para no repetirlos. Solo service_role.';

alter table public.subscription_webhook_events enable row level security;
revoke all on table public.subscription_webhook_events from public, anon, authenticated;
grant select, insert on table public.subscription_webhook_events to service_role;

-- Fuente única de PRO. Siempre devuelve una fila. Orden: lo vigente antes que lo terminado; entre lo vigente,
-- una suscripción antes que una cortesía; entre suscripciones, la que se renueva y la que dura más.
create function public.pro_access(p_user uuid)
returns table (
  is_pro boolean,
  provider text,
  status text,
  current_period_end timestamptz,
  cancel_at_period_end boolean,
  store_product_id text
)
language sql
stable
security definer
set search_path = ''
as $fn$
  with sources as (
    select
      -- `past_due` conserva el acceso mientras se reintenta el cobro. Los 3 días cubren un aviso atrasado.
      coalesce(
        subscription.status in ('active', 'trialing', 'past_due')
          and subscription.current_period_end > now() - interval '3 days'
          and (
            subscription.revoked_subscription_id is null
            or coalesce(subscription.stripe_subscription_id, subscription.external_subscription_id)
              is distinct from subscription.revoked_subscription_id
          ),
        false
      ) as live,
      subscription.provider,
      subscription.status,
      subscription.current_period_end,
      subscription.cancel_at_period_end,
      subscription.store_product_id
    from public.subscriptions as subscription
    where subscription.user_id = p_user and subscription.status is not null
    union all
    select given.expires_at > now(), 'manual', case when given.expires_at > now() then 'active' else 'expired' end,
      given.expires_at, true, null
    from public.pro_grants as given
    where given.user_id = p_user
  )
  select
    coalesce(best.live, false),
    best.provider,
    best.status,
    best.current_period_end,
    coalesce(best.cancel_at_period_end, false),
    best.store_product_id
  from (select 1) as always
  left join lateral (
    select *
    from sources
    order by
      live desc,
      (provider = 'manual'),
      cancel_at_period_end,
      current_period_end desc nulls last,
      provider
    limit 1
  ) as best on true;
$fn$;

comment on function public.pro_access(uuid) is
  'Fuente única de PRO: si la cuenta lo tiene, de qué proveedor y hasta cuándo. Solo para las Edge Functions.';

revoke all on function public.pro_access(uuid) from public, anon, authenticated;
grant execute on function public.pro_access(uuid) to service_role;

create function public.my_pro_access()
returns table (
  is_pro boolean,
  provider text,
  status text,
  current_period_end timestamptz,
  cancel_at_period_end boolean,
  store_product_id text
)
language sql
stable
security definer
set search_path = ''
as $fn$
  select * from public.pro_access((select auth.uid()));
$fn$;

comment on function public.my_pro_access() is 'pro_access() de quien llama.';

revoke all on function public.my_pro_access() from public, anon, authenticated;
grant execute on function public.my_pro_access() to authenticated;

-- is_pro(), los topes de carpetas y publicaciones, `scan-card` y `graded-prices` pasan por aquí.
create or replace function public.user_is_pro(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select access.is_pro from public.pro_access(p_user) as access;
$fn$;

-- Aplica un aviso de App Store o Google Play. Registro y cambio van en la misma transacción: si algo falla
-- no queda marcado y RevenueCat lo puede repetir.
-- p_cancel null conserva el valor guardado. p_revoke es el reembolso.
create function public.apply_store_subscription_event(
  p_provider text,
  p_event_id text,
  p_event_type text,
  p_event_at timestamptz,
  p_user uuid,
  p_external_id text,
  p_product_id text,
  p_entitlement_id text,
  p_environment text,
  p_status text,
  p_period_end timestamptz,
  p_cancel boolean,
  p_revoke boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  grants constant boolean := p_status in ('active', 'trialing', 'past_due') and not p_revoke;
  known public.subscriptions;
  mine public.subscriptions;
begin
  if p_provider is null or p_provider not in ('apple', 'google') then
    raise exception 'proveedor no válido';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    return 'unknown_user';
  end if;

  -- Uno a la vez por tienda: los avisos de una misma compra pueden llegar juntos.
  perform pg_advisory_xact_lock(hashtextextended('store-subscription:' || p_provider, 0));

  insert into public.subscription_webhook_events (provider, event_id, event_type)
  values (p_provider, p_event_id, p_event_type)
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  select * into known from public.subscriptions
  where provider = p_provider and external_subscription_id = p_external_id;
  if known.last_event_at > p_event_at then
    return 'stale';
  end if;

  if known.user_id is null or (known.user_id <> p_user and grants) then
    select * into mine from public.subscriptions where provider = p_provider and user_id = p_user;
    if mine.user_id is not null then
      -- La cuenta ya tiene otra compra en esta tienda: solo la sustituye una que dé PRO por más tiempo.
      if not grants or (
        mine.status in ('active', 'trialing', 'past_due')
        and mine.revoked_subscription_id is distinct from mine.external_subscription_id
        and mine.current_period_end > p_period_end
      ) then
        return 'superseded';
      end if;
      delete from public.subscriptions where provider = p_provider and user_id = p_user;
    end if;
    if known.user_id is null then
      insert into public.subscriptions (user_id, provider, external_subscription_id)
      values (p_user, p_provider, p_external_id);
    else
      update public.subscriptions set user_id = p_user
      where provider = p_provider and external_subscription_id = p_external_id;
    end if;
  end if;

  update public.subscriptions as target
  set
    status = p_status,
    -- En un cobro fallido se conserva la fecha mayor: el fin de la gracia puede venir en otro aviso.
    current_period_end = case
      when p_status = 'past_due' then greatest(target.current_period_end, p_period_end)
      else p_period_end
    end,
    cancel_at_period_end = coalesce(p_cancel, target.cancel_at_period_end),
    store_product_id = coalesce(p_product_id, target.store_product_id),
    entitlement_id = p_entitlement_id,
    environment = p_environment,
    -- Apple repite el mismo id si la persona vuelve a suscribirse: una activación nueva borra el reembolso anterior.
    revoked_subscription_id = case
      when p_revoke then p_external_id
      when p_status = 'active' and p_cancel is false then null
      else target.revoked_subscription_id
    end,
    revoked_reason = case
      when p_revoke then 'refund'
      when p_status = 'active' and p_cancel is false then null
      else target.revoked_reason
    end,
    revoked_at = case
      when p_revoke then now()
      when p_status = 'active' and p_cancel is false then null
      else target.revoked_at
    end,
    last_event_at = p_event_at,
    updated_at = now()
  where target.provider = p_provider and target.external_subscription_id = p_external_id;
  return 'applied';
end;
$fn$;

comment on function public.apply_store_subscription_event(
  text, text, text, timestamptz, uuid, text, text, text, text, text, timestamptz, boolean, boolean
) is 'Aplica una vez un aviso de App Store o Google Play. Solo para revenuecat-webhook.';

revoke all on function public.apply_store_subscription_event(
  text, text, text, timestamptz, uuid, text, text, text, text, text, timestamptz, boolean, boolean
) from public, anon, authenticated;
grant execute on function public.apply_store_subscription_event(
  text, text, text, timestamptz, uuid, text, text, text, text, text, timestamptz, boolean, boolean
) to service_role;

-- TRANSFER no dice qué compra cambió de dueño, solo de qué cuentas a qué cuentas.
create function public.transfer_store_subscription(
  p_provider text,
  p_event_id text,
  p_event_at timestamptz,
  p_from uuid[],
  p_to uuid[]
)
returns text
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  target uuid;
  winner text;
begin
  if p_provider is null or p_provider not in ('apple', 'google') then
    raise exception 'proveedor no válido';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('store-subscription:' || p_provider, 0));

  select id into target from public.profiles
  where id = any (p_to)
  order by array_position(p_to, id)
  limit 1;
  if target is null then
    return 'unknown_user';
  end if;

  insert into public.subscription_webhook_events (provider, event_id, event_type)
  values (p_provider, p_event_id, 'TRANSFER')
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  -- Una fila con avisos posteriores a este ya está con su dueño correcto.
  if not exists (
    select 1 from public.subscriptions
    where provider = p_provider and user_id = any (p_from) and user_id <> target
      and (last_event_at is null or last_event_at <= p_event_at)
  ) then
    return 'nothing_to_move';
  end if;

  -- Queda una sola fila: la vigente que dura más.
  select external_subscription_id into winner
  from public.subscriptions
  where provider = p_provider
    and (user_id = target or (user_id = any (p_from) and (last_event_at is null or last_event_at <= p_event_at)))
  order by
    (status in ('active', 'trialing', 'past_due') and revoked_subscription_id is distinct from external_subscription_id) desc,
    current_period_end desc nulls last
  limit 1;

  delete from public.subscriptions
  where provider = p_provider
    and external_subscription_id <> winner
    and (user_id = target or (user_id = any (p_from) and (last_event_at is null or last_event_at <= p_event_at)));

  update public.subscriptions
  set user_id = target, last_event_at = greatest(last_event_at, p_event_at), updated_at = now()
  where provider = p_provider and external_subscription_id = winner;
  return 'applied';
end;
$fn$;

comment on function public.transfer_store_subscription(text, text, timestamptz, uuid[], uuid[]) is
  'Pasa la suscripción de tienda a otra cuenta, sin duplicarla. Solo para revenuecat-webhook.';

revoke all on function public.transfer_store_subscription(text, text, timestamptz, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.transfer_store_subscription(text, text, timestamptz, uuid[], uuid[]) to service_role;

-- Igual que en 031, con la suscripción de tienda aparte de la de Stripe.
drop function public.admin_find_pro_user(text);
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
  grant_note text,
  store_provider text,
  store_status text,
  store_until timestamptz,
  store_canceling boolean,
  store_refunded boolean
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
    given.note,
    store.provider,
    store.status,
    store.current_period_end,
    coalesce(store.cancel_at_period_end, false),
    coalesce(store.revoked_subscription_id = store.external_subscription_id, false)
  from auth.users as account
  join public.profiles as profile on profile.id = account.id
  left join public.subscriptions as subscription on subscription.user_id = profile.id and subscription.provider = 'stripe'
  left join public.pro_grants as given on given.user_id = profile.id
  left join lateral (
    select purchase.*
    from public.subscriptions as purchase
    where purchase.user_id = profile.id and purchase.provider in ('apple', 'google')
    order by purchase.status in ('active', 'trialing', 'past_due') desc, purchase.current_period_end desc nulls last
    limit 1
  ) as store on true
  where lower(account.email) = lower(btrim(p_email))
  limit 1;
end;
$fn$;

comment on function public.admin_find_pro_user(text) is 'Solo admin. Estado PRO de la cuenta con ese correo exacto.';

revoke all on function public.admin_find_pro_user(text) from public, anon, authenticated;
grant execute on function public.admin_find_pro_user(text) to authenticated;

notify pgrst, 'reload schema';
