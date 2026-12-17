-- Cuota diaria del escáner. Solo la Edge Function (service_role) incrementa el contador.
-- anon y authenticated no tienen GRANT ni políticas: no pueden leer ni reiniciar su cupo.

create table public.scan_quota (
  subject text not null,
  scan_date date not null default current_date,
  scan_count integer not null default 0,
  constraint scan_quota_subject_check check (char_length(btrim(subject)) between 1 and 80),
  constraint scan_quota_count_check check (scan_count >= 0),
  primary key (subject, scan_date)
);

comment on table public.scan_quota is
  'Lecturas del escáner por usuario o por IP anónima, un contador por día.';

alter table public.scan_quota enable row level security;

revoke all on table public.scan_quota from public, anon, authenticated;
grant select, insert, update on table public.scan_quota to service_role;

create function public.consume_scan_quota(p_subject text)
returns integer
language plpgsql
security invoker
set search_path = ''
as $fn$
declare
  next_count integer;
begin
  if p_subject is null or char_length(btrim(p_subject)) = 0 or char_length(btrim(p_subject)) > 80 then
    raise exception 'subject invalid';
  end if;

  insert into public.scan_quota as quota (subject, scan_date, scan_count)
  values (btrim(p_subject), current_date, 1)
  on conflict (subject, scan_date)
  do update set scan_count = quota.scan_count + 1
  where quota.scan_count < 40
  returning scan_count into next_count;

  return next_count;
end;
$fn$;

comment on function public.consume_scan_quota(text) is
  'Reserva una lectura del día. Devuelve el nuevo conteo, o NULL si ya van 40.';

revoke all on function public.consume_scan_quota(text) from public, anon, authenticated;
grant execute on function public.consume_scan_quota(text) to service_role;

notify pgrst, 'reload schema';
