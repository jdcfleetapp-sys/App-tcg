-- Las ofertas no desaparecen mientras la laptop del radar está apagada.

create or replace function public.expire_stale_sealed_products()
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  changed integer;
begin
  -- Guarda: solo caduca una fuente que se haya escaneado con éxito en las últimas 3 horas,
  -- es decir, con al menos un producto en stock visto en ese lapso. Ese producto no caduca,
  -- así que una fuente nunca queda en cero por esta función.
  update public.sealed_products as product
  set in_stock = false
  where product.external_id is not null
    and product.in_stock = true
    and (
      (product.priority = 'hot' and product.updated_at < now() - interval '36 hours')
      or (product.priority = 'normal' and product.updated_at < now() - interval '72 hours')
    )
    and exists (
      select 1
      from public.sealed_products as seen
      where seen.external_id is not null
        and seen.in_stock = true
        and seen.updated_at >= now() - interval '3 hours'
        and (seen.external_id like 'AMZ-%') = (product.external_id like 'AMZ-%')
    );
  get diagnostics changed = row_count;
  return changed;
end;
$fn$;

comment on function public.expire_stale_sealed_products() is
  'Marca agotados los productos automáticos que el radar no volvió a ver (hot 36 h, normal 72 h), solo si su fuente se escaneó en las últimas 3 h.';

revoke all on function public.expire_stale_sealed_products() from public, anon, authenticated;
grant execute on function public.expire_stale_sealed_products() to postgres, service_role;

notify pgrst, 'reload schema';
