# Records of processing activities (Article 30 UK GDPR)

> **DRAFT FOR LEGAL REVIEW — version 2026-12-07.** Bracketed items need
> LaunchNexus Ltd's facts. Keep this up to date whenever a module, supplier or
> data field changes.

**Organisation:** LaunchNexus Ltd (company no. 17333693), 14 Souldern Street, Watford, WD18 0EU · **ICO registration:** [number] · **Data protection contact / DPO:** [name], info@launchnexus.co.uk

## Part 1: LaunchNexus Ltd as controller (Art. 30(1))

| # | Activity | Purpose | Data subjects | Personal data | Lawful basis | Recipients | Transfers | Retention | Security |
|---|---|---|---|---|---|---|---|---|---|
| C1 | Customer accounts | Provide accounts to organisations' users | Org owners, admins, staff, volunteers (as users) | Name, email, role, org, sign-in and 2FA metadata | Art. 6(1)(b) contract (with the org); 6(1)(f) for users who are not the contracting party | Supabase, Vercel, Resend | US (Resend) under data bridge / Addendum | While account open + 2 years | Schedule 1 of DPA |
| C2 | Evidence of acceptance of Terms/DPA | Prove the contract and its version | Person who accepted | Name, email, role, user id, timestamp, version | 6(1)(f) legitimate interests (evidence) | Supabase | EEA | 6 years after agreement ends | RLS: org admins read own; writes only via RPC |
| C3 | Trial sign-ups | Create a trial workspace | Person signing up | Name, email, org name/type | 6(1)(b) steps before contract | Supabase, Resend | US (Resend) | 12 months if never activated | Rate-limited RPC; no anon SELECT |
| C4 | Subscription billing | Take payment, invoices, accounts | Billing contacts | Name, email, subscription and invoice history (card data at Stripe only) | 6(1)(b); 6(1)(c) legal obligation (HMRC) | Stripe (independent controller for payments) | US/EEA under Stripe's safeguards | 6 years after the financial year | Stripe-hosted checkout and portal |
| C5 | Support | Help customers | Users who contact us | Messages, support-session logs | 6(1)(b); 6(1)(f) | Email provider [to confirm] | [to confirm] | 2 years | Support access logged |
| C6 | Security and service logs | Keep the Service secure and working | All users and visitors | IP, user agent, request and error logs | 6(1)(f) security | Vercel, Supabase, Cloudflare | EEA / US | Up to 90 days | Provider-controlled |
| C7 | Waiting list / enquiries from the website | Reply to interest | Website visitors who submit a form | Name, email, org | 6(1)(f); consent for marketing | Supabase, Resend | US (Resend) | 12 months after last contact | — |
| C8 | Own safeguarding log | Record concerns staff see (internal procedure) | Children, adults named in concerns | Concern details (may include special category and criminal offence data) | 6(1)(f) / 6(1)(d) vital interests; Art. 9(2)(g) with DPA 2018 Sch. 1 para 18 (safeguarding of children); para 10 crime | DSL, directors; authorities where required | None | [6 years after last entry: confirm] | Restricted, outside customer workspaces |
| C9 | Product email to customers | Tell customers about features | Existing customer users | Email, name | 6(1)(f) + PECR soft opt-in | Resend | US | Until unsubscribe | Unsubscribe in every email |

**Appropriate policy document:** C8 relies on DPA 2018 Schedule 1 conditions that require one. [To write: a short APD covering safeguarding and crime conditions.]

## Part 2: LaunchNexus Ltd as processor (Art. 30(2))

| Item | Detail |
|---|---|
| Controllers | Each customer organisation (list in `public.organisations`; contacts are owners/admins) |
| Categories of processing | Hosting, storage, retrieval, display, email and message sending, export and deletion of the organisation's records, as set out in DPA section 3 |
| Modules and data | Young people (identity, contact, school, demographics, SEND, photos); parents/carers/emergency contacts; registers and attendance; consents; medical (conditions, allergies, medication); safeguarding concerns, cases and chronologies; incidents and accidents; risk assessments; volunteers and staff (HR, vetting status, DBS/PVG outcomes); forms and replies; messages; payments/fees (via org's own Stripe); fundraising and donors; outcomes and impact; resource bookings; policies and reads |
| Sub-processors | Supabase (Frankfurt), Vercel (functions in fra1, edge global), Cloudflare, Resend (US), Anthropic (US, optional, pseudonymised) — see `/subprocessors.html` |
| Transfers | US suppliers under UK–US data bridge or IDTA / UK Addendum [copies and TRAs to file] |
| Security | DPA Schedule 1 |

## Change log

| Date | Change |
|---|---|
| 2026-12-07 | First version, from code and live schema review |
