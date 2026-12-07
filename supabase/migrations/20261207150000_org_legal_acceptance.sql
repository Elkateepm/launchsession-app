-- Organisations accept the Terms of Service and the Data Processing Agreement,
-- and we keep the evidence: which version, when, and who.
--
-- Before this, create_trial_signup refused a signup without the box ticked and
-- stored terms_agreed / terms_agreed_at on trial_requests, but not which
-- version was agreed, not the DPA (Art. 28 UK GDPR needs a binding contract
-- with the controller, not a link in a footer), and nothing at all for the
-- organisations created before the box existed.
--
-- What this adds (additive only: no live column is dropped or retyped):
--   * legal_document_versions: every published version of each document, with
--     exactly one current version per document. It is the source of truth the
--     client mirrors in src/lib/legalVersions.js. If you change one, change both.
--   * org_legal_acceptances: one row per organisation, document and version.
--     Written only by create_trial_signup (signup) and accept_org_legal (in-app).
--     Kept if the organisation is deleted (org_id set null, name kept) because
--     it is evidence of a contract.
--   * trial_requests.terms_version / dpa_version.
--   * create_trial_signup(…, p_terms_version, p_dpa_version): the two new
--     parameters default to null so the old client keeps working during the
--     deploy. A signup without versions still succeeds but records no
--     acceptance, so its admin is asked on first sign-in.
--   * org_legal_status(): what the signed-in member's organisation has
--     accepted, whether it is behind, and whether this caller may accept.
--   * accept_org_legal(terms, dpa): an owner or admin accepts the current
--     versions for their organisation. LaunchSession staff, including a
--     support session switched into the organisation, cannot accept on an
--     organisation's behalf.
--
-- Not under the trial read-only lock on purpose (see TRIAL_FLOW_LOCK.md):
-- accepting a contract is not editing the organisation's records, and an
-- organisation whose trial has ended must still be able to accept before it
-- pays. It is written only by the two functions above.

-- ── Versions ─────────────────────────────────────────────────────────────
create table if not exists public.legal_document_versions (
  document     text not null check (document in ('terms', 'dpa', 'privacy', 'aup', 'cookies', 'subprocessors', 'safeguarding')),
  version      text not null,
  published_on date not null,
  url          text not null,
  requires_org_acceptance boolean not null default false,
  is_current   boolean not null default false,
  summary      text,
  primary key (document, version)
);
create unique index if not exists legal_document_versions_one_current
  on public.legal_document_versions (document) where is_current;

alter table public.legal_document_versions enable row level security;
drop policy if exists "anyone can read published versions" on public.legal_document_versions;
create policy "anyone can read published versions" on public.legal_document_versions
  for select to anon, authenticated using (true);
grant select on public.legal_document_versions to anon, authenticated;

-- The 27 Nov 2026 texts stay readable at their archived address.
insert into public.legal_document_versions (document, version, published_on, url, requires_org_acceptance, is_current, summary) values
  ('terms',   '2026-11-27', '2026-11-27', '/legal/archive/terms-2026-11-27.html', true,  false, 'First published Terms of Service.'),
  ('dpa',     '2026-11-27', '2026-11-27', '/legal/archive/data-processing-agreement-2026-11-27.html', true, false, 'First published Data Processing Agreement.'),
  ('privacy', '2026-11-27', '2026-11-27', '/legal/archive/privacy-2026-11-27.html', false, false, 'First published Privacy Policy.'),
  ('cookies', '2026-11-27', '2026-11-27', '/legal/archive/cookies-2026-11-27.html', false, false, 'First published Cookie Policy.'),
  ('aup',     '2026-11-27', '2026-11-27', '/acceptable-use.html', false, true, 'Acceptable Use Policy.'),
  ('terms',   '2026-12-07', '2026-12-07', '/terms.html', true, true,
     'Adds the subscription, trial and read-only rules, Stripe billing, Scotland, suspension for safeguarding, and the acceptance record.'),
  ('dpa',     '2026-12-07', '2026-12-07', '/data-processing-agreement.html', true, true,
     'Full Article 28 terms: instructions, assistance, audit, deletion, sub-processor list, support access, children''s data.'),
  ('privacy', '2026-12-07', '2026-12-07', '/privacy.html', false, true, 'Adds every recipient, retention periods, your rights and a young people''s summary.'),
  ('cookies', '2026-12-07', '2026-12-07', '/cookies.html', false, true, 'Lists every item stored on your device and third-party requests.'),
  ('subprocessors', '2026-12-07', '2026-12-07', '/subprocessors.html', false, true, 'Current sub-processors and where they process data.'),
  ('safeguarding',  '2026-12-07', '2026-12-07', '/safeguarding.html', false, true, 'How LaunchSession staff handle children''s data and concerns.')
on conflict (document, version) do nothing;

