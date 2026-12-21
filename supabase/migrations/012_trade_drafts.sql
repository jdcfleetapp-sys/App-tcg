-- Borradores con nombre de la calculadora de cambios.
-- Cada fila guarda el estado actual (lados, porcentajes y efectivo) del usuario.

create table public.trade_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trade_drafts_name_check check (char_length(btrim(name)) between 1 and 80),
  constraint trade_drafts_payload_object check (jsonb_typeof(payload) = 'object')
);

comment on table public.trade_drafts is
  'Borradores de intercambio del usuario. payload guarda give, receive, porcentajes y cashDiffMxn.';

create index trade_drafts_user_updated_idx on public.trade_drafts (user_id, updated_at desc);

alter table public.trade_drafts enable row level security;

create policy trade_drafts_select_own
  on public.trade_drafts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy trade_drafts_insert_own
  on public.trade_drafts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy trade_drafts_update_own
  on public.trade_drafts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy trade_drafts_delete_own
  on public.trade_drafts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.trade_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.trade_drafts to authenticated;

notify pgrst, 'reload schema';
