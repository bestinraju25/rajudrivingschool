-- =====================================================================
-- RAJU DRIVING SCHOOL — BOOKING V2 UPGRADE  (powers /booking/ and
-- /admin-dashboard/booking-desk/)
--
-- Run ONCE in Supabase → SQL Editor, AFTER the existing booking SQL.
-- It is additive and safe to re-run: existing tables, bookings, payments
-- and the old student-dashboard booking functions are left untouched.
--
-- Adds:
--   • Instructor profile + working days/hours + vehicle types
--   • Booking rules (notice period, advance window, cancel cut-off,
--     daily hour limit, optional auto-approve)
--   • Course packages + student enrolments (hours included, validity)
--   • Admin booking on a student's behalf, incl. repeat bookings
--   • Attendance + skill ratings after each class
-- =====================================================================

create extension if not exists btree_gist;

-- ---------------------------------------------------------------------
-- 1) Instructor profile, vehicle types and working hours
-- ---------------------------------------------------------------------
alter table public.instructors
  add column if not exists gender text,
  add column if not exists experience_years integer,
  add column if not exists languages text,
  add column if not exists bio text,
  add column if not exists photo_url text,
  add column if not exists vehicle_types text[] not null default '{car,two_wheeler}',
  add column if not exists work_days integer[] not null default '{0,1,2,3,4,5,6}',
  add column if not exists work_start time not null default '08:00',
  add column if not exists work_end time not null default '19:00';

alter table public.instructors drop constraint if exists instructors_gender_check;
alter table public.instructors add constraint instructors_gender_check
  check (gender is null or gender in ('male','female'));
alter table public.instructors drop constraint if exists instructors_work_hours_check;
alter table public.instructors add constraint instructors_work_hours_check
  check (work_end > work_start);

-- ---------------------------------------------------------------------
-- 2) Booking rules (single settings row, id = 1)
-- ---------------------------------------------------------------------
alter table public.school_settings
  add column if not exists min_notice_hours integer not null default 2,
  add column if not exists max_advance_days integer not null default 30,
  add column if not exists cancel_cutoff_hours integer not null default 12,
  add column if not exists max_hours_per_day integer not null default 2,
  add column if not exists student_auto_approve boolean not null default false;

insert into public.school_settings (id, hourly_class_fee)
select 1, 0 where not exists (select 1 from public.school_settings where id = 1);

-- ---------------------------------------------------------------------
-- 3) Course packages and student enrolments
-- ---------------------------------------------------------------------
create table if not exists public.course_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  vehicle_type text not null check (vehicle_type in ('car','two_wheeler','heavy')),
  total_hours integer not null check (total_hours > 0),
  validity_days integer not null default 60 check (validity_days > 0),
  fee numeric(10,2) not null default 0 check (fee >= 0),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.student_enrollments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  package_id uuid references public.course_packages(id) on delete set null,
  package_name text not null,
  vehicle_type text not null check (vehicle_type in ('car','two_wheeler','heavy')),
  total_hours integer not null check (total_hours > 0),
  starts_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  expires_on date not null,
  fee numeric(10,2) not null default 0,
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (expires_on >= starts_on)
);
create index if not exists student_enrollments_student_idx
  on public.student_enrollments(student_id, status);

-- ---------------------------------------------------------------------
-- 4) Extra booking columns
-- ---------------------------------------------------------------------
alter table public.bookings
  add column if not exists enrollment_id uuid references public.student_enrollments(id) on delete set null,
  add column if not exists booked_by uuid references auth.users(id) on delete set null,
  add column if not exists booked_by_role text,
  add column if not exists attendance text,
  add column if not exists skill_ratings jsonb,
  add column if not exists instructor_note text,
  add column if not exists completed_at timestamptz;

alter table public.bookings drop constraint if exists bookings_attendance_check;
alter table public.bookings add constraint bookings_attendance_check
  check (attendance is null or attendance in ('present','absent'));
alter table public.bookings drop constraint if exists bookings_booked_by_role_check;
alter table public.bookings add constraint bookings_booked_by_role_check
  check (booked_by_role is null or booked_by_role in ('student','admin'));

