-- =====================================================================
-- RAJU DRIVING SCHOOL — STUDENT LOGIN WITH MOBILE NUMBER + ACCESS CODE
--
-- Run ONCE in Supabase → SQL Editor. Safe to re-run.
-- Only ADDS three small locked tables and a few functions. Nothing existing
-- is changed or removed, and students who log in with email keep working.
--
-- How it works:
--   • A student logs in at /students/ with their mobile number and the
--     school's access code (1969 unless changed). If several students share
--     one mobile number (brothers, sisters), they pick their name.
--   • A student may set their own 4–6 digit code in the app ("Me" tab).
--     After that only their own code works for them. Admin can reset it,
--     and then the school code works again.
--   • 8 wrong codes for one mobile number lock it for 10 minutes.
--   • The check itself runs in the Edge Function "student-access"
--     (see supabase/functions/student-access/index.ts), which also lets the
--     office add students who have no email.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- 1) Locked tables: RLS on and no policies, so nobody can read them directly.
create table if not exists public.student_pins (
  student_id uuid primary key references public.student_profiles(id) on delete cascade,
  pin_hash text not null,
  updated_at timestamptz not null default now()
);
alter table public.student_pins enable row level security;

create table if not exists public.student_login_guard (
  phone text primary key,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.student_login_guard enable row level security;

create table if not exists public.portal_settings (
  id integer primary key default 1 check (id = 1),
  student_default_code text not null default '1969',
  updated_at timestamptz not null default now()
);
alter table public.portal_settings enable row level security;
insert into public.portal_settings (id) values (1) on conflict (id) do nothing;

-- normalize_phone() already exists from the instructor login; created here too in case it does not.
create or replace function public.normalize_phone(p text)
returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10)
$$;

create index if not exists student_profiles_phone_norm_idx on public.student_profiles (public.normalize_phone(phone));

-- 2) Used only by the Edge Function (service role). Not callable from the browser.
create or replace function public.student_code_check(p_phone text, p_code text, p_student_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  ph text := public.normalize_phone(p_phone);
  g public.student_login_guard%rowtype;
  matches jsonb;
  n integer;
  sid uuid;
  own text;
  school_code text;
begin
  if length(ph) <> 10 then return jsonb_build_object('error', 'Enter your 10-digit mobile number.'); end if;
  select * into g from public.student_login_guard where phone = ph;
  if g.locked_until is not null and g.locked_until > now() then
    return jsonb_build_object('error', 'Too many wrong tries. Try again after ' || to_char(g.locked_until at time zone 'Asia/Kolkata', 'HH12:MI AM') || '.');
  end if;

  select count(*), jsonb_agg(jsonb_build_object('id', id, 'name', full_name) order by full_name)
    into n, matches
    from public.student_profiles where public.normalize_phone(phone) = ph;
  if n = 0 then return jsonb_build_object('error', 'This mobile number is not registered with the school. Please contact the office.'); end if;
  if n > 1 and p_student_id is null then return jsonb_build_object('choose', matches); end if;
  sid := coalesce(p_student_id, (matches->0->>'id')::uuid);
  if not exists (select 1 from public.student_profiles where id = sid and public.normalize_phone(phone) = ph) then
    return jsonb_build_object('error', 'Please choose your name again.');
  end if;

  select pin_hash into own from public.student_pins where student_id = sid;
  select student_default_code into school_code from public.portal_settings where id = 1;
  if (own is not null and own = extensions.crypt(coalesce(p_code, ''), own))
     or (own is null and coalesce(p_code, '') = coalesce(school_code, '1969')) then
    delete from public.student_login_guard where phone = ph;
    return jsonb_build_object('student_id', sid, 'own_code', own is not null);
  end if;

  insert into public.student_login_guard (phone, failed_attempts, locked_until, updated_at)
  values (ph, 1, null, now())
  on conflict (phone) do update
     set failed_attempts = public.student_login_guard.failed_attempts + 1,
         locked_until = case when public.student_login_guard.failed_attempts + 1 >= 8 then now() + interval '10 minutes' end,
         updated_at = now();
  return jsonb_build_object('error', case when own is not null then 'Wrong code. You set your own code — use that one, or ask the office to reset it.' else 'Wrong code. Please try again.' end);
end;
$$;
revoke all on function public.student_code_check(text, text, uuid) from public, anon, authenticated;

-- 3) Student, logged in: set or remove their own code
create or replace function public.student_set_own_code(p_code text)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.student_profiles where id = auth.uid()) then raise exception 'Please log in again.'; end if;
  if p_code is null or p_code = '' then delete from public.student_pins where student_id = auth.uid(); return true; end if;
  if p_code !~ '^\d{4,6}$' then raise exception 'Your code must be 4 to 6 digits.'; end if;
  insert into public.student_pins (student_id, pin_hash) values (auth.uid(), extensions.crypt(p_code, extensions.gen_salt('bf')))
  on conflict (student_id) do update set pin_hash = excluded.pin_hash, updated_at = now();
  return true;
end;
$$;
revoke all on function public.student_set_own_code(text) from public, anon;
grant execute on function public.student_set_own_code(text) to authenticated;

create or replace function public.student_has_own_code()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.student_pins where student_id = auth.uid());
$$;
revoke all on function public.student_has_own_code() from public, anon;
grant execute on function public.student_has_own_code() to authenticated;

-- 4) Admin: reset a student's own code; see / change the school code
create or replace function public.admin_reset_student_code(p_student_id uuid)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  delete from public.student_pins where student_id = p_student_id;
  return true;
end;
$$;
revoke all on function public.admin_reset_student_code(uuid) from public, anon;
grant execute on function public.admin_reset_student_code(uuid) to authenticated;

create or replace function public.admin_student_default_code()
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  return (select student_default_code from public.portal_settings where id = 1);
end;
$$;
revoke all on function public.admin_student_default_code() from public, anon;
grant execute on function public.admin_student_default_code() to authenticated;

create or replace function public.admin_set_student_default_code(p_code text)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access required.'; end if;
  if p_code !~ '^\d{4,6}$' then raise exception 'The code must be 4 to 6 digits.'; end if;
  update public.portal_settings set student_default_code = p_code, updated_at = now() where id = 1;
  return true;
end;
$$;
revoke all on function public.admin_set_student_default_code(text) from public, anon;
grant execute on function public.admin_set_student_default_code(text) to authenticated;

notify pgrst, 'reload schema';

select 'Student mobile login installed. Next: add the Edge Function "student-access".' as message;
