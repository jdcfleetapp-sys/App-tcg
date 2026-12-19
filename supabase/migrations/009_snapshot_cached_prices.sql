-- Copia el precio real ya guardado en card_prices_cache al historial del día.
-- No calcula ni inventa cifras: solo registra base_en_mxn y latam_mxn existentes.

create or replace function public.snapshot_cached_prices()
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  written integer;
begin
  insert into public.card_price_history (
    card_id,
    variant,
    base_en_mxn,
    latam_mxn,
    recorded_at
  )
  select
    cache.card_id,
    'normal',
    cache.base_en_mxn,
    cache.latam_mxn,
    current_date
  from public.card_prices_cache as cache
  where cache.base_en_mxn is not null
     or cache.latam_mxn is not null
  on conflict (card_id, variant, recorded_at)
  do update set
    base_en_mxn = excluded.base_en_mxn,
    latam_mxn = excluded.latam_mxn;

  get diagnostics written = row_count;
  return written;
end;
$fn$;

revoke all on function public.snapshot_cached_prices() from public, anon, authenticated;
grant execute on function public.snapshot_cached_prices() to service_role;

comment on function public.snapshot_cached_prices() is
  'Snapshot diario de precios reales ya persistidos en card_prices_cache. Lo llama la Edge Function snapshot-prices.';
