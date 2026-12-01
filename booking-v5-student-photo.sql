-- =====================================================================
-- RAJU DRIVING SCHOOL — BOOKING V5: STUDENT PHOTO
-- Run ONCE in Supabase → SQL Editor, AFTER booking-v4-instructor-pin-login.sql.
-- Safe to re-run.
--
-- • student_profiles.photo_data holds a small JPEG (the app shrinks every
--   photo to about 15 KB before saving), as a data: URL.
-- • Instructors see the student's photo in their class list.
-- =====================================================================

alter table public.student_profiles add column if not exists photo_data text;
alter table public.student_profiles drop constraint if exists student_profiles_photo_check;
alter table public.student_profiles add constraint student_profiles_photo_check
  check (photo_data is null or (photo_data like 'data:image/jpeg;base64,%' and length(photo_data) <= 24000));

-- Instructor class list now includes the student photo
drop function if exists public.instructor_day(text, date);
create or replace function public.instructor_day(p_token text, p_date date)
returns table (
  booking_id uuid, starts_at timestamptz, ends_at timestamptz, duration_minutes integer,
  status text, attendance text, skill_ratings jsonb, instructor_note text,
  student_id uuid, student_name text, student_phone text, student_photo text,
  package_name text, hours_done numeric, hours_total integer,
  class_number integer, last_ratings jsonb
)
language plpgsql stable security definer set search_path = public
as $$
declare
  me uuid := public.instructor_from_token(p_token);
  tz constant text := 'Asia/Kolkata';
begin
  if me is null then raise exception 'Please log in again.'; end if;
  return query
  select b.id, b.requested_start, b.requested_end, b.duration_minutes,
         b.status, b.attendance, b.skill_ratings, b.instructor_note,
         b.student_id, sp.full_name, sp.phone, sp.photo_data,
         e.package_name,
         (select trim_scale(round(coalesce(sum(x.duration_minutes), 0) / 60.0, 1))
            from public.bookings x where x.enrollment_id = e.id and x.status = 'completed'),
         e.total_hours,
         (select count(*)::int from public.bookings x
           where x.student_id = b.student_id
             and x.status in ('pending_payment','payment_recorded','approved','completed')
             and x.requested_start <= b.requested_start),
         (select x.skill_ratings from public.bookings x
           where x.student_id = b.student_id and x.skill_ratings is not null
             and x.requested_start < b.requested_start
           order by x.requested_start desc limit 1)
  from public.bookings b
  left join public.student_profiles sp on sp.id = b.student_id
  left join public.student_enrollments e on e.id = b.enrollment_id
  where b.assigned_instructor_id = me
    and b.status in ('pending_payment','payment_recorded','approved','completed')
    and (b.requested_start at time zone tz)::date = p_date
  order by b.requested_start;
end;
$$;
grant execute on function public.instructor_day(text,date) to anon, authenticated;

notify pgrst, 'reload schema';
select 'Student photo installed.' as message;
