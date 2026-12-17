-- Fase 1B: variante en las cartas de carpeta e historial diario de precios.
-- 002_card_prices_cache_authenticated_write.sql ya existe, así que esta migración es 003.

alter table public.binder_cards
  add column variant text not null default 'normal';

alter table public.binder_cards
  add constraint binder_cards_variant_check
  check (char_length(btrim(variant)) > 0);

create table public.card_price_history (
  id uuid primary key default gen_random_uuid(),
  card_id text not null,
  variant text not null default 'normal',
  base_en_mxn numeric,
  latam_mxn numeric,
  recorded_at date not null default current_date,
  constraint card_price_history_variant_check check (char_length(btrim(variant)) > 0)
);

create unique index card_price_history_card_variant_day_idx
  on public.card_price_history (card_id, variant, recorded_at);

alter table public.card_price_history enable row level security;

create policy card_price_history_select_public
  on public.card_price_history
  for select
  to anon, authenticated
  using (true);

create policy card_price_history_insert_authenticated
  on public.card_price_history
  for insert
  to authenticated
  with check ((select auth.uid()) is not null);

create policy card_price_history_update_authenticated
  on public.card_price_history
  for update
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

revoke all on table public.card_price_history from public, anon, authenticated;

grant select on table public.card_price_history to anon, authenticated;
grant insert, update on table public.card_price_history to authenticated;
grant select, insert, update, delete on table public.card_price_history to service_role;

-- El caché guarda un precio de referencia por carta (acabado normal cuando existe).
-- Cada escritura deja el snapshot de ese día; si el día ya existe, se actualiza.
create function public.record_card_price_snapshot()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  insert into public.card_price_history (
    card_id,
    variant,
    base_en_mxn,
    latam_mxn,
    recorded_at
  )
  values (
    new.card_id,
    'normal',
    new.base_en_mxn,
    new.latam_mxn,
    current_date
  )
  on conflict (card_id, variant, recorded_at)
  do update set
    base_en_mxn = excluded.base_en_mxn,
    latam_mxn = excluded.latam_mxn;

  return new;
end;
$fn$;

revoke all on function public.record_card_price_snapshot() from public, anon;
grant execute on function public.record_card_price_snapshot() to authenticated, service_role;

create trigger card_prices_cache_snapshot_history
  after insert or update
  on public.card_prices_cache
  for each row
  execute function public.record_card_price_snapshot();

comment on table public.card_price_history is
  'Snapshot diario de card_prices_cache. Una fila por carta, variante y día.';

notify pgrst, 'reload schema';
