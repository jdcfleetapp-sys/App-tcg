-- Los administradores no tienen tope de publicaciones activas. El de 15 sigue igual para los demás.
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
