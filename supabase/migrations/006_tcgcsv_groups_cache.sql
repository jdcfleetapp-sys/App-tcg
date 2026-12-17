-- Mapa de grupos Pokémon de TCGCSV. La Edge Function lo reescribe cada 7 días.
-- anon y authenticated no tienen GRANT ni políticas: el navegador no lee esta tabla.

create table public.tcgcsv_groups_cache (
  category_id integer primary key,
  groups jsonb not null,
  fetched_at timestamptz not null default now(),
  constraint tcgcsv_groups_cache_groups_array check (jsonb_typeof(groups) = 'array')
);

comment on table public.tcgcsv_groups_cache is
  'Grupos de TCGCSV por categoría. Pokémon es category_id 3. La edge function tcgcsv-prices lo usa 7 días.';

alter table public.tcgcsv_groups_cache enable row level security;

revoke all on table public.tcgcsv_groups_cache from public, anon, authenticated;
grant select, insert, update, delete on table public.tcgcsv_groups_cache to service_role;

notify pgrst, 'reload schema';