-- ── Acceptances ──────────────────────────────────────────────────────────
create table if not exists public.org_legal_acceptances (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid references public.organisations(id) on delete set null,
  org_name         text,
  document         text not null,
  version          text not null,
  accepted_at      timestamptz not null default now(),
  accepted_by      uuid references auth.users(id) on delete set null,
  accepted_by_email text not null,
  accepted_by_name text,
  accepted_by_role text,
  source           text not null check (source in ('signup', 'in_app')),
  trial_request_id uuid,
  foreign key (document, version) references public.legal_document_versions (document, version)
);
create unique index if not exists org_legal_acceptances_once
  on public.org_legal_acceptances (org_id, document, version);
create index if not exists org_legal_acceptances_org on public.org_legal_acceptances (org_id);

alter table public.org_legal_acceptances enable row level security;
-- Owners and admins see their own organisation's record. No write policies:
-- every row comes from the functions below.
drop policy if exists "org admins read their acceptances" on public.org_legal_acceptances;
create policy "org admins read their acceptances" on public.org_legal_acceptances
  for select to authenticated
  using (org_id = (select public.get_my_org_id()) and (select public.is_org_admin()));
revoke insert, update, delete on public.org_legal_acceptances from anon, authenticated;
grant select on public.org_legal_acceptances to authenticated;

alter table public.trial_requests add column if not exists terms_version text;
alter table public.trial_requests add column if not exists dpa_version   text;

create or replace function public.legal_current_version(p_document text)
returns text language sql stable security definer set search_path = pg_catalog, public as $$
  select version from public.legal_document_versions where document = p_document and is_current
$$;
grant execute on function public.legal_current_version(text) to anon, authenticated, service_role;

-- ── Signup ───────────────────────────────────────────────────────────────
-- Same body as live (7 Dec 2026) except the versions check and the two
-- acceptance rows. The old 5-argument version is dropped so PostgREST never
-- sees two candidates for a call that names only the old arguments.
drop function if exists public.create_trial_signup(text, text, text, text, boolean);
create or replace function public.create_trial_signup(
  p_organisation_name text, p_full_name text, p_email text,
  p_org_type text default null, p_terms_agreed boolean default false,
  p_terms_version text default null, p_dpa_version text default null)
