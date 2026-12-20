-- Applied to the live database on 19 Dec 2026 at 23:25 UTC; recorded here on
-- 20 Dec so the repo matches. It closed a real exposure but also broke the
-- signed-out sign-in directory: superseded by 20261220123000.

-- Close anon exposure of org contact/DSL/Stripe/onboarding data via organisations_safe.
-- security_invoker makes the view honor the caller's RLS instead of the owner's,
-- so anon (no grant/policy on organisations) sees nothing and authenticated users
-- see only their own org per existing policy.
alter view public.organisations_safe set (security_invoker = on);
revoke select on public.organisations_safe from anon;
