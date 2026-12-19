-- A third door onto the mailing list: the organisation's own website form.
--
-- An organisation whose website runs from the Website tab (the add-on) can
-- now put its own sign-up form on that website. The website's server sends
-- each sign-up to api/send-form-email (type website_mailing_list_join) with
-- the key the Website tab issued, exactly as its contact form already sends
-- enquiries. The person still has to click the emailed link before they are
-- on the list, and the consent sentence recorded is the same one, naming the
-- organisation.
--
--   newsletter_subscribers.source   gains 'website_form', so the Website tab
--                                   and "Your mailing list" can say who
--                                   joined on the website.
--   join_mailing_list()             records 'website_form' when told to.
--                                   Everything else in it is unchanged: the
--                                   body below is 20261217170000's, byte for
--                                   byte, apart from the v_source line.
--
-- Release order is safe either way round. Before this runs, a website sign-up
-- still joins, recorded as 'sign_up_page' (the old function's fallback for a
-- source it doesn't know).

alter table public.newsletter_subscribers
  drop constraint if exists newsletter_subscribers_source_check;
alter table public.newsletter_subscribers
  add constraint newsletter_subscribers_source_check
  check (source in ('sign_up_page', 'website_popup', 'website_form'));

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
  v_source text := case when p_source in ('website_popup', 'website_form') then p_source else 'sign_up_page' end;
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
