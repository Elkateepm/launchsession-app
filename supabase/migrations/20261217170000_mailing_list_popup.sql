-- A mailing-list pop-up an organisation can put on its own website.
--
-- The sign-up page (20261217120000) only helps people who follow the link.
-- An organisation can now paste one script tag into its own website and
-- visitors get a small pop-up: email address and the same unticked consent
-- tick as the sign-up page, then the same confirmation email. Nobody is on
-- the list until they click that link, exactly as before.
--
--   mailing_list_popup_settings   one row per organisation: on/off, when it
--                                 appears, how long a dismissal quiets it,
--                                 and optionally the one website origin it
--                                 may appear on. No row means off, so
--                                 pasting the snippet alone shows nothing
--                                 until the organisation turns it on in
--                                 "Your mailing list".
--   join_mailing_list()           gains p_source ('sign_up_page' or
--                                 'website_popup') so the team can tell
--                                 where a sign-up came from. The old
--                                 three-argument call still resolves, with
--                                 the old behaviour, so the live sign-up
--                                 page keeps working before the matching
--                                 frontend lands.
--
-- The pop-up itself is public/embed/mailing-list.js; it talks to
-- api/send-form-email (types mailing_list_popup_config and
-- mailing_list_popup_join), which reads these settings with the service
-- role. Anon and authenticated visitors never read this table directly.

