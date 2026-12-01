-- =====================================================================
-- RAJU DRIVING SCHOOL — BOOKING V4: INSTRUCTOR LOGIN WITH NAME + 4-DIGIT CODE
--
-- Run ONCE in Supabase → SQL Editor, AFTER booking-v3-instructor-login.sql.
-- Safe to re-run. Replaces the email-based instructor login from v3.
--
-- How it works:
--   • Admin → Instructors → "Hours & app login": set each instructor's
--     4-digit login code (and optionally their mobile number).
--   • Instructor opens /instructor/, picks their name, types their code.
--   • 5 wrong codes lock that instructor for 30 minutes.
--   • Codes are stored hashed (bcrypt) in a table nobody can read directly.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1) Login details live in their own locked table (no RLS policies = no direct access)
create table if not exists public.instructor_logins (
  instructor_id uuid primary key references public.instructors(id) on delete cascade,
  phone text,
  pin_hash text,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  updated_at timestamptz not null default now()
);
create unique index if not exists instructor_logins_phone_key on public.instructor_logins(phone);
alter table public.instructor_logins enable row level security;

create table if not exists public.instructor_sessions (
  token_hash text primary key,
  instructor_id uuid not null references public.instructors(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists instructor_sessions_instructor_idx on public.instructor_sessions(instructor_id);
alter table public.instructor_sessions enable row level security;

-- 2) Helpers
create or replace function public.normalize_phone(p text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10)
$$;

create or replace function public.instructor_from_token(p_token text)
returns uuid
language sql stable security definer set search_path = public
as $$
  select s.instructor_id
  from public.instructor_sessions s
  join public.instructors i on i.id = s.instructor_id and i.active
  where s.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and s.expires_at > now()
  limit 1;
$$;
revoke all on function public.instructor_from_token(text) from public, anon, authenticated;

-- 3) Names for the login screen (only instructors who have a login)
create or replace function public.instructor_login_list()
returns table (id uuid, name text)
language sql stable security definer set search_path = public
as $$
  select i.id, i.name
  from public.instructors i
  join public.instructor_logins l on l.instructor_id = i.id and l.pin_hash is not null
  where i.active
  order by i.name;
$$;
grant execute on function public.instructor_login_list() to anon, authenticated;

-- 4) Log in → returns a session token (valid 60 days)
drop function if exists public.instructor_login(uuid, text, text);
create or replace function public.instructor_login(p_instructor_id uuid, p_pin text)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  l public.instructor_logins%rowtype;
  ins public.instructors%rowtype;
  tok text;
begin
  select * into l from public.instructor_logins where instructor_id = p_instructor_id for update;
  select * into ins from public.instructors where id = p_instructor_id and active;
  -- Errors are returned (not raised) so the failed-attempt counter is saved.
  if l.instructor_id is null or ins.id is null or l.pin_hash is null then
    return jsonb_build_object('error', 'Login not set up. Please ask the office.');
  end if;
  if l.locked_until is not null and l.locked_until > now() then
    return jsonb_build_object('error', 'Too many wrong tries. Try again after ' || to_char(l.locked_until at time zone 'Asia/Kolkata', 'HH12:MI AM') || '.');
  end if;
  if l.pin_hash <> extensions.crypt(coalesce(p_pin, ''), l.pin_hash) then
    update public.instructor_logins
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '30 minutes' else null end
     where instructor_id = l.instructor_id;
    if l.failed_attempts + 1 >= 5 then
      return jsonb_build_object('error', 'Too many wrong tries. Locked for 30 minutes.');
    end if;
    return jsonb_build_object('error', 'Wrong code. Please try again.');
  end if;

  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.instructor_sessions (token_hash, instructor_id, expires_at)
  values (encode(sha256(convert_to(tok, 'UTF8')), 'hex'), l.instructor_id, now() + interval '60 days');
  update public.instructor_logins
     set failed_attempts = 0, locked_until = null, last_login_at = now()
   where instructor_id = l.instructor_id;
  delete from public.instructor_sessions where expires_at < now();
  return jsonb_build_object('token', tok, 'name', ins.name);
end;
$$;
grant execute on function public.instructor_login(uuid,text) to anon, authenticated;

create or replace function public.instructor_logout(p_token text)
returns boolean
language sql volatile security definer set search_path = public
as $$
  delete from public.instructor_sessions
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  select true;
$$;
grant execute on function public.instructor_logout(text) to anon, authenticated;

