-- =====================================================================
-- RAJU DRIVING SCHOOL — OFFICE SOFTWARE SYNC, PART 2
-- Money in / out, vehicles (with paper expiry dates) and LL / DL tests.
--
-- Run ONCE in Supabase → SQL Editor. Safe to re-run. Only ADDS three tables.
-- Admins can read and change everything; a student can see only their own tests.
-- =====================================================================

create table if not exists public.school_vehicles (
  id uuid primary key default gen_random_uuid(),
  reg_no text not null,
  model text,
  kind text,
  insurance_till date,
  fitness_till date,
  pollution_till date,
  tax_till date,
  permit_till date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.school_vehicles enable row level security;
drop policy if exists "Admins manage vehicles" on public.school_vehicles;
create policy "Admins manage vehicles" on public.school_vehicles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.school_ledger (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  kind text not null check (kind in ('Expense', 'Income')),
  category text not null,
  amount numeric(12,2) not null check (amount >= 0),
  note text,
  vehicle_id uuid references public.school_vehicles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists school_ledger_date_idx on public.school_ledger(entry_date);
alter table public.school_ledger enable row level security;
drop policy if exists "Admins manage ledger" on public.school_ledger;
create policy "Admins manage ledger" on public.school_ledger
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.student_tests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  kind text not null check (kind in ('LL', 'DL')),
  test_date date not null,
  test_time text,
  result text not null default 'Pending',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists student_tests_student_idx on public.student_tests(student_id);
alter table public.student_tests enable row level security;
drop policy if exists "Admins manage student tests" on public.student_tests;
create policy "Admins manage student tests" on public.student_tests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Students see own tests" on public.student_tests;
create policy "Students see own tests" on public.student_tests
  for select to authenticated using (student_id = auth.uid());

notify pgrst, 'reload schema';

select 'Money in/out, vehicles and tests tables installed.' as message;
