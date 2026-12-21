-- Administración → Reseñas, filtro por carrera: the careers of each reviewed course, in one call.
--
-- A course (courses.siu_subject_code) belongs to every career that has its subject in one of its
-- plans. Two links, joined with union:
--   * offerings.plan_id: the offer import only publishes a course to a plan when its SIU subject
--     matched a subject of that plan (by subject_siu_codes or, failing that, by name), so an
--     offering of the course in a plan means the subject is in that plan, also for name matches
--     that never got a row in subject_siu_codes.
--   * subject_siu_codes → subjects.plan_id: plans that list the subject by its SIU code although
--     the course was never published to them (older plans, plans whose offer was not loaded).
-- A shared subject (e.g. Álgebra Lineal) returns one row per career.
--
-- Only course ids and career ids: never review_authors or user ids (admins never see who wrote a
-- review). Dolly opinions (historical_reviews) are not moderated here, so only courses with app
-- reviews are returned.

create function public.admin_review_careers()
returns table (course_id bigint, career_id text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'only admins' using errcode = '42501';
  end if;
  return query
  with reviewed as (
    select distinct r.course_id as id from public.reviews r
  ),
  course_plans as (
    select o.course_id as cid, o.plan_id as pid
    from public.offerings o
    join reviewed rv on rv.id = o.course_id
    union
    select c.id, s.plan_id
    from reviewed rv
    join public.courses c on c.id = rv.id
    join public.subject_siu_codes sc on sc.siu_code = c.siu_subject_code
    join public.subjects s on s.id = sc.subject_id
  )
  select distinct cp.cid, p.career_id
  from course_plans cp
  join public.plans p on p.id = cp.pid
  order by 1, 2;
end;
$$;

revoke execute on function public.admin_review_careers() from public;
grant execute on function public.admin_review_careers() to authenticated;
