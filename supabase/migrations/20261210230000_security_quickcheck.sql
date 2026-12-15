-- Security quick-check fixes (10 Dec 2026 night). Report:
-- launchsession-security-quickcheck-2026-12-10.md (findings M2, L4, L5).
--
-- 1. ai_insights_names: the placeholder->first-name mapping for impact
--    insights, kept out of ai_insights_cache (which org members with the
--    reports module can read directly). Service-role only: RLS on, no
--    policies for anon/authenticated, grants revoked.
-- 2. Unsubscribe tokens: store only a SHA-256 hash of an opaque token
--    instead of using the recipient row id as the link token. The row id
--    is readable by org members with messaging access, who could
--    unsubscribe other people; a hash of a random token is not usable
--    that way. unsubscribe_by_token() resolves new links; the legacy
--    unsubscribe_newsletter(uuid) stays for links already in inboxes.
-- 3. Anon grants: revoke direct table privileges from anon everywhere
--    except the surfaces that are public by design. RLS already returns
--    zero rows, but defence should not rest on a single layer: with no
--    grant, PostgREST answers 401 before RLS is even consulted.

create table if not exists public.ai_insights_names (
  org_id uuid not null references public.organisations(id) on delete cascade,
  module text not null,
  names jsonb not null default '[]'::jsonb,
  generated_at timestamptz not null default now(),
  primary key (org_id, module)
);

alter table public.ai_insights_names enable row level security;
revoke all on public.ai_insights_names from anon, authenticated;
-- No policies on purpose: only the service role (which bypasses RLS)
-- may read or write the name mapping.

alter table public.newsletter_recipients
  add column if not exists unsubscribe_token_hash text;
alter table public.session_broadcast_recipients
  add column if not exists unsubscribe_token_hash text;

create index if not exists newsletter_recipients_unsub_hash_idx
  on public.newsletter_recipients (unsubscribe_token_hash)
  where unsubscribe_token_hash is not null;
create index if not exists session_broadcast_recipients_unsub_hash_idx
  on public.session_broadcast_recipients (unsubscribe_token_hash)
  where unsubscribe_token_hash is not null;

create or replace function public.unsubscribe_by_token(p_token text)
returns table(org_name text, email text, already boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_email text;
  v_org_id uuid;
  v_newsletter_id uuid;
  v_org_name text;
  v_already boolean;
begin
  if p_token is null or length(p_token) < 16 or length(p_token) > 200 then
    raise exception 'That unsubscribe link is not valid.';
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');

  select r.email, r.org_id, r.newsletter_id into v_email, v_org_id, v_newsletter_id
    from newsletter_recipients r where r.unsubscribe_token_hash = v_hash;

  if v_email is null then
    select r.email, r.org_id, null::uuid into v_email, v_org_id, v_newsletter_id
      from session_broadcast_recipients r where r.unsubscribe_token_hash = v_hash;
  end if;

  if v_email is null then
    raise exception 'That unsubscribe link is not valid.';
  end if;

  select o.name into v_org_name from organisations o where o.id = v_org_id;

  select exists (
    select 1 from newsletter_unsubscribes u
     where u.org_id = v_org_id and lower(u.email) = lower(v_email)
  ) into v_already;

  if not v_already then
    insert into newsletter_unsubscribes (org_id, email, source, newsletter_id)
    values (v_org_id, lower(v_email), 'link', v_newsletter_id)
    on conflict do nothing;
  end if;

  return query select v_org_name, v_email, v_already;
end;
$$;

revoke all on function public.unsubscribe_by_token(text) from public;
grant execute on function public.unsubscribe_by_token(text) to anon, authenticated;

-- Anon table privileges: revoke broadly, then restore only the public
-- surfaces. Everything else the signed-out app does goes through
-- security-definer RPCs or these views:
--   plan_entitlements    -- public pricing catalogue
--   organisations_safe   -- org directory for sign-in (definer view)
--   organisations_public -- public registration branding (definer view)
--   waitlist_signups     -- INSERT only (landing-page waitlist)
revoke all privileges on all tables in schema public from anon;
revoke all privileges on all sequences in schema public from anon;
grant select on public.plan_entitlements to anon;
grant select on public.organisations_safe to anon;
grant select on public.organisations_public to anon;
grant insert on public.waitlist_signups to anon;
