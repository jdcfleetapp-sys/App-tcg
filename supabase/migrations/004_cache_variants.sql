-- Mapa de variantes y precios calculados por carta.
-- NULL marca el caché anterior a esta columna: el cliente lo ignora una vez,
-- vuelve a consultar TCGdex y reescribe la fila.

alter table public.card_prices_cache
  add column if not exists variants_pricing jsonb;

comment on column public.card_prices_cache.variants_pricing is
  'Mapa de variantes con precios de origen (USD/EUR) y cotización calculada en MXN. NULL = caché viejo, hay que refrescarlo.';

notify pgrst, 'reload schema';
