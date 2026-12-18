-- Volunteer sign-up (/register-volunteer/<slug>), step 4: the applicant can add
-- a photo of their DBS (or PVG) certificate, or say they don't have one. "No"
-- already had a home (volunteer_applications.dbs_status, which the form never
-- sent); the photo needs a column and a private bucket.
--
-- Who can do what with the photo:
--   - The applicant has no account. submit_volunteer_application() returns the
--     new application's id, a random uuid only they know, and the photo goes
--     under that id: volunteer-dbs/<application id>/dbs-<random>.<ext>. A
--     visitor may upload there only while the application is under 30 minutes
--     old and has no photo yet, at most 3 files, and can never read, replace or
--     delete one. attach_volunteer_dbs_certificate() then records the path.
--   - Reading is for the organisation's own team, under the same two gates as
--     the application's DBS number: the Volunteers module and personal details.
--     Nobody else, portal accounts included, can open it.
-- Idempotent: safe to run twice.

alter table public.volunteer_applications add column if not exists dbs_certificate_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('volunteer-dbs', 'volunteer-dbs', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The application a file name belongs to, or null if the name is not ours.
create or replace function public.volunteer_dbs_application(p_name text)
returns uuid
language sql
immutable
set search_path to 'pg_catalog', 'public'
as $function$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/dbs-[A-Za-z0-9_-]{6,64}\.(jpe?g|png|webp|heic|heif|pdf)$'
    then split_part(p_name, '/', 1)::uuid
  end
$function$;

-- May a visitor upload this file? Only to a fresh application with no photo.
create or replace function public.volunteer_dbs_upload_ok(p_name text)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select coalesce((
    select a.dbs_certificate_path is null
       and a.submitted_at > now() - interval '30 minutes'
       and a.status in ('unverified', 'pending')
       and (select count(*) from storage.objects o
             where o.bucket_id = 'volunteer-dbs'
               and public.volunteer_dbs_application(o.name) = a.id) < 3
      from public.volunteer_applications a
     where a.id = public.volunteer_dbs_application(p_name)
  ), false)
$function$;

-- May the signed-in person open this file? Their own organisation's
-- application, with the Volunteers module and personal details.
create or replace function public.volunteer_dbs_readable(p_name text)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select coalesce((
    select a.org_id = public.get_my_org_id()
       and not public.is_portal_user()
       and public.member_access_ok()
       and public.module_can_view('volunteers')
       and public.module_can_view('personal_details')
      from public.volunteer_applications a
     where a.id = public.volunteer_dbs_application(p_name)
  ), false)
$function$;

revoke all on function public.volunteer_dbs_application(text) from public;
revoke all on function public.volunteer_dbs_upload_ok(text) from public;
revoke all on function public.volunteer_dbs_readable(text) from public;
grant execute on function public.volunteer_dbs_application(text) to anon, authenticated, service_role;
grant execute on function public.volunteer_dbs_upload_ok(text) to anon, authenticated, service_role;
grant execute on function public.volunteer_dbs_readable(text) to authenticated, service_role;

drop policy if exists "volunteer dbs: applicant uploads" on storage.objects;
create policy "volunteer dbs: applicant uploads" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'volunteer-dbs' and public.volunteer_dbs_upload_ok(name));

drop policy if exists "volunteer dbs: team reads" on storage.objects;
create policy "volunteer dbs: team reads" on storage.objects
  for select to authenticated
  using (bucket_id = 'volunteer-dbs' and public.volunteer_dbs_readable(name));

-- Records the uploaded photo on the application. The id is the applicant's
-- proof: only they were given it.
create or replace function public.attach_volunteer_dbs_certificate(p_application_id uuid, p_path text)
returns boolean
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
begin
  if p_application_id is null or public.volunteer_dbs_application(p_path) is distinct from p_application_id then
    raise exception 'That file does not belong to this application.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'volunteer-dbs' and name = p_path) then
    raise exception 'That file was not found. Please try uploading it again.';
  end if;
  update public.volunteer_applications
     set dbs_certificate_path = p_path
   where id = p_application_id
     and dbs_certificate_path is null
     and submitted_at > now() - interval '30 minutes';
  return found;
end;
$function$;

revoke all on function public.attach_volunteer_dbs_certificate(uuid, text) from public;
grant execute on function public.attach_volunteer_dbs_certificate(uuid, text) to anon, authenticated, service_role;
