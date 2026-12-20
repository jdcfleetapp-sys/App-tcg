-- Tope de la cuenta gratuita. El número vive aquí para poder subirlo en Plan PRO.
-- free_binder_limit = 5. Sin tope restrictivo de cartas por carpeta.

create function public.enforce_free_binder_cap()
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
  'Rechaza la carpeta número 6. free_binder_limit = 5 hasta que exista Plan PRO.';

create trigger binders_free_cap
  before insert on public.binders
  for each row
  execute function public.enforce_free_binder_cap();

revoke all on function public.enforce_free_binder_cap() from public, anon, authenticated;

-- El trigger corre como el usuario que escribe. Sin EXECUTE, el INSERT falla.
grant execute on function public.enforce_free_binder_cap() to authenticated, service_role;
