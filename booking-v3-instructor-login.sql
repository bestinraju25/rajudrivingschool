-- =====================================================================
-- RAJU DRIVING SCHOOL — BOOKING V3: INSTRUCTOR LOGIN  (powers /instructor/)
--
-- Run ONCE in Supabase → SQL Editor, AFTER booking-v2-upgrade.sql.
-- Safe to re-run. Does not change existing bookings or student accounts.
--
-- How instructor login works:
--   1. Admin → Instructors: type the instructor's email in "Login email".
--   2. Instructor opens /instructor/, taps "First time? Create password",
--      uses that same email, confirms the email Supabase sends.
--   3. They see only their own classes and can mark attendance + ratings.
-- =====================================================================

-- 1) Login email on each instructor
alter table public.instructors add column if not exists login_email text;
create unique index if not exists instructors_login_email_key
  on public.instructors (lower(login_email)) where login_email is not null;

-- 2) Which instructor is signed in? (email must be confirmed)
create or replace function public.current_instructor_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select i.id
  from public.instructors i
  join auth.users u on lower(u.email) = lower(i.login_email)
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and i.active
  limit 1;
$$;
revoke all on function public.current_instructor_id() from public;
grant execute on function public.current_instructor_id() to authenticated;

-- 3) Instructor sign-ups must not become students.
--    The existing student sign-up trigger is left untouched; this trigger
--    runs after it ("zz_" sorts last) and removes the student profile when
--    the new account says it is an instructor.
create or replace function public.instructor_signup_cleanup()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce(new.raw_user_meta_data->>'role', '') = 'instructor' then
    delete from public.student_profiles p
    where p.id = new.id
      and not exists (select 1 from public.bookings b where b.student_id = p.id)
      and not exists (select 1 from public.fee_payments f where f.student_id = p.id);
  end if;
  return new;
end;
$$;
drop trigger if exists zz_instructor_signup_cleanup on auth.users;
create trigger zz_instructor_signup_cleanup
  after insert on auth.users
  for each row execute function public.instructor_signup_cleanup();

-- 4) Signed-in instructor's profile (null row when not an instructor)
create or replace function public.instructor_me()
returns table (id uuid, name text, vehicle_types text[], work_days integer[], work_start time, work_end time)
language plpgsql stable security definer set search_path = public
as $$
begin
  return query
  select i.id, i.name, i.vehicle_types, i.work_days, i.work_start, i.work_end
  from public.instructors i where i.id = public.current_instructor_id();
end;
$$;
revoke all on function public.instructor_me() from public;
grant execute on function public.instructor_me() to authenticated;

-- 5) Classes per day for the date strip
create or replace function public.instructor_week(p_from date, p_days integer default 7)
returns table (day date, classes integer, to_mark integer)
language plpgsql stable security definer set search_path = public
as $$
declare
  me uuid := public.current_instructor_id();
  tz constant text := 'Asia/Kolkata';
begin
  if me is null then raise exception 'This account is not linked to an instructor. Please ask the office.'; end if;
  return query
  select d::date,
         count(b.id)::int,
         count(b.id) filter (where b.attendance is null and b.status <> 'completed' and b.requested_start < now())::int
  from generate_series(p_from, p_from + greatest(least(p_days, 31), 1) - 1, interval '1 day') d
  left join public.bookings b
    on b.assigned_instructor_id = me
   and b.status in ('pending_payment','payment_recorded','approved','completed')
   and (b.requested_start at time zone tz)::date = d::date
  group by d
  order by d;
end;
$$;
revoke all on function public.instructor_week(date,integer) from public;
grant execute on function public.instructor_week(date,integer) to authenticated;

-- 6) The instructor's classes for one day, with student + progress info
create or replace function public.instructor_day(p_date date)
returns table (
  booking_id uuid, starts_at timestamptz, ends_at timestamptz, duration_minutes integer,
  status text, attendance text, skill_ratings jsonb, instructor_note text,
  student_id uuid, student_name text, student_phone text,
  package_name text, hours_done numeric, hours_total integer,
  class_number integer, last_ratings jsonb
)
language plpgsql stable security definer set search_path = public
as $$
declare
  me uuid := public.current_instructor_id();
  tz constant text := 'Asia/Kolkata';
begin
  if me is null then raise exception 'This account is not linked to an instructor. Please ask the office.'; end if;
  return query
  select b.id, b.requested_start, b.requested_end, b.duration_minutes,
         b.status, b.attendance, b.skill_ratings, b.instructor_note,
         b.student_id, sp.full_name, sp.phone,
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
revoke all on function public.instructor_day(date) from public;
grant execute on function public.instructor_day(date) to authenticated;

-- 7) Attendance + ratings: admin, or the class's own instructor
--    (instructor: only for classes on or before today)
create or replace function public.booking_mark_attendance(
  p_booking_id uuid, p_attendance text, p_ratings jsonb default null, p_note text default null
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  b public.bookings%rowtype;
  v_admin boolean := public.is_admin();
  me uuid := public.current_instructor_id();
begin
  if p_attendance not in ('present','absent') then raise exception 'Attendance must be present or absent.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
  if not v_admin then
    if me is null or b.assigned_instructor_id is distinct from me then
      raise exception 'You can only mark your own classes.';
    end if;
    if (b.requested_start at time zone 'Asia/Kolkata')::date > (now() at time zone 'Asia/Kolkata')::date then
      raise exception 'You can mark attendance on the day of the class.';
    end if;
  end if;
  if b.status in ('cancelled','rejected') then raise exception 'This booking was cancelled.'; end if;
  update public.bookings
     set status = 'completed',
         attendance = p_attendance,
         skill_ratings = case when p_attendance = 'present' then p_ratings else null end,
         instructor_note = nullif(trim(p_note), ''),
         completed_at = now(),
         updated_at = now()
   where id = p_booking_id;
  return true;
end;
$$;
revoke all on function public.booking_mark_attendance(uuid,text,jsonb,text) from public;
grant execute on function public.booking_mark_attendance(uuid,text,jsonb,text) to authenticated;

notify pgrst, 'reload schema';

select 'Instructor login installed. Add login emails in Admin → Instructors.' as message;
