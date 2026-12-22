-- Slabs en carpetas y monedas LATAM en el historial de cambios.

alter table public.binder_cards
  add column if not exists grading_company text,
  add column if not exists grade text,
  add column if not exists cert_number text,
  add column if not exists graded_value_mxn numeric;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'binder_cards_grading_company_check'
      and conrelid = 'public.binder_cards'::regclass
  ) then
    alter table public.binder_cards
      add constraint binder_cards_grading_company_check
      check (grading_company is null or grading_company in ('PSA', 'BGS', 'CGC', 'TAG', 'ACE'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'binder_cards_grade_required_check'
      and conrelid = 'public.binder_cards'::regclass
  ) then
    alter table public.binder_cards
      add constraint binder_cards_grade_required_check
      check (
        (grading_company is null and grade is null)
        or (grading_company is not null and grade is not null and char_length(btrim(grade)) > 0)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'binder_cards_cert_number_check'
      and conrelid = 'public.binder_cards'::regclass
  ) then
    alter table public.binder_cards
      add constraint binder_cards_cert_number_check
      check (cert_number is null or char_length(btrim(cert_number)) between 1 and 40);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'binder_cards_graded_value_mxn_check'
      and conrelid = 'public.binder_cards'::regclass
  ) then
    alter table public.binder_cards
      add constraint binder_cards_graded_value_mxn_check
      check (graded_value_mxn is null or graded_value_mxn >= 0);
  end if;
end $$;

comment on column public.binder_cards.grading_company is
  'Certificadora del slab. Null si la copia es raw.';
comment on column public.binder_cards.grade is
  'Grado del slab, por ejemplo 10, 9.5, Pristine 10 o Black Label 10.';
comment on column public.binder_cards.cert_number is
  'Número de certificado opcional.';
comment on column public.binder_cards.graded_value_mxn is
  'Valor de mercado o manual del slab en MXN, si el usuario lo registra.';

alter table public.trades drop constraint if exists trades_currency_display_check;
alter table public.trades
  add constraint trades_currency_display_check
  check (currency_display in ('MXN', 'USD', 'ARS', 'CLP', 'COP', 'PEN'));
