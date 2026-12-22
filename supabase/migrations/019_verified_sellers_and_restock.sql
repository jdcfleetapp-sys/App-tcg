-- Publicar cartas queda reservado a vendedores verificados, y el radar anota los resurtidos.

-- 1. Verificación del vendedor.
alter table public.profiles
  add column if not exists is_verified_seller boolean not null default false;

comment on column public.profiles.is_verified_seller is
  'Puede publicar cartas en Mercado. Solo se cambia desde SQL o con service_role.';

-- `profiles_update_own` deja a cada quien editar su fila completa. Sin este límite
-- por columna, cualquier usuario podría verificarse solo.
revoke update on table public.profiles from authenticated;
grant update (username, avatar_url, country_code) on table public.profiles to authenticated;

-- 2. Publicaciones: dueño y además verificado, o con rol admin en app_metadata.
create or replace function public.can_publish_listings()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $fn$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'role', '') = 'admin'
    or exists (
      select 1
      from public.profiles as profile
      where profile.id = (select auth.uid())
        and profile.is_verified_seller
    );
$fn$;

comment on function public.can_publish_listings() is
  'Verdadero si quien llama es vendedor verificado o admin. La usan las políticas de market_listings.';

revoke all on function public.can_publish_listings() from public, anon, authenticated;
grant execute on function public.can_publish_listings() to authenticated, service_role;

drop policy if exists market_listings_insert_own on public.market_listings;
create policy market_listings_insert_own
  on public.market_listings
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id and (select public.can_publish_listings()));

drop policy if exists market_listings_update_own on public.market_listings;
create policy market_listings_update_own
  on public.market_listings
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select public.can_publish_listings()));

-- 3. Producto cerrado: momento del último resurtido, para el badge HOT.
alter table public.sealed_products
  add column if not exists restocked_at timestamptz;

comment on column public.sealed_products.restocked_at is
  'Última vez que el radar lo vio volver tras estar agotado.';

notify pgrst, 'reload schema';

-- Para verificar a un vendedor:
--   update public.profiles set is_verified_seller = true
--   where id = (select id from auth.users where lower(email) = lower('correo@ejemplo.com'));
