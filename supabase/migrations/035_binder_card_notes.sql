-- Notas de cada carta, en la cuenta de su dueño. Antes vivían solo en el navegador donde se escribieron.
-- Se puede correr más de una vez. Las políticas de `binder_cards` ya limitan lectura y escritura al dueño, y
-- `get_public_binder` nombra sus columnas una por una: las notas no salen en carpetas compartidas.

alter table public.binder_cards add column if not exists notes text;

alter table public.binder_cards drop constraint if exists binder_cards_notes_check;
alter table public.binder_cards
  add constraint binder_cards_notes_check check (notes is null or char_length(notes) between 1 and 2000);

comment on column public.binder_cards.notes is
  'Notas privadas del dueño sobre esta copia. Nunca se incluyen en carpetas públicas.';

notify pgrst, 'reload schema';
