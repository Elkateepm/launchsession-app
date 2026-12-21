---
title: Cookie Policy
slug: cookies
version: 2026-12-21
previous: 2026-12-07
status: final
description: What LaunchSession stores on your device, which outside services your browser contacts, how we count visits without cookies, and why no consent banner is needed.
---
This policy covers launchsession.co.uk and the LaunchSession app (app.launchsession.co.uk and the installed app). It is provided by LaunchNexus Ltd.

> **In short:** we only store what is needed to sign you in, keep you secure and remember choices you make. We count visits with Vercel Web Analytics, which sets no cookies and stores nothing on your device, and we use the same cookie-free analytics across the websites and services LaunchNexus runs. We use no advertising or cross-site tracking. Under the Privacy and Electronic Communications Regulations (PECR) storage that is strictly necessary for a service you asked for does not need consent, which is why we do not show a cookie banner. If that ever changes, we will ask first.

## What we store on your device

We do not set our own cookies. The app uses your browser's *local storage* and *session storage*, which PECR treats the same way as cookies.

| Name | Type | What it is for | How long |
|---|---|---|---|
| `sb-…-auth-token` | Local storage | Keeps you signed in (Supabase) | Until you sign out, or 30 days of inactivity on phones |
| `ls_remember_me`, `ls_last_activity` | Local storage | "Keep me signed in" choice and signing you out when idle | Until you sign out |
| `ls_biometric_*` | Local storage | Face ID / fingerprint unlock, if you turn it on (the key stays on your device) | Until you turn it off |
| `launchsession_org_slug`, `launchsession_remembered_org_slug` | Local storage | Which organisation you sign in to, if you ask to be remembered | Until you change it |
| `ls_cache:…` | Local storage | Today's registers and sessions, so a register can be read with no signal | Cleared when you sign out |
| `ls_signup_draft_v2` | Local storage | Saves the sign-up form if you leave part-way | Until sign-up completes |
| `ls_theme`, `launchsession_sidebar_collapsed`, `ls.insights.view`, `ls_hints_dismissed`, `ls_welcome_tour`, tip and prompt dismissals | Local storage | Remembering display choices and messages you have dismissed | Until you clear them |
| `ls_dashboard_tab`, `ls_sidebar_groups`, `ls_legal_prompt_snoozed`, other `ls_…` items | Session storage | Where you were in the app, and reminders you put off, for this visit | Until you close the tab or app |
| Service worker cache | Cache storage | Lets the installed app open quickly | Replaced on each update |

## Outside services your browser contacts

Some screens load content from other services. They receive your IP address and the request, but we do not let them set tracking cookies. The only one used for analytics is Vercel Web Analytics, in the first row.

| Service | When | What it receives |
|---|---|---|
| Vercel Web Analytics | Every page of our website and the app (not the installed app), loaded from our own address | The page address with personal codes, record IDs, search terms and #links removed; the site you came from; your browser, device type, operating system and country. Your IP address is used to tell visits apart for 24 hours and is not stored. Nothing is written to your device |
| Google Fonts | Our website, and the app when an organisation uses a custom brand font | Your IP address and browser details [we plan to host fonts ourselves] |
| Cloudflare (cdnjs) | Showing a QR code | Your IP address |
| OpenStreetMap | Viewing a map | Your IP address and the map area |
| postcodes.io | Placing postcodes on a map | The postcode only, never a name |
| Open-Meteo | The weather card on Home | The organisation's town or location |
| Stripe | Choosing or managing a plan | Stripe sets its own cookies on its own pages to prevent fraud; see Stripe's privacy policy |

## Managing storage

You can clear local storage in your browser's settings. Signing out removes the sign-in token and cached registers. Blocking storage entirely will stop sign-in from working.

## Contact

info@launchnexus.co.uk
