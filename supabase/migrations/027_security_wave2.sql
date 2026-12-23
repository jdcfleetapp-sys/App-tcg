-- Ola 2 de seguridad: retira los permisos que dejó abiertos la 026 y agrega las reglas que faltaban.

-- 1. Precios: solo escribe service_role (Edge Function refresh-prices y snapshot diario).
drop policy if exists card_prices_cache_insert_authenticated on public.card_prices_cache;
drop policy if exists card_prices_cache_update_authenticated on public.card_prices_cache;
drop policy if exists card_price_history_insert_authenticated on public.card_price_history;
drop policy if exists card_price_history_update_authenticated on public.card_price_history;
revoke insert, update, delete, truncate on table public.card_prices_cache from public, anon, authenticated;
revoke insert, update, delete, truncate on table public.card_price_history from public, anon, authenticated;

-- 2. Mercado: sin sesión solo se ven tiendas (get_store_listings) y el resumen por carta, que no da filas.
alter function public.get_card_market_summary(text, text) security definer;
alter function public.get_card_market_summary(text, text) set search_path = '';

drop policy if exists market_listings_select_visible on public.market_listings;
create policy market_listings_select_visible
  on public.market_listings
  for select
  to authenticated
  using (
    (status = 'active' and expires_at > now())
    or (select auth.uid()) = user_id
  );
revoke select on table public.market_listings from anon;

-- Sin sesión solo hace falta el nombre de usuario, que acompaña a las reseñas de una tienda.
revoke select on table public.profiles from anon;
grant select (id, username) on table public.profiles to anon;

-- 3. Carpetas: lectura directa solo del dueño. Los enlaces compartidos usan get_public_binder().
drop policy if exists binders_select_public_or_owner on public.binders;
drop policy if exists binders_select_own on public.binders;
create policy binders_select_own
  on public.binders
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists binder_cards_select_public_or_owner on public.binder_cards;
drop policy if exists binder_cards_select_own on public.binder_cards;
create policy binder_cards_select_own
  on public.binder_cards
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.binders as binder
      where binder.id = binder_id
        and binder.user_id = (select auth.uid())
    )
  );
revoke select on table public.binders from anon;
revoke select on table public.binder_cards from anon;

