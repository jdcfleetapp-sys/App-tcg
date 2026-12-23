-- Detalle del producto sellado (sobres, descripción, entregas) y reseñas de tiendas.

-- 1. Publicaciones. `photos` ya admite hasta 4 en cualquier categoría.
alter table public.market_listings
  add column if not exists pack_count integer,
  add column if not exists description text,
  add column if not exists ships boolean not null default false,
  add column if not exists meets_in_person boolean not null default false;

alter table public.market_listings
  drop constraint if exists market_listings_pack_count_check,
  drop constraint if exists market_listings_description_check,
  drop constraint if exists market_listings_kind_check;

alter table public.market_listings
  add constraint market_listings_pack_count_check check (
    pack_count is null or (category = 'sealed' and pack_count between 1 and 999)
  ),
  add constraint market_listings_description_check check (
    description is null or char_length(description) between 1 and 400
  ),
  add constraint market_listings_kind_check check (
    case category
      when 'card' then card_id is not null and sealed_type is null and (is_graded or condition is not null)
      else
        card_id is null and condition is null and not is_graded and sealed_type is not null
        and sealed_type in
          ('ETB', 'Booster Box', 'Booster Bundle', 'UPC', 'Tin / Colección', 'Blister', 'Mystery Box', 'Otro')
    end
  );

comment on column public.market_listings.pack_count is
  'Sobres que declara el vendedor. Null: no se muestra cantidad ni precio por sobre.';
comment on column public.market_listings.ships is
  'Copia de la solicitud aprobada, igual que meets_in_person. Las escribe apply_listing_rules().';

-- Igual que en 021, y además copia cómo entrega la tienda.
create or replace function public.apply_listing_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  longest constant timestamptz := now() + interval '14 days';
  seller record;
begin
  if tg_op = 'INSERT' then
    new.expires_at := longest;
    new.created_at := now();
  else
    new.expires_at := least(new.expires_at, longest);
    new.created_at := old.created_at;
    new.user_id := old.user_id;
  end if;

  if exists (
    select 1
    from jsonb_array_elements(new.photos) as photo
    where not starts_with(coalesce(photo ->> 'fullPath', ''), new.user_id::text || '/' || new.id::text || '/')
      or not starts_with(coalesce(photo ->> 'thumbPath', ''), new.user_id::text || '/' || new.id::text || '/')
  ) then
    raise exception 'Una de las fotos no pertenece a esta publicación.' using errcode = 'P0001';
  end if;

  select
    coalesce(application.store_name, '@' || profile.username, 'Vendedor verificado') as store_name,
    application.contact_whatsapp,
    application.city,
    application.state,
    coalesce(application.ships, false) as ships,
    coalesce(application.meets_in_person, false) as meets_in_person
  into seller
  from public.profiles as profile
  left join public.seller_applications as application
    on application.user_id = profile.id and application.status = 'approved'
  where profile.id = new.user_id;

  new.purchase_url := nullif(btrim(coalesce(new.purchase_url, '')), '');
  new.description := nullif(btrim(coalesce(new.description, '')), '');
  new.store_name := seller.store_name;
  new.city := seller.city;
  new.state := seller.state;
  new.ships := seller.ships;
  new.meets_in_person := seller.meets_in_person;
  new.contact_whatsapp := case when new.purchase_url is null then seller.contact_whatsapp end;

  if new.status = 'active' and new.purchase_url is null and new.contact_whatsapp is null then
    raise exception 'Agrega tus datos de tienda para que puedan contactarte por WhatsApp.' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

-- 2. Reseñas: una por persona y tienda, que puede cambiar o borrar.
create table if not exists public.seller_reviews (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles (id) on delete cascade,
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null,
  comment text,
  created_at timestamptz not null default now(),
  constraint seller_reviews_one_per_reviewer unique (seller_id, reviewer_id),
  constraint seller_reviews_not_self check (seller_id <> reviewer_id),
  constraint seller_reviews_rating_check check (rating between 1 and 5),
  constraint seller_reviews_comment_check check (
    comment is null or (char_length(comment) <= 240 and btrim(comment) <> '')
  )
);

comment on table public.seller_reviews is
  'Calificación de una tienda verificada. Lectura pública; cada quien escribe solo la suya.';

create index if not exists seller_reviews_seller_idx on public.seller_reviews (seller_id, created_at desc);
create index if not exists seller_reviews_reviewer_idx on public.seller_reviews (reviewer_id);

alter table public.seller_reviews enable row level security;
revoke all on table public.seller_reviews from public, anon, authenticated;
grant select on table public.seller_reviews to anon, authenticated;
-- Por columna: nadie puede mover su reseña a otra tienda ni cambiarle la fecha.
grant insert (seller_id, reviewer_id, rating, comment) on table public.seller_reviews to authenticated;
grant update (rating, comment) on table public.seller_reviews to authenticated;
grant delete on table public.seller_reviews to authenticated;
grant select, insert, update, delete on table public.seller_reviews to service_role;

drop policy if exists seller_reviews_select_public on public.seller_reviews;
create policy seller_reviews_select_public
  on public.seller_reviews
  for select
  to anon, authenticated
  using (true);

drop policy if exists seller_reviews_insert_own on public.seller_reviews;
create policy seller_reviews_insert_own
  on public.seller_reviews
  for insert
  to authenticated
  with check (
    (select auth.uid()) = reviewer_id
    and (select auth.uid()) <> seller_id
    and exists (
      select 1 from public.profiles as seller where seller.id = seller_id and seller.is_verified_seller
    )
  );

drop policy if exists seller_reviews_update_own on public.seller_reviews;
create policy seller_reviews_update_own
  on public.seller_reviews
  for update
  to authenticated
  using ((select auth.uid()) = reviewer_id and (select auth.uid()) <> seller_id)
  with check ((select auth.uid()) = reviewer_id and (select auth.uid()) <> seller_id);

drop policy if exists seller_reviews_delete_own on public.seller_reviews;
create policy seller_reviews_delete_own
  on public.seller_reviews
  for delete
  to authenticated
  using ((select auth.uid()) = reviewer_id and (select auth.uid()) <> seller_id);

create or replace function public.get_seller_rating(p_seller_id uuid)
returns table (average numeric, total bigint)
language sql
stable
security invoker
set search_path = ''
as $fn$
  select round(avg(review.rating), 1), count(*)
  from public.seller_reviews as review
  where review.seller_id = p_seller_id;
$fn$;

comment on function public.get_seller_rating(uuid) is
  'Promedio con un decimal y número de reseñas de una tienda.';

revoke all on function public.get_seller_rating(uuid) from public, anon, authenticated;
grant execute on function public.get_seller_rating(uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
