-- ACE queda disponible al publicar una carta gradeada, junto con PSA, BGS, CGC, TAG, SGC y Otra.
alter table public.market_listings
  drop constraint if exists market_listings_graded_check;

alter table public.market_listings
  add constraint market_listings_graded_check check (
    case
      when is_graded then
        condition is null and grading_company is not null and grade is not null
        and grading_company in ('PSA', 'BGS', 'CGC', 'TAG', 'SGC', 'ACE', 'Otra')
        and grade in ('10 Black Label', '10', '9.5', '9', '8.5', '8', '7', '6', '5', '4', '3', '2', '1')
        and (grade <> '10 Black Label' or grading_company = 'BGS')
      else grading_company is null and grade is null
    end
  );
