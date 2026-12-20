-- Restore the sign-in directory for signed-out visitors without exposing
-- private organisation fields.
--
-- 20261219232532 made organisations_safe security_invoker and revoked anon.
-- That closed a real leak (every active org's contact, DSL, Stripe and
-- onboarding fields were readable by anyone), but the sign-in page's
-- "Find my workspace" step reads this view while signed out, so no one could
-- sign in from 23:25 on 19 Dec until this was applied (20 Dec, ~12:50 UTC).
--
-- Now the view runs as its owner again, masks private columns unless the
-- caller is entitled (their own organisation passing member_access_ok, or a
-- super admin), and anon may read it. Applied live as
-- organisations_safe_masked_directory.

create or replace function public.organisations_safe_entitled(target uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $fn$
  -- May the caller see this organisation's private columns in organisations_safe?
  -- Never when signed out; otherwise the same test as the organisations table's
  -- select policies: their own organisation, or a super admin, and passing
  -- member_access_ok (two-step, approval, support access).
  select case
    when auth.uid() is null then false
    else coalesce(public.member_access_ok(), false)
      and (target = public.get_my_org_id()
        or exists (select 1 from public.super_admins sa where sa.id = auth.uid()))
  end
$fn$;
revoke all on function public.organisations_safe_entitled(uuid) from public;
grant execute on function public.organisations_safe_entitled(uuid) to anon, authenticated, service_role;

create or replace view public.organisations_safe
  with (security_invoker = false, security_barrier = true) as
select
  o.id,
  o.name,
  o.slug,
  o.type,
  o.logo_url,
  o.city,
  o.country,
  o.plan,
  o.status,
  o.created_at,
  case when caller.entitled then o.contact_name end as contact_name,
  case when caller.entitled then o.contact_email end as contact_email,
  case when caller.entitled then o.contact_phone end as contact_phone,
  o.brand_color,
  case when caller.entitled then o.notes end as notes,
  o.primary_color,
  o.slogan,
  o.modules,
  o.subdomain,
  o.trial_started_at,
  o.trial_expires_at,
  case when caller.entitled then o.size end as size,
  case when caller.entitled then o.focus end as focus,
  case when caller.entitled then o.onboarding_data end as onboarding_data,
  o.branding_enabled,
  case when caller.entitled then o.custom_groups end as custom_groups,
  case when caller.entitled then o.custom_locations end as custom_locations,
  o.enabled_portals,
  o.onboarding_complete,
  o.secondary_color,
  case when caller.entitled then o.dsl_name end as dsl_name,
  case when caller.entitled then o.dsl_phone end as dsl_phone,
  case when caller.entitled then o.dsl_email end as dsl_email,
  case when caller.entitled then o.safeguarding_policy_url end as safeguarding_policy_url,
  case when caller.entitled then o.safeguarding_review_freq end as safeguarding_review_freq,
  case when caller.entitled then o.safeguarding_alert_prefs end as safeguarding_alert_prefs,
  case when caller.entitled then o.stripe_customer_id end as stripe_customer_id,
  case when caller.entitled then o.stripe_subscription_id end as stripe_subscription_id,
  case when caller.entitled then o.subscription_status end as subscription_status,
  case when caller.entitled then o.current_period_end end as current_period_end,
  case when caller.entitled then o.billing_cycle end as billing_cycle,
  case when caller.entitled then o.stripe_price_id end as stripe_price_id,
  o.icon_url,
  o.accent_color,
  o.background_color,
  o.appearance_mode,
  o.ui_density,
  o.login_background_url,
  o.welcome_message,
  o.email_logo_url,
  o.email_footer_text,
  o.hide_powered_by,
  o.custom_domain,
  o.email_sender_name,
  o.recent_colors,
  o.logo_transform,
  o.icon_transform,
  o.default_staff_ratio,
  o.collection_recording_required,
  o.identity_check_required,
  o.register_retention_months,
  o.register_deletion_grace_months,
  o.hidden_nav_items,
  o.brand_font,
  o.login_background_style,
  o.charity_number,
  o.charity_regulator,
  o.charity_status,
  case when caller.entitled then o.charity_claimed_at end as charity_claimed_at,
  case when caller.entitled then o.charity_reviewed_at end as charity_reviewed_at,
  o.website,
  o.description,
  case when caller.entitled or coalesce(o.show_sign_in_profile, false) then o.address end as address,
  o.show_sign_in_profile,
  o.show_orbit,
  o.nation,
  o.auto_close_registers,
  o.auto_close_registers_since,
  o.logo_padding
from public.organisations o
cross join lateral (select public.organisations_safe_entitled(o.id) as entitled) caller
where o.status = any (array['active'::text, 'trial'::text]);

grant select on public.organisations_safe to anon;
