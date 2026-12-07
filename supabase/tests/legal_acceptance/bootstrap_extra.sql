-- What 20261207150000_org_legal_acceptance.sql needs on top of the
-- profile_updates + policies_library slices. trial_requests and the signup
-- helpers copy the live shape (7 Dec 2026); approve_trial_request is cut down
-- to the part that matters here (an organisation row with the slug), and
-- vault / net are stubs that record what would have been sent.
create table public.trial_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_name text, full_name text, email text, status text default 'new',
  created_at timestamptz default now(), activated_at timestamptz,
  generated_slug text, admin_invite_token uuid, org_type text,
  terms_agreed boolean default false, terms_agreed_at timestamptz);
create table public.rate_hits (k text, at timestamptz default now());
create function public.check_rate_limit(p_key text, p_max int, p_secs int) returns boolean
language plpgsql security definer as $$
begin
  insert into public.rate_hits (k) values (p_key);
  return (select count(*) from public.rate_hits where k = p_key and at > now() - make_interval(secs => p_secs)) <= p_max;
end $$;
create function public.approve_trial_request(trial_id uuid)
returns table(generated_slug text, admin_invite_token uuid, email text, full_name text, organisation_name text)
language plpgsql security definer set search_path to 'public' as $$
declare v trial_requests%rowtype; v_slug text;
begin
  select * into v from trial_requests t where t.id = trial_id;
  v_slug := lower(regexp_replace(v.organisation_name, '[^a-zA-Z0-9]', '-', 'g'));
  insert into organisations (id, slug, name, plan) values (gen_random_uuid(), v_slug, v.organisation_name, 'trial');
  update trial_requests t set status = 'approved', generated_slug = v_slug where t.id = trial_id;
  return query select v_slug, gen_random_uuid(), v.email, v.full_name, v.organisation_name;
end $$;
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create schema net;
create table net.sent (url text, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb) returns bigint
language sql as $$ insert into net.sent values (url, body); select 1::bigint $$;
grant usage on schema net, vault to anon, authenticated;

-- Live support_access_grants columns the new helper reads.
create table public.support_access_grants (
  id uuid primary key default gen_random_uuid(), org_id uuid, requested_by uuid,
  status text default 'approved', inside_since timestamptz, expires_at timestamptz);
