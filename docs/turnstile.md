# Sign-in protection

LaunchSession and the Command Centre share Supabase Auth. The widget loads on submission and supplies a new token for each password request. Existing sign-in behaviour continues until a public widget key is present. The server only enforces the check once CAPTCHA protection is enabled in Supabase Auth.

## Activation

1. Create a Managed Cloudflare Turnstile widget for the authorised production hosts, including `app.launchsession.co.uk` and `admin.launchsession.co.uk`. Check any additional sign-in domains and deployed native clients before enforcement. Use separate test credentials in isolated test environments.
2. Set the public `REACT_APP_TURNSTILE_SITE_KEY` in both production Vercel projects and rebuild both. Keep the secret out of the repository, app builds, logs and Vercel. Confirm that the live widget can issue a real token on both sites, including mobile browsers. Check any installed clients have compatible builds.
3. Keep a Supabase dashboard session available for rollback. In Auth, Attack Protection, choose Cloudflare Turnstile, enter the matching secret directly and enable CAPTCHA. Confirm that a request without a token is rejected. Use designated test accounts to check staff, volunteer and Command Centre sign-in, staff invite acceptance, password confirmation and account recovery. Confirm the correct organisation and permissions after sign-in.

## Rollback

If access is interrupted, disable CAPTCHA in Supabase Auth first. If the widget itself is unavailable, remove the public key from both deployments and rebuild both, or restore the previous working builds. Never log credentials or CAPTCHA tokens.