-- 4. Cerrar un cambio: historial, cartas y carpeta en una sola transacción.
-- SECURITY INVOKER: la RLS limita cada lectura y escritura a lo de quien llama.
create or replace function public.complete_trade(p_trade jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  caller uuid := (select auth.uid());
  new_id uuid := coalesce((p_trade ->> 'id')::uuid, gen_random_uuid());
  binder uuid := (p_trade ->> 'synced_binder_id')::uuid;
  items jsonb := p_trade -> 'items';
  item record;
  copy record;
  remaining integer;
  taken integer;
  target uuid;
  not_in_binder integer := 0;
begin
  if caller is null then
    raise exception 'Inicia sesión para guardar el intercambio.' using errcode = '42501';
  end if;
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    raise exception 'Agrega al menos una carta.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(items) > 500 then
    raise exception 'Un intercambio admite hasta 500 cartas distintas.' using errcode = 'P0001';
  end if;

  -- Un cambio a la vez por persona: dos envíos seguidos no pueden descontar la misma copia.
  perform pg_advisory_xact_lock(hashtextextended('complete_trade:' || caller::text, 0));

  -- El navegador repite el mismo id si no supo la respuesta: ya quedó guardado, no se descuenta otra vez.
  if exists (select 1 from public.trades where id = new_id and user_id = caller) then
    return jsonb_build_object('trade_id', new_id, 'give_not_in_binder', 0, 'repeated', true);
  end if;

  if binder is not null and not exists (
    select 1 from public.binders where id = binder and user_id = caller
  ) then
    raise exception 'No encontré la carpeta que se iba a actualizar.' using errcode = 'P0001';
  end if;

  insert into public.trades (
    id, user_id, counterparty_name, give_percent, receive_percent, give_total_mxn, receive_total_mxn,
    cash_diff_mxn, currency_display, notes, synced_binder_id
  )
  values (
    new_id,
    caller,
    nullif(btrim(coalesce(p_trade ->> 'counterparty_name', '')), ''),
    coalesce((p_trade ->> 'give_percent')::numeric, 100),
    coalesce((p_trade ->> 'receive_percent')::numeric, 100),
    coalesce((p_trade ->> 'give_total_mxn')::numeric, 0),
    coalesce((p_trade ->> 'receive_total_mxn')::numeric, 0),
    coalesce((p_trade ->> 'cash_diff_mxn')::numeric, 0),
    coalesce(p_trade ->> 'currency_display', 'MXN'),
    nullif(btrim(coalesce(p_trade ->> 'notes', '')), ''),
    binder
  );

  -- Primero lo que se entrega, para no descontar una copia que se acaba de recibir.
  for item in
    select
      entry.side,
      entry.card_id,
      entry.card_name,
      entry.set_name,
      entry.image_url,
      entry.language,
      entry.condition,
      coalesce(nullif(btrim(entry.variant), ''), 'normal') as variant,
      coalesce(entry.quantity, 1) as quantity,
      coalesce(entry.unit_value_mxn, 0) as unit_value_mxn,
      -- La carta pudo borrarse de la carpeta mientras se armaba el cambio.
      (select owned.id from public.binder_cards as owned
        where owned.id = entry.binder_card_id and owned.card_id = entry.card_id) as binder_card_id,
      coalesce(entry.photos, '[]'::jsonb) as photos
    from jsonb_to_recordset(items) as entry (
      side text, card_id text, card_name text, set_name text, image_url text, language text, condition text,
      variant text, quantity integer, unit_value_mxn numeric, binder_card_id uuid, photos jsonb
    )
    order by entry.side = 'receive'
  loop
    insert into public.trade_items (
      trade_id, side, card_id, card_name, set_name, image_url, language, condition, variant, quantity,
      unit_value_mxn, binder_card_id, photos
    )
    values (
      new_id, item.side, item.card_id, item.card_name, item.set_name, item.image_url, item.language, item.condition,
      item.variant, item.quantity, item.unit_value_mxn, item.binder_card_id, item.photos
    );

    continue when binder is null;

    if item.side = 'give' then
      remaining := item.quantity;
      -- Primero la copia elegida; después las sueltas iguales de la carpeta. Un slab solo sale si se eligió.
      for copy in
        select card.id, card.quantity
        from public.binder_cards as card
        where card.id = item.binder_card_id
          or (
            card.binder_id = binder
            and card.card_id = item.card_id
            and card.language = item.language
            and card.condition = item.condition
            and card.variant = item.variant
            and card.grading_company is null
          )
        order by (card.id = item.binder_card_id) desc nulls last, card.created_at, card.id
        for update
      loop
        exit when remaining <= 0;
        taken := least(copy.quantity, remaining);
        if taken = copy.quantity then
          delete from public.binder_cards where id = copy.id;
        else
          update public.binder_cards set quantity = copy.quantity - taken where id = copy.id;
        end if;
        remaining := remaining - taken;
      end loop;
      not_in_binder := not_in_binder + remaining;
    else
      target := null;
      select card.id
      into target
      from public.binder_cards as card
      where card.binder_id = binder
        and card.card_id = item.card_id
        and card.language = item.language
        and card.condition = item.condition
        and card.variant = item.variant
        and card.grading_company is null
      order by card.created_at, card.id
      limit 1
      for update;

      if target is not null then
        update public.binder_cards set quantity = quantity + item.quantity where id = target;
      else
        insert into public.binder_cards (binder_id, card_id, language, condition, variant, quantity)
        values (binder, item.card_id, item.language, item.condition, item.variant, item.quantity);
      end if;
    end if;
  end loop;

  return jsonb_build_object('trade_id', new_id, 'give_not_in_binder', not_in_binder, 'repeated', false);
end;
$fn$;

comment on function public.complete_trade(jsonb) is
  'Guarda un intercambio y ajusta la carpeta, todo o nada. Repetir el mismo id no vuelve a descontar.';

revoke all on function public.complete_trade(jsonb) from public, anon, authenticated;
grant execute on function public.complete_trade(jsonb) to authenticated;

-- 5. Revisar una solicitud exige la versión que vio el administrador.
drop function if exists public.review_seller_application(uuid, boolean, text);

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
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede revisar solicitudes.' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'Falta decidir si se aprueba.' using errcode = 'P0001';
  end if;

  select submitted_at into current_version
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
    review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = (select auth.uid()),
    reviewed_at = now()
  where user_id = p_user_id;

  update public.profiles set is_verified_seller = p_approve where id = p_user_id;

  -- Sin verificación, sus cartas dejan de mostrarse.
  if not p_approve then
    update public.market_listings set status = 'paused' where user_id = p_user_id and status = 'active';
  end if;
end;
$fn$;

comment on function public.review_seller_application(uuid, boolean, text, timestamptz) is
  'Solo admin. Exige el submitted_at que se revisó. Rechazar a un vendedor aprobado le quita la verificación y pausa sus publicaciones.';

revoke all on function public.review_seller_application(uuid, boolean, text, timestamptz) from public, anon, authenticated;
grant execute on function public.review_seller_application(uuid, boolean, text, timestamptz) to authenticated;

-- 6. Avatares: solo la foto propia en Storage o la de la cuenta de Google.
create or replace function public.is_trusted_avatar(p_user uuid, p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select p_url is null
    or (
      char_length(p_url) <= 600
      and (
        p_url ~ '^https://([a-z0-9-]+\.)*googleusercontent\.com/[^[:space:]<>"''\\]+$'
        or (
          starts_with(
            p_url,
            'https://ouvqxykjvgbqqvdwcvcq.supabase.co/storage/v1/object/public/avatars/' || p_user::text || '/'
          )
          and p_url ~ '/[a-zA-Z0-9-]+\.webp$'
        )
      )
    );
$fn$;

comment on function public.is_trusted_avatar(uuid, text) is
  'Null, foto propia en el bucket avatars o foto de Google. La usan el CHECK de profiles y handle_new_user().';

revoke all on function public.is_trusted_avatar(uuid, text) from public, anon, authenticated;
grant execute on function public.is_trusted_avatar(uuid, text) to authenticated, service_role, supabase_auth_admin;

-- Los datos del registro los escribe quien se registra: un avatar no confiable se descarta en vez de
-- impedir que se cree la cuenta.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  picture text := nullif(
    btrim(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture')),
    ''
  );
begin
  insert into public.profiles (id, avatar_url)
  values (new.id, case when public.is_trusted_avatar(new.id, picture) then picture end)
  on conflict (id) do nothing;

  return new;
end;
$fn$;

update public.profiles set avatar_url = null where not public.is_trusted_avatar(id, avatar_url);

alter table public.profiles drop constraint if exists profiles_avatar_url_trusted;
alter table public.profiles
  add constraint profiles_avatar_url_trusted check (public.is_trusted_avatar(id, avatar_url));

notify pgrst, 'reload schema';
