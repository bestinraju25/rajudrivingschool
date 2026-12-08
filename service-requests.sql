-- RAJU DRIVING SCHOOL: ONLINE SERVICE REQUESTS (/apply/)
-- Additive and safe to run again. Adds one table, one private file store and four functions.
-- Customers (not signed in) can only: start a request, add files to their own new request, finish it,
-- and check its status with the reference number AND the phone number. They can never read requests or files.
-- Only active admins (public.is_admin()) can read, change or delete.
begin;

create sequence if not exists public.service_request_seq;

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  service text not null check (service in ('new-licence','licence-renewal','heavy-licence','international-permit','rc-renewal-tax','theory-classes')),
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text not null check (phone ~ '^[0-9]{10,15}$'),
  details jsonb not null default '[]',
  files jsonb not null default '[]',
  status text not null default 'uploading' check (status in ('uploading','new','checking','need_info','in_progress','done','cancelled')),
  customer_note text not null default '',
  office_note text not null default '',
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists service_requests_created_idx on public.service_requests (created_at desc);
create index if not exists service_requests_phone_idx on public.service_requests (phone, created_at);

alter table public.service_requests enable row level security;
revoke all on public.service_requests from anon;
grant select, update, delete on public.service_requests to authenticated;
drop policy if exists "Admins manage service requests" on public.service_requests;
create policy "Admins manage service requests" on public.service_requests for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 1. start
create or replace function public.service_request_start(p_service text, p_name text, p_phone text, p_details jsonb, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.service_requests;
begin
  if p_consent is not true then raise exception 'Please accept the privacy note.'; end if;
  if p_phone is null or p_phone !~ '^[0-9]{10,15}$' then raise exception 'Enter a full mobile number.'; end if;
  if jsonb_typeof(p_details) is distinct from 'array' or pg_column_size(p_details) > 8000 then raise exception 'Some details are too long.'; end if;
  if (select count(*) from public.service_requests where phone = p_phone and created_at > now() - interval '1 day') >= 6 then
    raise exception 'Too many requests from this number today. Please call us.'; end if;
  if (select count(*) from public.service_requests where created_at > now() - interval '1 hour') >= 60 then
    raise exception 'We are busy right now. Please try again in an hour.'; end if;
  insert into public.service_requests (ref, service, full_name, phone, details)
  values ('RDS-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMM') || '-' || lpad(nextval('public.service_request_seq')::text, 4, '0'),
          p_service, trim(p_name), p_phone, p_details)
  returning * into v;
  return jsonb_build_object('id', v.id, 'ref', v.ref);
end $$;

-- 2. may this file be added? (a new request, at most 2 hours old, at most 12 files, plain names)
create or replace function public.service_upload_ok(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[a-z0-9-]{1,40}\.(jpg|pdf)$' then return false; end if;
  return exists (select 1 from public.service_requests where id = split_part(p_name, '/', 1)::uuid and status = 'uploading' and created_at > now() - interval '2 hours')
     and (select count(*) from storage.objects where bucket_id = 'service-docs' and name like split_part(p_name, '/', 1) || '/%') < 12;
end $$;

-- 3. finish
create or replace function public.service_request_finish(p_id uuid, p_files jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) > 12 or pg_column_size(p_files) > 4000 then raise exception 'Too many documents.'; end if;
  update public.service_requests set status = 'new', submitted_at = now(), updated_at = now(),
    files = coalesce((select jsonb_agg(jsonb_build_object('label', left(f->>'label', 60), 'path', f->>'path'))
                      from jsonb_array_elements(p_files) f
                      join storage.objects o on o.bucket_id = 'service-docs' and o.name = f->>'path'
                      where f->>'path' like p_id::text || '/%'), '[]'::jsonb)
  where id = p_id and status = 'uploading';
  if not found and not exists (select 1 from public.service_requests where id = p_id and submitted_at is not null) then
    raise exception 'This request could not be found.'; end if;
  return true;
end $$;

-- 4. status, with the reference AND the phone number
create or replace function public.service_request_track(p_ref text, p_phone text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('service', service, 'status', status, 'note', customer_note, 'submitted_at', submitted_at)
  from public.service_requests where ref = upper(trim(p_ref)) and right(phone, 10) = right(p_phone, 10) and length(p_phone) >= 10
$$;

revoke all on function public.service_request_start(text,text,text,jsonb,boolean), public.service_upload_ok(text), public.service_request_finish(uuid,jsonb), public.service_request_track(text,text) from public;
grant execute on function public.service_request_start(text,text,text,jsonb,boolean), public.service_upload_ok(text), public.service_request_finish(uuid,jsonb), public.service_request_track(text,text) to anon, authenticated;

-- private file store: JPG and PDF only, 5 MB each
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('service-docs', 'service-docs', false, 5242880, array['image/jpeg','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Service docs: customers add" on storage.objects;
create policy "Service docs: customers add" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'service-docs' and public.service_upload_ok(name));
drop policy if exists "Service docs: admins read" on storage.objects;
create policy "Service docs: admins read" on storage.objects for select to authenticated
  using (bucket_id = 'service-docs' and public.is_admin());
drop policy if exists "Service docs: admins delete" on storage.objects;
create policy "Service docs: admins delete" on storage.objects for delete to authenticated
  using (bucket_id = 'service-docs' and public.is_admin());

notify pgrst, 'reload schema';
commit;
