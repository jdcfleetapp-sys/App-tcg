-- Nombre visible: con mayúsculas, espacios y acentos, y sin ser único. `username` no cambia: de él salen
-- los enlaces de algunas tiendas.

alter table public.profiles add column display_name text;

-- Solo letras latinas, números y puntuación simple: sin caracteres invisibles ni letras de otros alfabetos que
-- se confundan con las nuestras. Mismo formato que `src/lib/displayName.ts`.
alter table public.profiles
  add constraint profiles_display_name_format check (
    display_name is null
    or (
      char_length(display_name) between 2 and 30
      and display_name ~ '^[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ ._''&-]*[A-Za-z0-9À-ÖØ-öø-ÿ.]$'
      and display_name !~ '  '
    )
  );

comment on column public.profiles.display_name is
  'Nombre que la persona eligió mostrar. Es público: acompaña a sus reseñas y carpetas compartidas. No es único.';

grant update (display_name) on table public.profiles to authenticated;
-- Las reseñas de una tienda también se leen sin sesión.
grant select (display_name) on table public.profiles to anon;

create or replace function public.get_public_binder(p_share_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select jsonb_build_object(
    'name', binder.name,
    'share_slug', binder.share_slug,
    'owner_name', (
      select profile.display_name
      from public.profiles as profile
      where profile.id = binder.user_id
    ),
    'cards', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', card.id,
            'card_id', card.card_id,
            'language', card.language,
            'condition', card.condition,
            'variant', card.variant,
            'quantity', card.quantity,
            'grading_company', card.grading_company,
            'grade', card.grade
          )
          order by card.created_at, card.id
        )
        from public.binder_cards as card
        where card.binder_id = binder.id
      ),
      '[]'::jsonb
    )
  )
  from public.binders as binder
  where binder.share_slug = p_share_slug
    and binder.is_public;
$fn$;

comment on function public.get_public_binder(text) is
  'Carpeta pública por su enlace, con el nombre visible de su dueño si guardó uno. Nunca incluye precio pagado, certificado, valor gradeado, correo ni id del dueño. Null si es privada o no existe.';

notify pgrst, 'reload schema';