-- 5) Remove the email-based (v3) instructor functions and sign-up trigger
drop function if exists public.instructor_me();
drop function if exists public.instructor_week(date, integer);
drop function if exists public.instructor_day(date);
drop trigger if exists zz_instructor_signup_cleanup on auth.users;
drop function if exists public.instructor_signup_cleanup();

-- 6) Instructor app functions (token based)
create or replace function public.instructor_me(p_token text)
returns table (id uuid, name text, vehicle_types text[], work_days integer[], work_start time, work_end time)
language plpgsql stable security definer set search_path = public
as $$
begin
  return query
  select i.id, i.name, i.vehicle_types, i.work_days, i.work_start, i.work_end
  from public.instructors i where i.id = public.instructor_from_token(p_token);
end;
$$;
grant execute on function public.instructor_me(text) to anon, authenticated;

create or replace function public.instructor_week(p_token text, p_from date, p_days integer default 7)
returns table (day date, classes integer, to_mark integer)
language plpgsql stable security definer set search_path = public
as $$
declare
  me uuid := public.instructor_from_token(p_token);
  tz constant text := 'Asia/Kolkata';
begin
  if me is null then raise exception 'Please log in again.'; end if;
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
grant execute on function public.instructor_week(text,date,integer) to anon, authenticated;

create or replace function public.instructor_day(p_token text, p_date date)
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
  me uuid := public.instructor_from_token(p_token);
  tz constant text := 'Asia/Kolkata';
begin
  if me is null then raise exception 'Please log in again.'; end if;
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
grant execute on function public.instructor_day(text,date) to anon, authenticated;

create or replace function public.instructor_mark_attendance(
  p_token text, p_booking_id uuid, p_attendance text, p_ratings jsonb default null, p_note text default null
) returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  me uuid := public.instructor_from_token(p_token);
  b public.bookings%rowtype;
begin
  if me is null then raise exception 'Please log in again.'; end if;
  if p_attendance not in ('present','absent') then raise exception 'Attendance must be present or absent.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found or b.assigned_instructor_id is distinct from me then raise exception 'You can only mark your own classes.'; end if;
  if (b.requested_start at time zone 'Asia/Kolkata')::date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'You can mark attendance on the day of the class.';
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
grant execute on function public.instructor_mark_attendance(text,uuid,text,jsonb,text) to anon, authenticated;

-- 7) Admin: set mobile / new PIN / see login status
create or replace function public.admin_set_instructor_login(p_instructor_id uuid, p_phone text default null, p_pin text default null)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  ph text := nullif(public.normalize_phone(p_phone), '');
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if ph is not null and length(ph) <> 10 then raise exception 'Enter a 10-digit mobile number.'; end if;
  if p_pin is not null and p_pin !~ '^\d{4}$' then raise exception 'Code must be 4 digits.'; end if;
  if ph is not null and exists (select 1 from public.instructor_logins where phone = ph and instructor_id <> p_instructor_id) then
    raise exception 'That mobile number is already used by another instructor.';
  end if;
  insert into public.instructor_logins (instructor_id, phone, pin_hash)
  values (p_instructor_id, ph, case when p_pin is not null then extensions.crypt(p_pin, extensions.gen_salt('bf')) end)
  on conflict (instructor_id) do update
     set phone = coalesce(excluded.phone, public.instructor_logins.phone),
         pin_hash = coalesce(excluded.pin_hash, public.instructor_logins.pin_hash),
         failed_attempts = 0, locked_until = null, updated_at = now();
  if p_pin is not null then  -- new code logs out old phones
    delete from public.instructor_sessions where instructor_id = p_instructor_id;
  end if;
  return true;
end;
$$;
revoke all on function public.admin_set_instructor_login(uuid,text,text) from public, anon;
grant execute on function public.admin_set_instructor_login(uuid,text,text) to authenticated;

create or replace function public.admin_instructor_logins()
returns table (instructor_id uuid, phone text, has_pin boolean, locked_until timestamptz, last_login_at timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return query select l.instructor_id, l.phone, l.pin_hash is not null, l.locked_until, l.last_login_at from public.instructor_logins l;
end;
$$;
revoke all on function public.admin_instructor_logins() from public, anon;
grant execute on function public.admin_instructor_logins() to authenticated;

notify pgrst, 'reload schema';

select 'Instructor code login installed. Set codes in Admin → Instructors → Hours & app login.' as message;
