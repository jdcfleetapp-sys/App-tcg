-- Caducidad y purga de producto cerrado automático.

create or replace function public.touch_sealed_product_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  new.updated_at = now();
  return new;
end;
$fn$;

comment on function public.touch_sealed_product_updated_at() is
  'Pone updated_at = now() en cada UPDATE de sealed_products.';

drop trigger if exists sealed_products_set_updated_at on public.sealed_products;
create trigger sealed_products_set_updated_at
  before update on public.sealed_products
  for each row
  execute function public.touch_sealed_product_updated_at();

revoke all on function public.touch_sealed_product_updated_at() from public, anon, authenticated;
grant execute on function public.touch_sealed_product_updated_at() to postgres, service_role;

create or replace function public.expire_stale_sealed_products()
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  changed integer;
begin
  update public.sealed_products
  set in_stock = false
  where external_id is not null
    and in_stock = true
    and (
      (priority = 'hot' and updated_at < now() - interval '6 hours')
      or (priority = 'normal' and updated_at < now() - interval '24 hours')
    );
  get diagnostics changed = row_count;
  return changed;
end;
$fn$;

comment on function public.expire_stale_sealed_products() is
  'Marca agotados los productos automáticos que el radar no volvió a ver.';

create or replace function public.purge_old_sealed_products()
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  removed integer;
begin
  delete from public.sealed_products
  where external_id is not null
    and in_stock = false
    and updated_at < now() - interval '14 days';
  get diagnostics removed = row_count;
  return removed;
end;
$fn$;

comment on function public.purge_old_sealed_products() is
  'Borra productos automáticos agotados con más de 14 días. Los de alta manual no se tocan.';

revoke all on function public.expire_stale_sealed_products() from public, anon, authenticated;
revoke all on function public.purge_old_sealed_products() from public, anon, authenticated;
grant execute on function public.expire_stale_sealed_products() to postgres, service_role;
grant execute on function public.purge_old_sealed_products() to postgres, service_role;

create index if not exists sealed_products_auto_stock_updated_idx
  on public.sealed_products (priority, updated_at)
  where external_id is not null;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'expire-stale-sealed-products') then
    perform cron.unschedule('expire-stale-sealed-products');
  end if;
  if exists (select 1 from cron.job where jobname = 'purge-old-sealed-products') then
    perform cron.unschedule('purge-old-sealed-products');
  end if;
end $$;

select cron.schedule(
  'expire-stale-sealed-products',
  '0 * * * *',
  $$select public.expire_stale_sealed_products();$$
);

select cron.schedule(
  'purge-old-sealed-products',
  '0 4 * * *',
  $$select public.purge_old_sealed_products();$$
);

notify pgrst, 'reload schema';
