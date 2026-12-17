-- Upsert del caché de precios solo con sesión.
-- anon conserva SELECT y no recibe INSERT ni UPDATE.

create policy card_prices_cache_insert_authenticated
  on public.card_prices_cache
  for insert
  to authenticated
  with check ((select auth.uid()) is not null);

create policy card_prices_cache_update_authenticated
  on public.card_prices_cache
  for update
  to authenticated
  using ((select auth.uid()) is not null)
  with check ((select auth.uid()) is not null);

grant insert, update on table public.card_prices_cache to authenticated;

notify pgrst, 'reload schema';
