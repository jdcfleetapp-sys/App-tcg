-- Preventas de producto cerrado: fecha de salida anunciada por la tienda.

alter table public.sealed_products
  add column if not exists release_date date;

comment on column public.sealed_products.release_date is
  'Fecha de salida que anuncia la tienda. Es preventa mientras sea futura.';

notify pgrst, 'reload schema';
