-- Cartas que cada usuario sigue desde la ficha.

create table public.user_watchlist (
  user_id uuid not null references public.profiles (id) on delete cascade,
  card_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, card_id),
  constraint user_watchlist_card_id_check check (char_length(btrim(card_id)) > 0)
);

comment on table public.user_watchlist is
  'Cartas seguidas por el usuario. Una fila por usuario y carta.';

alter table public.user_watchlist enable row level security;

create policy user_watchlist_select_own
  on public.user_watchlist
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy user_watchlist_insert_own
  on public.user_watchlist
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_watchlist_delete_own
  on public.user_watchlist
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.user_watchlist from public, anon, authenticated;

grant select, insert, delete on table public.user_watchlist to authenticated;
grant select, insert, update, delete on table public.user_watchlist to service_role;

notify pgrst, 'reload schema';
