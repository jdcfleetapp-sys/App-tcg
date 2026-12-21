-- Soporte de idioma JP en carpetas, cambios y mercado.
-- Las cartas japonesas usan el prefijo ja: en card_id para no colisionar
-- con ids occidentales (p. ej. ja:SV8a-001 vs sv8-1). El caché y el historial
-- siguen keyed por card_id, así que el prefijo basta para separar precios.

alter table public.binder_cards drop constraint if exists binder_cards_language_check;
alter table public.binder_cards
  add constraint binder_cards_language_check check (language in ('ES-LATAM', 'EN', 'JP'));

alter table public.trade_items drop constraint if exists trade_items_language_check;
alter table public.trade_items
  add constraint trade_items_language_check check (language in ('ES-LATAM', 'EN', 'JP'));

alter table public.market_listings drop constraint if exists market_listings_language_check;
alter table public.market_listings
  add constraint market_listings_language_check check (language in ('ES-LATAM', 'EN', 'JP'));

comment on column public.binder_cards.language is
  'Idioma de la copia: ES-LATAM, EN o JP. Una misma carpeta puede mezclar los tres.';

comment on column public.card_prices_cache.card_id is
  'Id de TCGdex. Las cartas japonesas usan el prefijo ja: (ja:SV8a-001) para no pisar el caché occidental.';

comment on column public.card_price_history.card_id is
  'Mismo id que card_prices_cache.card_id, incluido el prefijo ja: en cartas japonesas.';

comment on table public.tcgcsv_groups_cache is
  'Grupos de TCGCSV por categoría. Pokémon occidental es category_id 3. Pokémon Japón es category_id 85.';

notify pgrst, 'reload schema';