create table if not exists public.mailing_list_popup_settings (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  enabled boolean not null default false,
  delay_seconds integer not null default 12
    check (delay_seconds between 0 and 120),
  scroll_percent integer not null default 50
    check (scroll_percent between 0 and 100),
  quiet_days integer not null default 30
    check (quiet_days between 1 and 365),
  -- The organisation's own website, as an origin only
  -- (https://www.example.org). When set, the pop-up config and join
  -- endpoints answer that origin (and its www/non-www twin) and refuse
  -- every other site. Null means any https site may embed it.
  website_origin text
    check (website_origin is null or website_origin ~ '^https://[a-z0-9.-]+(:[0-9]{1,5})?$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.mailing_list_popup_settings enable row level security;
revoke all on public.mailing_list_popup_settings from anon, authenticated;
grant select, insert, update, delete on public.mailing_list_popup_settings to authenticated;

-- The team can see their own pop-up settings, behind the same gates as the
-- mailing list itself.
drop policy if exists "org members read own org mailing list pop-up" on public.mailing_list_popup_settings;
create policy "org members read own org mailing list pop-up" on public.mailing_list_popup_settings
  for select to authenticated
  using (org_id in (select up.org_id from public.user_profiles up where up.id = (select auth.uid())));

-- Only owners, admins and managers change what appears on the public
-- website. An org-scoped policy alone would let every volunteer rewrite it.
drop policy if exists "org managers write own org mailing list pop-up" on public.mailing_list_popup_settings;
create policy "org managers write own org mailing list pop-up" on public.mailing_list_popup_settings
  for all to authenticated
  using (exists (
    select 1 from public.user_profiles up
     where up.id = (select auth.uid())
       and up.org_id = mailing_list_popup_settings.org_id
       and up.role in ('owner', 'admin', 'manager')
  ))
  with check (exists (
    select 1 from public.user_profiles up
     where up.id = (select auth.uid())
       and up.org_id = mailing_list_popup_settings.org_id
       and up.role in ('owner', 'admin', 'manager')
  ));

drop policy if exists "member_access" on public.mailing_list_popup_settings;
create policy "member_access" on public.mailing_list_popup_settings
  as restrictive for all to authenticated
  using ((select public.member_access_ok())) with check ((select public.member_access_ok()));

drop policy if exists "module gate: messaging (all)" on public.mailing_list_popup_settings;
create policy "module gate: messaging (all)" on public.mailing_list_popup_settings
  as restrictive for all to authenticated
  using ((select public.module_can_view('messaging'))) with check ((select public.module_can_edit('messaging')));

drop policy if exists "portal accounts: none" on public.mailing_list_popup_settings;
create policy "portal accounts: none" on public.mailing_list_popup_settings
  as restrictive for all to authenticated
  using (not (select public.is_portal_user())) with check (not (select public.is_portal_user()));

-- Read-only organisations: no new or changed settings, but a member can
-- still delete the row, which turns the pop-up off (no row means off) --
-- an organisation that has stopped paying must not be stuck with a pop-up
-- it cannot take down. Same reasoning as website_notices.
drop trigger if exists trg_org_write_lock on public.mailing_list_popup_settings;
create trigger trg_org_write_lock
  before insert or update or delete on public.mailing_list_popup_settings
  for each row execute function public.enforce_org_write_lock('allow_delete');

create or replace function public.touch_mailing_list_popup_settings()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists trg_mailing_list_popup_touch on public.mailing_list_popup_settings;
create trigger trg_mailing_list_popup_touch
  before update on public.mailing_list_popup_settings
  for each row execute function public.touch_mailing_list_popup_settings();

-- Where a sign-up came from is one of two known doors.
alter table public.newsletter_subscribers
  drop constraint if exists newsletter_subscribers_source_check;
alter table public.newsletter_subscribers
  add constraint newsletter_subscribers_source_check
  check (source in ('sign_up_page', 'website_popup'));

-- Joining, now told which door the person came through. Grafted onto the
-- 20261217120000 definition branch by branch: validation, organisation
-- lookup, rate limits, the consent sentence, the already/confirmed split,
-- the five-minute resend guard and the token rules are unchanged. The only
-- new behaviour is recording p_source on the way to a confirmation; a
-- confirmed row keeps the source it originally joined through.
drop function if exists public.join_mailing_list(text, text, text);

create or replace function public.join_mailing_list(
  p_org_slug text,
  p_email text,
  p_first_name text default null,
  p_source text default 'sign_up_page'
)
returns table (
  kind text, subscriber_id uuid, email text, first_name text, confirm_token uuid,
  org_id uuid, org_name text, org_slug text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_org record;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_first_name, '')), '');
  v_source text := case when p_source = 'website_popup' then 'website_popup' else 'sign_up_page' end;
  v_consent text;
  v_row public.newsletter_subscribers%rowtype;
  v_unsubscribed boolean;
  v_kind text;
  v_send boolean;
begin
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'That email address does not look valid.';
  end if;
  if length(coalesce(v_name, '')) > 80 then
    raise exception 'That name is longer than we can accept.';
  end if;

  select o.id, o.name, o.slug into v_org
    from public.organisations o
   where o.slug = p_org_slug and o.status in ('active', 'trial');
  if v_org.id is null then
    raise exception 'This mailing list is not available.';
  end if;

  if not public.check_rate_limit('mailing-list:org:' || v_org.id::text, 60, 3600)
     or not public.check_rate_limit('mailing-list:global', 500, 3600) then
    raise exception 'A lot of people have signed up just now. Please try again in a little while.';
  end if;

  v_consent := format('Yes, I would like news and updates from %s by email. I can unsubscribe at any time.', v_org.name);

  -- Two sign-ups for one address at the same moment meet here rather than
  -- failing on the unique key.
  insert into public.newsletter_subscribers (org_id, email, first_name, source, consent_text)
  values (v_org.id, v_email, v_name, v_source, v_consent)
  on conflict on constraint newsletter_subscribers_org_email_key do nothing;

  select * into v_row from public.newsletter_subscribers s
   where s.org_id = v_org.id and s.email = v_email
   for update;

  select exists (
    select 1 from public.newsletter_unsubscribes u
     where u.org_id = v_org.id and lower(u.email) = v_email
  ) into v_unsubscribed;

  -- Already confirmed and still receiving: nothing to agree to again.
  if v_row.confirmed_at is not null and not v_unsubscribed then
    v_kind := 'already';
  else
    v_kind := 'confirm';
  end if;

  v_send := v_row.confirmation_sent_at is null
            or v_row.confirmation_sent_at <= now() - interval '5 minutes';

  -- The name only changes on the way to a confirmation, never on a confirmed
  -- row: anyone can type someone's address, and newsletters greet people by
  -- this name. The source follows the same rule.
  update public.newsletter_subscribers s set
    first_name = case when v_kind = 'confirm' then coalesce(v_name, s.first_name) else s.first_name end,
    source = case when v_kind = 'confirm' then v_source else s.source end,
    consent_text = case when v_kind = 'confirm' then v_consent else s.consent_text end,
    consented_at = case when v_kind = 'confirm' then now() else s.consented_at end,
    -- A link already sent stays good, so an earlier email still works.
    confirm_token = case
      when v_kind <> 'confirm' then s.confirm_token
      when s.confirm_token is not null and s.token_expires_at > now() then s.confirm_token
      else gen_random_uuid() end,
    token_expires_at = case when v_kind = 'confirm' then now() + interval '7 days' else s.token_expires_at end,
    confirmation_sent_at = case when v_send then now() else s.confirmation_sent_at end
  where s.id = v_row.id
  returning * into v_row;

  return query select
    case when v_send then v_kind else 'none' end,
    v_row.id, v_row.email, v_row.first_name,
    case when v_send and v_kind = 'confirm' then v_row.confirm_token else null end,
    v_org.id, v_org.name, v_org.slug;
end;
$function$;

revoke execute on function public.join_mailing_list(text, text, text, text) from public, anon, authenticated;
grant  execute on function public.join_mailing_list(text, text, text, text) to service_role;