create index if not exists bookings_instructor_time_idx
  on public.bookings(assigned_instructor_id, requested_start);
create index if not exists bookings_enrollment_idx on public.bookings(enrollment_id);

-- ---------------------------------------------------------------------
-- 5) RLS for the new tables (+ make sure admins can edit instructors)
-- ---------------------------------------------------------------------
alter table public.course_packages enable row level security;
alter table public.student_enrollments enable row level security;

drop policy if exists "Signed-in users view packages" on public.course_packages;
create policy "Signed-in users view packages" on public.course_packages
  for select to authenticated using (active or public.is_admin());
drop policy if exists "Admins manage packages" on public.course_packages;
create policy "Admins manage packages" on public.course_packages
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Students view own enrollments" on public.student_enrollments;
create policy "Students view own enrollments" on public.student_enrollments
  for select to authenticated using (student_id = auth.uid() or public.is_admin());
drop policy if exists "Admins manage enrollments" on public.student_enrollments;
create policy "Admins manage enrollments" on public.student_enrollments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage instructors" on public.instructors;
create policy "Admins manage instructors" on public.instructors
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 6) Helpers
-- ---------------------------------------------------------------------

-- State of one slot for one instructor, seen by one student.
-- Never reveals who booked a slot.
create or replace function public.booking_slot_state(
  p_instructor_id uuid, p_student_id uuid, p_start timestamptz, p_end timestamptz
) returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  hit record;
  r tstzrange := tstzrange(p_start, p_end, '[)');
begin
  select b.student_id into hit
  from public.bookings b
  where b.assigned_instructor_id = p_instructor_id
    and b.status in ('pending_payment','payment_recorded','approved','completed')
    and tstzrange(b.requested_start, b.requested_end, '[)') && r
  limit 1;
  if found then
    return case when hit.student_id = p_student_id then 'mine' else 'booked' end;
  end if;

  if exists (select 1 from public.instructor_unavailability u
             where u.instructor_id = p_instructor_id
               and tstzrange(u.start_at, u.end_at, '[)') && r) then
    return 'unavailable';
  end if;

  if p_student_id is not null and exists (
       select 1 from public.bookings b
       where b.student_id = p_student_id
         and b.status in ('pending_payment','payment_recorded','approved','completed')
         and tstzrange(b.requested_start, b.requested_end, '[)') && r) then
    return 'clash';   -- student already has a class with another instructor
  end if;

  return 'available';
end;
$$;
revoke all on function public.booking_slot_state(uuid,uuid,timestamptz,timestamptz) from public;

-- Hours used per enrolment (booked + completed, cancellations excluded).
create or replace function public.booking_enrollment_usage(p_student_id uuid default null)
returns table (
  id uuid, package_name text, vehicle_type text, total_hours integer,
  starts_on date, expires_on date, status text, fee numeric,
  hours_booked numeric, hours_completed numeric, hours_left numeric
)
language plpgsql stable security definer set search_path = public
as $$
declare
  v_student uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  v_student := case when public.is_admin() and p_student_id is not null
                    then p_student_id else auth.uid() end;
  return query
  select e.id, e.package_name, e.vehicle_type, e.total_hours, e.starts_on, e.expires_on,
         e.status, e.fee,
         trim_scale(round(coalesce(sum(b.duration_minutes) filter (where b.status in ('pending_payment','payment_recorded','approved','completed')), 0) / 60.0, 1)),
         trim_scale(round(coalesce(sum(b.duration_minutes) filter (where b.status = 'completed'), 0) / 60.0, 1)),
         trim_scale(round(e.total_hours - coalesce(sum(b.duration_minutes) filter (where b.status in ('pending_payment','payment_recorded','approved','completed')), 0) / 60.0, 1))
  from public.student_enrollments e
  left join public.bookings b on b.enrollment_id = e.id
  where e.student_id = v_student
  group by e.id
  order by (e.status = 'active') desc, e.expires_on;
