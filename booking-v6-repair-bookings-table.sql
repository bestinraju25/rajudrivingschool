-- =====================================================================
-- RAJU DRIVING SCHOOL — BOOKING V6: REPAIR THE LIVE BOOKINGS TABLE
-- Run ONCE in Supabase → SQL Editor. Safe to re-run.
--
-- Why: the live bookings table still had rules from the very first
-- booking system. They checked the OLD columns (start_at / end_at /
-- instructor_id), which new bookings leave empty. An empty time range
-- means "all time", so a student with one approved class "clashed" with
-- every other approved class. The class length was also not calculated.
--
-- This script:
--   1. copies the few old-style rows into the new columns
--   2. calculates duration_minutes automatically (and fixes saved rows)
--   3. removes the old overlap rules and adds correct ones on the new
--      columns (one instructor / one student can't be in two places)
-- Existing bookings are kept. Nothing is deleted.
-- =====================================================================

create extension if not exists btree_gist;

-- 1) Old-style rows → new columns
update public.bookings
   set requested_start = coalesce(requested_start, start_at),
       requested_end = coalesce(requested_end, end_at),
       assigned_instructor_id = coalesce(assigned_instructor_id, instructor_id)
 where requested_start is null and start_at is not null;

-- 2) Class length always follows the booked times
create or replace function public.bookings_fill_duration()
returns trigger language plpgsql as $$
begin
  if new.requested_start is not null and new.requested_end is not null then
    new.duration_minutes := round(extract(epoch from (new.requested_end - new.requested_start)) / 60)::int;
  end if;
  return new;
end;
$$;

do $$
begin
  -- Only needed when duration_minutes is a normal column (not auto-generated).
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'bookings'
               and column_name = 'duration_minutes' and is_generated = 'NEVER') then
    drop trigger if exists bookings_fill_duration on public.bookings;
    create trigger bookings_fill_duration
      before insert or update of requested_start, requested_end on public.bookings
      for each row execute function public.bookings_fill_duration();
    update public.bookings
       set duration_minutes = round(extract(epoch from (requested_end - requested_start)) / 60)::int
     where requested_start is not null and requested_end is not null
       and duration_minutes is distinct from round(extract(epoch from (requested_end - requested_start)) / 60)::int;
  end if;
end $$;

-- 3a) Remove overlap rules that look at the old columns
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.bookings'::regclass and contype = 'x'
      and pg_get_constraintdef(oid) !~ 'requested_start'
  loop
    execute format('alter table public.bookings drop constraint %I', c.conname);
  end loop;
end $$;

-- 3b) Correct overlap rules on the columns the booking system uses
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.bookings'::regclass and contype = 'x'
                   and pg_get_constraintdef(oid) ~ 'assigned_instructor_id') then
    alter table public.bookings add constraint bookings_instructor_no_overlap
      exclude using gist (assigned_instructor_id with =, tstzrange(requested_start, requested_end, '[)') with &&)
      where (assigned_instructor_id is not null and requested_start is not null and requested_end is not null
             and status in ('pending_payment','payment_recorded','approved','completed'));
  end if;
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.bookings'::regclass and contype = 'x'
                   and pg_get_constraintdef(oid) ~ 'student_id' and pg_get_constraintdef(oid) ~ 'requested_start') then
    alter table public.bookings add constraint bookings_student_no_overlap
      exclude using gist (student_id with =, tstzrange(requested_start, requested_end, '[)') with &&)
      where (requested_start is not null and requested_end is not null
             and status in ('pending_payment','payment_recorded','approved','completed'));
  end if;
end $$;

notify pgrst, 'reload schema';

select 'Bookings table repaired: ' ||
  (select count(*) from pg_constraint where conrelid = 'public.bookings'::regclass and contype = 'x') ||
  ' overlap rules on the new columns.' as message;
