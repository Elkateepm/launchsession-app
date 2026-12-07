-- Where an organisation works: England, Wales, Scotland or Northern Ireland.
--
-- The vetting scheme and the child protection guidance differ by nation
-- (DBS in England and Wales, PVG in Scotland, AccessNI in Northern Ireland;
-- Working Together, the Wales Safeguarding Procedures, the National Guidance
-- for Child Protection in Scotland, Co-operating to Safeguard Children in NI).
-- The app guessed from the charity regulator and the town, which cannot tell
-- Wales from England at all. Owners and admins now say, in Settings >
-- Organisation. Null means "not chosen": the app keeps inferring
-- (src/lib/jurisdiction.js countryFor).
--
-- Not an entitlement and not sensitive. The read-only lock after a trial
-- still applies to changing it, as to every other org setting. Both views the
-- app reads organisations through gain the column, appended last so
-- "create or replace view" stays legal and owners and grants are untouched.

alter table public.organisations
  add column if not exists nation text
  check (nation is null or nation in ('england', 'wales', 'scotland', 'northern-ireland'));

comment on column public.organisations.nation is
  'england | wales | scotland | northern-ireland, chosen by the organisation. Decides DBS/PVG/AccessNI wording and the safeguarding framework shown. Null = inferred.';

-- The live definition as of 7 Dec 2026 (pg_get_viewdef, after show_orbit),
-- unchanged except for org.nation appended as the last column.
create or replace view public.organisations_safe as
 SELECT directory.id,
    directory.name,
    directory.slug,
    directory.type,
    directory.logo_url,
    directory.city,
    directory.country,
    directory.plan,
    directory.status,
    directory.created_at,
    directory.contact_name,
    directory.contact_email,
    directory.contact_phone,
    directory.brand_color,
    directory.notes,
    directory.primary_color,
    directory.slogan,
    directory.modules,
    directory.subdomain,
    directory.trial_started_at,
    directory.trial_expires_at,
    directory.size,
    directory.focus,
    directory.onboarding_data,
    directory.branding_enabled,
    directory.custom_groups,
    directory.custom_locations,
    directory.enabled_portals,
    directory.onboarding_complete,
    directory.secondary_color,
    directory.dsl_name,
    directory.dsl_phone,
    directory.dsl_email,
    directory.safeguarding_policy_url,
    directory.safeguarding_review_freq,
    directory.safeguarding_alert_prefs,
    directory.stripe_customer_id,
    directory.stripe_subscription_id,
    directory.subscription_status,
    directory.current_period_end,
    directory.billing_cycle,
    directory.stripe_price_id,
    directory.icon_url,
    directory.accent_color,
    directory.background_color,
    directory.appearance_mode,
    directory.ui_density,
    directory.login_background_url,
    directory.welcome_message,
    directory.email_logo_url,
    directory.email_footer_text,
    directory.hide_powered_by,
    directory.custom_domain,
    directory.email_sender_name,
    directory.recent_colors,
    directory.logo_transform,
    directory.icon_transform,
    directory.default_staff_ratio,
    directory.collection_recording_required,
    directory.identity_check_required,
    directory.register_retention_months,
    directory.register_deletion_grace_months,
    directory.hidden_nav_items,
    directory.brand_font,
    directory.login_background_style,
    directory.charity_number,
    directory.charity_regulator,
    directory.charity_status,
    directory.charity_claimed_at,
    directory.charity_reviewed_at,
        CASE
            WHEN org.show_sign_in_profile OR org.id = (( SELECT get_my_org_id() AS get_my_org_id)) THEN org.website
            ELSE NULL::text
        END AS website,
        CASE
            WHEN org.show_sign_in_profile OR org.id = (( SELECT get_my_org_id() AS get_my_org_id)) THEN org.description
            ELSE NULL::text
        END AS description,
        CASE
            WHEN org.id = (( SELECT get_my_org_id() AS get_my_org_id)) THEN org.address
            ELSE NULL::text
        END AS address,
    org.show_sign_in_profile,
    org.show_orbit,
    org.nation
   FROM ( SELECT o.id,
            o.name,
            o.slug,
            o.type,
            o.logo_url,
            o.city,
            o.country,
            o.plan,
            o.status,
            o.created_at,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.contact_name
                    ELSE NULL::text
                END AS contact_name,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.contact_email
                    ELSE NULL::text
                END AS contact_email,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.contact_phone
                    ELSE NULL::text
                END AS contact_phone,
            o.brand_color,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.notes
                    ELSE NULL::text
                END AS notes,
            o.primary_color,
            o.slogan,
            o.modules,
            o.subdomain,
            o.trial_started_at,
            o.trial_expires_at,
            o.size,
            o.focus,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.onboarding_data
                    ELSE NULL::jsonb
                END AS onboarding_data,
            o.branding_enabled,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.custom_groups
                    ELSE NULL::jsonb
                END AS custom_groups,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.custom_locations
                    ELSE NULL::jsonb
                END AS custom_locations,
            o.enabled_portals,
            o.onboarding_complete,
            o.secondary_color,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.dsl_name
                    ELSE NULL::text
                END AS dsl_name,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.dsl_phone
                    ELSE NULL::text
                END AS dsl_phone,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.dsl_email
                    ELSE NULL::text
                END AS dsl_email,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.safeguarding_policy_url
                    ELSE NULL::text
                END AS safeguarding_policy_url,
            o.safeguarding_review_freq,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.safeguarding_alert_prefs
                    ELSE NULL::jsonb
                END AS safeguarding_alert_prefs,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.stripe_customer_id
                    ELSE NULL::text
                END AS stripe_customer_id,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.stripe_subscription_id
                    ELSE NULL::text
                END AS stripe_subscription_id,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.subscription_status
                    ELSE NULL::text
                END AS subscription_status,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.current_period_end
                    ELSE NULL::timestamp with time zone
                END AS current_period_end,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.billing_cycle
                    ELSE NULL::text
                END AS billing_cycle,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.stripe_price_id
                    ELSE NULL::text
                END AS stripe_price_id,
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
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.charity_number
                    ELSE NULL::text
                END AS charity_number,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.charity_regulator
                    ELSE NULL::text
                END AS charity_regulator,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.charity_status
                    ELSE NULL::text
                END AS charity_status,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.charity_claimed_at
                    ELSE NULL::timestamp with time zone
                END AS charity_claimed_at,
                CASE
                    WHEN o.id = get_my_org_id() OR (EXISTS ( SELECT 1
                       FROM super_admins sa
                      WHERE sa.id = auth.uid())) THEN o.charity_reviewed_at
                    ELSE NULL::timestamp with time zone
                END AS charity_reviewed_at
           FROM organisations o
          WHERE o.status = ANY (ARRAY['active'::text, 'trial'::text])) directory
     JOIN organisations org ON org.id = directory.id;

-- The public directory used by signed-out pages (volunteer registration):
-- live definition plus nation and city, so a signed-out form can name the
-- right check. city is already shown to everyone through organisations_safe.
create or replace view public.organisations_public as
 SELECT id,
    name,
    slug,
    logo_url,
    primary_color,
    secondary_color,
    nation,
    city
   FROM organisations
  WHERE status = ANY (ARRAY['active'::text, 'trial'::text]);