end;
$$;
revoke all on function public.booking_enrollment_usage(uuid) from public;
grant execute on function public.booking_enrollment_usage(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7) Slots for one instructor on one day
--    status: available | booked | mine | unavailable | clash | closed
--    A non-working day returns no rows.
-- ---------------------------------------------------------------------
create or replace function public.booking_day_slots(
  p_instructor_id uuid, p_date date, p_student_id uuid default null
) returns table (slot_start timestamptz, slot_end timestamptz, status text)
language plpgsql stable security definer set search_path = public
as $$
declare
  tz constant text := 'Asia/Kolkata';
  v_admin boolean := public.is_admin();
  v_student uuid;
  ins public.instructors%rowtype;
  st public.school_settings%rowtype;
  s timestamptz;
  day_end timestamptz;
  earliest timestamptz;
  latest timestamptz;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  v_student := case when v_admin and p_student_id is not null then p_student_id else auth.uid() end;

  select * into ins from public.instructors i where i.id = p_instructor_id and i.active;
  if not found then raise exception 'Instructor not found.'; end if;
  select * into st from public.school_settings where id = 1;

  if not (extract(dow from p_date)::int = any(ins.work_days)) then return; end if;

  earliest := now() + case when v_admin then interval '0' else make_interval(hours => coalesce(st.min_notice_hours, 0)) end;
  latest   := case when v_admin then 'infinity'::timestamptz else now() + make_interval(days => coalesce(st.max_advance_days, 30)) end;

  s := (p_date + ins.work_start) at time zone tz;
  day_end := (p_date + ins.work_end) at time zone tz;

  while s + interval '1 hour' <= day_end loop
    slot_start := s;
    slot_end := s + interval '1 hour';
    status := public.booking_slot_state(p_instructor_id, v_student, slot_start, slot_end);
    if status = 'available' and (slot_start < earliest or slot_start > latest) then
      status := 'closed';
    end if;
    return next;
    s := s + interval '1 hour';
  end loop;
end;
$$;
revoke all on function public.booking_day_slots(uuid,date,uuid) from public;
grant execute on function public.booking_day_slots(uuid,date,uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 8) Instructor cards with free-slot count for the next N days
-- ---------------------------------------------------------------------
create or replace function public.booking_instructors(
  p_vehicle_type text default null, p_days integer default 7, p_student_id uuid default null
) returns table (
  id uuid, name text, gender text, experience_years integer, languages text,
  bio text, photo_url text, vehicle_types text[], work_days integer[],
  work_start time, work_end time, free_slots integer
)
language plpgsql stable security definer set search_path = public
as $$
declare
  tz constant text := 'Asia/Kolkata';
  today date := (now() at time zone tz)::date;
  r public.instructors%rowtype;
  n integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  for r in
    select * from public.instructors i
    where i.active and (p_vehicle_type is null or p_vehicle_type = any(i.vehicle_types))
    order by i.name
  loop
    select count(*) into n
    from generate_series(0, greatest(least(p_days, 31), 1) - 1) d,
         lateral public.booking_day_slots(r.id, today + d, p_student_id) x
    where x.status = 'available';
    id := r.id; name := r.name; gender := r.gender; experience_years := r.experience_years;
    languages := r.languages; bio := r.bio; photo_url := r.photo_url;
    vehicle_types := r.vehicle_types; work_days := r.work_days;
    work_start := r.work_start; work_end := r.work_end; free_slots := n;
    return next;
  end loop;
