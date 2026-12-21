---
title: Sub-processors
slug: subprocessors
version: 2026-12-21
previous: 2026-12-07
status: final
description: The suppliers LaunchSession uses to process organisations' data, what each does and where.
---
These are the suppliers LaunchNexus Ltd uses to provide LaunchSession, under the [Data Processing Agreement](/data-processing-agreement.html). We give organisations at least 30 days' notice before adding or replacing one (DPA clause 6).

## Sub-processors

| Supplier | What it does | Data it handles | Where | Transfer safeguard |
|---|---|---|---|---|
| Supabase Inc. | Database, sign-in, file storage, scheduled jobs | All Customer Data | Frankfurt, Germany (EEA) | UK adequacy for the EEA; UK Addendum for any US support access |
| Vercel Inc. | App hosting; server functions (run in Frankfurt) | Requests passing through, server logs | EEA for functions; global edge network | UK–US data bridge / UK Addendum |
| Cloudflare Inc. | Domain names and network protection for launchsession.co.uk | Requests passing through | Global network | UK–US data bridge / UK Addendum |
| Resend Inc. | Sending emails the Service or an organisation sends | Recipient address, message content, delivery logs | United States | UK–US data bridge / UK Addendum |
| Anthropic PBC | Optional AI-written summaries in Impact and Fundraising | Aggregated figures, goal titles and placeholders such as [P1] in place of young people's names | United States | UK Addendum; not used for training |

## Services an organisation connects itself

These act for the organisation under the organisation's own agreement with them, not as our sub-processors. We list them so organisations know what happens when they turn them on.

| Service | When it is used |
|---|---|
| Stripe Payments UK / Stripe Inc. | An organisation collects fees or donations through its own Stripe account (Stripe Connect) |
| Meta Platforms (WhatsApp Business Platform) | An organisation connects its own WhatsApp Business account to message families |

## Our own suppliers (LaunchSession as controller)

| Supplier | What it does |
|---|---|
| Stripe | Taking LaunchSession subscription payments |
| [Email provider for info@launchnexus.co.uk: to confirm] | Our support and business email |
| Vercel Inc. (Web Analytics) | Counting visits to our website and app, without cookies and with personal codes and record IDs removed from links. Used the same way across LaunchNexus websites and services |

## Public services that receive limited data

postcodes.io (postcodes only, to place them on maps), OpenStreetMap (map tiles), Open-Meteo (weather for the organisation's location), Google Fonts and cdnjs (fonts and a QR code library). None receive names or records. See the [Cookie Policy](/cookies.html).

## History

| Date | Change |
|---|---|
| 21 December 2026 | Vercel Web Analytics added to our own suppliers. |
| 7 December 2026 | List published as its own page; Cloudflare added; organisation-connected services separated out. |
