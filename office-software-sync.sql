-- =====================================================================
-- RAJU DRIVING SCHOOL — SYNC WITH THE OFFICE SOFTWARE (Driving School Manager)
--
-- Run ONCE in Supabase → SQL Editor. Safe to re-run. Only ADDS one table.
--
-- The office software keeps details the website has no place for
-- (father's name, licence numbers, Form 14 details, notes …). They are kept
-- here, one row per student, readable and writable only by admins.
-- Aadhaar is stored masked (XXXX XXXX 1234); the full number stays on the office PC.
-- =====================================================================

create table if not exists public.student_office_details (
  student_id uuid primary key references public.student_profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.student_office_details enable row level security;

drop policy if exists "Admins manage office details" on public.student_office_details;
create policy "Admins manage office details" on public.student_office_details
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

notify pgrst, 'reload schema';

select 'Office software sync table installed.' as message;