end;
$$;
revoke all on function public.booking_instructors(text,integer,uuid) from public;
grant execute on function public.booking_instructors(text,integer,uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 9) Create booking(s)
--    Student: books for self, one class at a time.
--    Admin:   books for any student (p_student_id), can repeat daily for
--             up to 30 days; clashing days are skipped and reported.
--    Returns {"created":[...ids], "skipped":[{"date":..,"reason":..}]}
-- ---------------------------------------------------------------------
create or replace function public.booking_create(
  p_instructor_id uuid,
  p_start timestamptz,
  p_duration_minutes integer default 60,
  p_student_id uuid default null,
  p_repeat_days integer default 1,
  p_enrollment_id uuid default null,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  tz constant text := 'Asia/Kolkata';
  v_admin boolean := public.is_admin();
  v_student uuid;
  ins public.instructors%rowtype;
  st public.school_settings%rowtype;
  enr public.student_enrollments%rowtype;
  has_enr boolean := false;
  any_active_enr boolean;
  used_hours numeric;
  day_hours numeric;
  s timestamptz;
  e timestamptz;
  ls timestamp;
  le timestamp;
  reason text;
  new_id uuid;
  created jsonb := '[]'::jsonb;
  skipped jsonb := '[]'::jsonb;
  i integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  if p_student_id is not null and p_student_id <> auth.uid() and not v_admin then
    raise exception 'Only the school office can book for another student.';
  end if;
  v_student := coalesce(case when v_admin then p_student_id end, auth.uid());

  if not exists (select 1 from public.student_profiles where id = v_student) then
    raise exception 'Student profile not found.';
  end if;
  if p_duration_minutes not in (60, 120) then raise exception 'Class duration must be 1 or 2 hours.'; end if;
  if coalesce(p_repeat_days, 1) < 1 or p_repeat_days > 30 then raise exception 'Repeat must be between 1 and 30 days.'; end if;
  if p_repeat_days > 1 and not v_admin then raise exception 'Only the school office can create repeat bookings.'; end if;

  select * into ins from public.instructors where id = p_instructor_id and active;
  if not found then raise exception 'The selected instructor is not available.'; end if;
  select * into st from public.school_settings where id = 1;

  -- Which course package does this booking use?
  if p_enrollment_id is not null then
    select * into enr from public.student_enrollments
    where id = p_enrollment_id and student_id = v_student and status = 'active';
    if not found then raise exception 'That course package is not active for this student.'; end if;
    has_enr := true;
  else
    select * into enr from public.student_enrollments
    where student_id = v_student and status = 'active'
      and expires_on >= (now() at time zone tz)::date
      and vehicle_type = any(ins.vehicle_types)
    order by expires_on limit 1;
    has_enr := found;
    if not has_enr then
      select exists (select 1 from public.student_enrollments
                     where student_id = v_student and status = 'active'
                       and expires_on >= (now() at time zone tz)::date)
        into any_active_enr;
      if any_active_enr then
        raise exception '% does not teach the vehicle in your course package. Please choose another instructor.', ins.name;
      end if;
    end if;
  end if;
  if has_enr and not (enr.vehicle_type = any(ins.vehicle_types)) then
    raise exception '% does not teach the vehicle in this course package.', ins.name;
  end if;

  for i in 0 .. coalesce(p_repeat_days, 1) - 1 loop
    s  := p_start + make_interval(days => i);
    e  := s + make_interval(mins => p_duration_minutes);
    ls := s at time zone tz;
    le := e at time zone tz;
    reason := null;

    if extract(minute from ls) <> 0 or extract(second from ls) <> 0 then
      reason := 'Classes must start on the hour.';
    elsif not (extract(dow from ls)::int = any(ins.work_days)) then
      reason := ins.name || ' does not work on this day.';
    elsif ls::time < ins.work_start or le::time > ins.work_end or le::date <> ls::date then
      reason := 'Outside ' || ins.name || '''s working hours (' || to_char(ins.work_start, 'HH12:MI AM') || ' – ' || to_char(ins.work_end, 'HH12:MI AM') || ').';
    elsif s <= now() then
      reason := 'This time has already passed.';
    elsif not v_admin and s < now() + make_interval(hours => coalesce(st.min_notice_hours, 0)) then
      reason := 'Please book at least ' || st.min_notice_hours || ' hours in advance.';
    elsif not v_admin and s > now() + make_interval(days => coalesce(st.max_advance_days, 30)) then
      reason := 'You can book up to ' || st.max_advance_days || ' days ahead.';
    elsif exists (select 1 from public.instructor_unavailability u
                  where u.instructor_id = p_instructor_id
                    and tstzrange(u.start_at, u.end_at, '[)') && tstzrange(s, e, '[)')) then
      reason := ins.name || ' is on leave / not available at this time.';
    elsif exists (select 1 from public.bookings b
                  where b.assigned_instructor_id = p_instructor_id
                    and b.status in ('pending_payment','payment_recorded','approved','completed')
                    and tstzrange(b.requested_start, b.requested_end, '[)') && tstzrange(s, e, '[)')) then
      reason := ins.name || ' is already booked at this time.';
    elsif exists (select 1 from public.bookings b
                  where b.student_id = v_student
                    and b.status in ('pending_payment','payment_recorded','approved','completed')
                    and tstzrange(b.requested_start, b.requested_end, '[)') && tstzrange(s, e, '[)')) then
      reason := 'The student already has a class at this time.';
    end if;

    if reason is null and not v_admin then
      select coalesce(sum(b.duration_minutes), 0) / 60.0 into day_hours
      from public.bookings b
      where b.student_id = v_student
        and b.status in ('pending_payment','payment_recorded','approved','completed')
        and (b.requested_start at time zone tz)::date = ls::date;
      if day_hours + p_duration_minutes / 60.0 > coalesce(st.max_hours_per_day, 2) then
        reason := 'You can book up to ' || st.max_hours_per_day || ' hour(s) per day.';
      end if;
    end if;

    if reason is null and has_enr then
      if ls::date > enr.expires_on then
        reason := 'Your "' || enr.package_name || '" package expires on ' || to_char(enr.expires_on, 'DD Mon YYYY') || '.';
      elsif ls::date < enr.starts_on then
        reason := 'Your "' || enr.package_name || '" package starts on ' || to_char(enr.starts_on, 'DD Mon YYYY') || '.';
      else
        select trim_scale(round(coalesce(sum(b.duration_minutes), 0) / 60.0, 1)) into used_hours
        from public.bookings b
        where b.enrollment_id = enr.id
          and b.status in ('pending_payment','payment_recorded','approved','completed');
        if used_hours + p_duration_minutes / 60.0 > enr.total_hours then
          reason := 'No hours left in "' || enr.package_name || '" (' || used_hours || ' of ' || enr.total_hours || ' used).';
        end if;
      end if;
    end if;

    if reason is null then
      begin
        insert into public.bookings (
          student_id, requested_start, requested_end,
          preferred_instructor_id, assigned_instructor_id,
          status, class_fee, student_note,
          enrollment_id, booked_by, booked_by_role, approved_by, approved_at
        ) values (
          v_student, s, e, p_instructor_id, p_instructor_id,
          case when v_admin or coalesce(st.student_auto_approve, false) then 'approved' else 'pending_payment' end,
          case when has_enr then 0 else coalesce(st.hourly_class_fee, 0) * (p_duration_minutes / 60.0) end,
          case when v_admin then null else nullif(trim(p_note), '') end,
          case when has_enr then enr.id end,
          auth.uid(),
          case when v_admin then 'admin' else 'student' end,
          case when v_admin or coalesce(st.student_auto_approve, false) then auth.uid() end,
          case when v_admin or coalesce(st.student_auto_approve, false) then now() end
        ) returning bookings.id into new_id;
        if v_admin and nullif(trim(p_note), '') is not null then
          update public.bookings set admin_note = trim(p_note) where bookings.id = new_id;
        end if;
        created := created || to_jsonb(new_id);
      exception
        when exclusion_violation then reason := ins.name || ' was just booked by someone else.';
        when raise_exception then reason := sqlerrm;
      end;
    end if;

    if reason is not null then
      if coalesce(p_repeat_days, 1) = 1 then raise exception '%', reason; end if;
      skipped := skipped || jsonb_build_object('date', to_char(ls, 'Dy DD Mon'), 'reason', reason);
    end if;
  end loop;

  return jsonb_build_object('created', created, 'skipped', skipped);
end;
$$;
revoke all on function public.booking_create(uuid,timestamptz,integer,uuid,integer,uuid,text) from public;
grant execute on function public.booking_create(uuid,timestamptz,integer,uuid,integer,uuid,text) to authenticated;

-- ---------------------------------------------------------------------
-- 10) Cancel a booking (students: own, before the cut-off; admin: any)
-- ---------------------------------------------------------------------
create or replace function public.booking_cancel(p_booking_id uuid, p_reason text default null)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_admin boolean := public.is_admin();
  b public.bookings%rowtype;
  cutoff integer;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
  if not v_admin and b.student_id <> auth.uid() then raise exception 'Booking not found.'; end if;
  if b.status not in ('pending_payment','payment_recorded','approved') then
    raise exception 'This booking can no longer be cancelled.';
  end if;
  if not v_admin then
    select cancel_cutoff_hours into cutoff from public.school_settings where id = 1;
    if b.requested_start < now() + make_interval(hours => coalesce(cutoff, 0)) then
      raise exception 'Classes can only be cancelled at least % hours before the start. Please call the school.', cutoff;
    end if;
  end if;
  update public.bookings
     set status = 'cancelled',
         admin_note = case when v_admin and nullif(trim(p_reason), '') is not null
                           then concat_ws(' · ', admin_note, 'Cancelled: ' || trim(p_reason)) else admin_note end,
         student_note = case when not v_admin and nullif(trim(p_reason), '') is not null
                             then concat_ws(' · ', student_note, 'Cancelled: ' || trim(p_reason)) else student_note end,
         updated_at = now()
   where id = p_booking_id;
  return true;
end;
$$;
revoke all on function public.booking_cancel(uuid,text) from public;
grant execute on function public.booking_cancel(uuid,text) to authenticated;

-- ---------------------------------------------------------------------
-- 11) Attendance + skill ratings (admin). Absent still uses the hours.
--     p_ratings example: {"steering":4,"clutch":3,"parking":2}
-- ---------------------------------------------------------------------
create or replace function public.booking_mark_attendance(
  p_booking_id uuid, p_attendance text, p_ratings jsonb default null, p_note text default null
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  b public.bookings%rowtype;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_attendance not in ('present','absent') then raise exception 'Attendance must be present or absent.'; end if;
  select * into b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found.'; end if;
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

-- ---------------------------------------------------------------------
-- 12) Enrol a student in a package (admin)
-- ---------------------------------------------------------------------
create or replace function public.booking_enroll_student(
  p_student_id uuid, p_package_id uuid, p_starts_on date default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  p public.course_packages%rowtype;
  d date := coalesce(p_starts_on, (now() at time zone 'Asia/Kolkata')::date);
  new_id uuid;
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  select * into p from public.course_packages where id = p_package_id;
  if not found then raise exception 'Package not found.'; end if;
  if not exists (select 1 from public.student_profiles where id = p_student_id) then
    raise exception 'Student not found.';
  end if;
  insert into public.student_enrollments
    (student_id, package_id, package_name, vehicle_type, total_hours, starts_on, expires_on, fee, created_by)
  values
    (p_student_id, p.id, p.name, p.vehicle_type, p.total_hours, d, d + p.validity_days, p.fee, auth.uid())
  returning id into new_id;
  -- Add the package fee to the student's course fee so the existing fee summary stays correct.
  update public.student_profiles
     set total_course_fee = coalesce(total_course_fee, 0) + p.fee
   where id = p_student_id;
  return new_id;
end;
$$;
revoke all on function public.booking_enroll_student(uuid,uuid,date) from public;
grant execute on function public.booking_enroll_student(uuid,uuid,date) to authenticated;

-- ---------------------------------------------------------------------
-- 13) Starter packages (only if none exist yet — edit prices in admin)
-- ---------------------------------------------------------------------
insert into public.course_packages (name, vehicle_type, total_hours, validity_days, fee, description)
select * from (values
  ('Car – Beginner',          'car',         20, 60, 0::numeric, 'Full course for new drivers'),
  ('Car – Refresher',         'car',          5, 30, 0::numeric, 'For licence holders who need confidence'),
  ('Two Wheeler – Beginner',  'two_wheeler', 10, 45, 0::numeric, 'Balance, gears and road practice')
) v(name, vehicle_type, total_hours, validity_days, fee, description)
where not exists (select 1 from public.course_packages);

notify pgrst, 'reload schema';

select 'Raju Driving School booking v2 installed. Open /booking/ and /admin-dashboard/booking-desk/.' as message;
