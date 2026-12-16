# Data retention schedule

> **DRAFT FOR LEGAL REVIEW — version 2026-12-07.** Periods marked [confirm]
> are proposals. "Built?" says whether the Service enforces it today.

## A. Data LaunchNexus Ltd controls

| Data | Period | Reason | Built? |
|---|---|---|---|
| Account user profiles (after the org leaves or the user is removed) | 2 years | Support history, disputes | No: deleting an org leaves logins today |
| Terms/DPA acceptance records (`org_legal_acceptances`) | 6 years after the agreement ends | Limitation Act 1980 (contract claims) | Kept on org deletion; deletion job not built |
| Trial requests never activated (`trial_requests`) | 12 months | No longer needed | No |
| Billing records (Stripe) | 6 years after the financial year | HMRC | Held in Stripe |
| Support emails and notes | 2 years after last message | Service quality | Manual |
| Support access log | Life of the org's agreement + 6 years | Evidence of who accessed what | Kept |
| Server and request logs | Up to 90 days | Security | Provider defaults [confirm Vercel/Supabase plan limits] |
| Internal safeguarding log | 6 years after last entry, longer if a matter is open [confirm] | Safeguarding accountability | Manual |
| Backups | Supabase Pro daily backups, kept 7 days (verified 16 Dec 2026; point-in-time recovery not enabled) | Disaster recovery | Provider |

## B. Customer Data (organisations decide; these are LaunchSession's defaults and guidance)

The organisation is the controller and sets retention in its own policy. LaunchSession's job is to make that possible and to delete everything when the organisation leaves.

| Data | Guidance to organisations (typical UK practice, to check with each org's policy) | What LaunchSession does today |
|---|---|---|
| Registers and attendance | 3 years, or longer if needed for funding audits | Registers archived after 3 months; auto-delete turned off (3 Dec 2026) |
| Young person's record after they leave | 3–6 years; longer where a safeguarding record exists | Kept until the org deletes |
| Safeguarding concerns and case files | Until the child's 25th birthday (or 6 years after closure if later); allegations against staff until normal retirement age or 10 years, whichever is longer (KCSIE / IICSA guidance). In Scotland follow the Scottish Child Abuse Inquiry retention instruction while it is in force (do not destroy records that may be relevant) | Kept until the org deletes |
| Medical information | While the young person attends + 1 year, unless part of an incident record | Kept until the org deletes |
| Accident and incident reports involving children | Until the child is 21 (England/Wales limitation for personal injury runs from 18); in Scotland until 19+ (limitation from 16) [confirm] | Kept until the org deletes |
| Consents | While valid + the period of the activity record they cover | Kept until the org deletes |
| Volunteer/staff vetting records | Outcome and date only; do not keep disclosure certificates beyond 6 months (DBS Code of Practice) | HR module stores status; check uploads |
| Photos | As the org's consent says; remove when consent is withdrawn | Manual |
| Forms and replies | As the org decides | Kept until the org deletes |
| Offline register cache on a device | Until sign-out | **Cleared on sign-out from 7 Dec 2026** |

## C. When an organisation leaves

1. Agreement ends (cancellation at period end, or trial not converted).
2. Read-only for 30 days (Terms 10.3) so the org can export, owners/admins warned at least 7 days before deletion. A read-only workspace is archived after 5 days and deleted 30 days after it became read-only (Terms 5.3, from 15 Jan 2027).
3. Delete all Customer Data and storage objects, remove user accounts, keep only Part A records.
4. Backups expire within a further 7 days (Supabase Pro daily backups).

**Not built yet:** steps 2–4 are manual. Build an `org_retention_sweep` job (pg_cron) with warnings by email, and a per-module retention setting for organisations.