returns table(generated_slug text, email text, organisation_name text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_id     uuid;
  v_name   text := btrim(coalesce(p_organisation_name, ''));
  v_full   text := btrim(coalesce(p_full_name, ''));
  v_email  text := lower(btrim(coalesce(p_email, '')));
  v_slug   text;
  v_secret text;
  v_org    uuid;
  v_terms  text := public.legal_current_version('terms');
  v_dpa    text := public.legal_current_version('dpa');
  v_record boolean := p_terms_version is not null or p_dpa_version is not null;
begin
  if v_name = '' or v_full = '' or v_email = '' then
    raise exception 'Organisation name, your name and email are all required.';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email address does not look right.';
  end if;
  if not p_terms_agreed then
    raise exception 'The terms must be agreed to before a workspace can be created.';
  end if;
  -- A page open since before a new version was published shows old text.
  -- Agreeing to that is not agreeing to what is current, so ask for a reload.
  if v_record and (p_terms_version is distinct from v_terms or p_dpa_version is distinct from v_dpa) then
    raise exception 'LEGAL_VERSION_STALE: Our terms have been updated since this page was opened. Please reload the page and agree to the current version.';
  end if;
  if length(v_name) > 120 or length(v_full) > 120 or length(v_email) > 254 then
    raise exception 'One of those values is too long.';
  end if;

  if not check_rate_limit('signup:email:' || v_email, 3, 3600) then
    raise exception 'SIGNUP_RATE_LIMIT: Too many workspaces have been created with this email address. Please wait a little while, or contact support@launchsession.co.uk.';
  end if;
  if not check_rate_limit('signup:global', 30, 600) then
    raise exception 'SIGNUP_RATE_LIMIT: We are seeing an unusual number of signups right now. Please try again in a few minutes.';
  end if;

  insert into trial_requests (
    organisation_name, full_name, email, org_type,
    status, terms_agreed, terms_agreed_at, terms_version, dpa_version
  )
  values (
    v_name, v_full, v_email, nullif(btrim(coalesce(p_org_type, '')), ''),
    'new', true, now(),
    case when v_record then v_terms end, case when v_record then v_dpa end
  )
  returning id into v_id;

  -- The token approve_trial_request returns is deliberately discarded here.
  -- It is written to the row, read back server-side by the mailer, and never
  -- surfaced to the caller.
  select a.generated_slug into v_slug from approve_trial_request(v_id) a;

  if v_record then
    select o.id into v_org from organisations o where o.slug = v_slug;
    -- No account exists yet: the person is identified by the name and email
    -- they typed, and the trial request that carried the ticked box.
    insert into org_legal_acceptances
      (org_id, org_name, document, version, accepted_by_email, accepted_by_name, accepted_by_role, source, trial_request_id)
    values
      (v_org, v_name, 'terms', v_terms, v_email, v_full, 'owner', 'signup', v_id),
      (v_org, v_name, 'dpa',   v_dpa,   v_email, v_full, 'owner', 'signup', v_id)
    on conflict (org_id, document, version) do nothing;
  end if;

  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'db_event_secret' limit 1;

  if v_secret is not null then
    perform net.http_post(
      url := 'https://app.launchsession.co.uk/api/send-form-email',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-db-event-secret', v_secret),
      body := jsonb_build_object('type', 'signup_invite_email', 'trial_id', v_id)
    );
  else
    raise warning 'create_trial_signup: db_event_secret missing, invite email not sent for %', v_id;
  end if;

  return query select v_slug, v_email, v_name;
end;
$function$;
revoke all on function public.create_trial_signup(text, text, text, text, boolean, text, text) from public;
grant execute on function public.create_trial_signup(text, text, text, text, boolean, text, text) to anon, authenticated, service_role;

-- ── In the app ───────────────────────────────────────────────────────────
-- LaunchSession staff never accept on an organisation's behalf: a super
-- admin, or anyone switched in through support access.
create or replace function public.legal_caller_is_launchsession_staff()
returns boolean language sql stable security definer set search_path = pg_catalog, public as $$
  select exists (select 1 from public.super_admins s where s.id = auth.uid())
      or exists (select 1 from public.support_access_grants g
                  where g.requested_by = auth.uid() and g.inside_since is not null)
$$;
revoke all on function public.legal_caller_is_launchsession_staff() from public, anon;
grant execute on function public.legal_caller_is_launchsession_staff() to authenticated, service_role;

create or replace function public.org_legal_status()
returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare
  v_org  uuid := public.get_my_org_id();
  v_docs jsonb;
begin
  if v_org is null then
    return jsonb_build_object('needs_acceptance', false, 'can_accept', false, 'documents', '[]'::jsonb);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'document', d.document, 'version', d.version, 'url', d.url, 'summary', d.summary,
           'accepted', a.id is not null, 'accepted_at', a.accepted_at,
           -- Who accepted is for the people who can accept, not every member.
           'accepted_by_name', case when public.is_org_admin() then a.accepted_by_name end
         ) order by d.document desc), '[]'::jsonb)
    into v_docs
    from public.legal_document_versions d
    left join public.org_legal_acceptances a
      on a.org_id = v_org and a.document = d.document and a.version = d.version
   where d.is_current and d.requires_org_acceptance;

  return jsonb_build_object(
    'needs_acceptance', exists (select 1 from jsonb_array_elements(v_docs) e where not (e->>'accepted')::boolean),
    'can_accept', coalesce(public.is_org_admin(), false) and not public.legal_caller_is_launchsession_staff(),
    'documents', v_docs);
end $$;
revoke all on function public.org_legal_status() from public, anon;
grant execute on function public.org_legal_status() to authenticated;

create or replace function public.accept_org_legal(p_terms_version text, p_dpa_version text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog, public as $$
declare
  v_org  uuid := public.get_my_org_id();
  v_me   public.user_profiles%rowtype;
  v_name text;
begin
  if v_org is null or not coalesce(public.is_org_admin(), false) then
    raise exception 'Only an owner or admin of the organisation can accept the terms on its behalf.' using errcode = '42501';
  end if;
  if public.legal_caller_is_launchsession_staff() then
    raise exception 'LaunchSession staff cannot accept terms on an organisation''s behalf.' using errcode = '42501';
  end if;
  if p_terms_version is distinct from public.legal_current_version('terms')
     or p_dpa_version is distinct from public.legal_current_version('dpa') then
    raise exception 'LEGAL_VERSION_STALE: Our terms have been updated since this page was opened. Please reload and read the current version.';
  end if;

  select * into v_me from public.user_profiles where id = auth.uid();
  select o.name into v_name from public.organisations o where o.id = v_org;

  insert into public.org_legal_acceptances
    (org_id, org_name, document, version, accepted_by, accepted_by_email, accepted_by_name, accepted_by_role, source)
  select v_org, v_name, d.document, d.version, auth.uid(),
         coalesce(v_me.email, (select u.email from auth.users u where u.id = auth.uid()), ''),
         v_me.full_name, v_me.role, 'in_app'
    from public.legal_document_versions d
   where d.is_current and d.document in ('terms', 'dpa')
  on conflict (org_id, document, version) do nothing;

  return public.org_legal_status();
end $$;
revoke all on function public.accept_org_legal(text, text) from public, anon;
grant execute on function public.accept_org_legal(text, text) to authenticated;
