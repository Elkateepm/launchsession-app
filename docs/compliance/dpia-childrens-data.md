# Data protection impact assessment: children's, health and safeguarding data in LaunchSession

> **DRAFT FOR LEGAL REVIEW — version 2026-12-07.** Prepared from the code and
> live schema; not yet reviewed by a DPO or solicitor. Each customer
> organisation should run its own DPIA as controller; this one covers what
> LaunchNexus Ltd builds and runs, and can be shared with customers to help them.

## 1. Why a DPIA is needed

The ICO's list of processing likely to result in high risk includes large-scale special category data, data about vulnerable people (children), and processing that could lead to physical harm if breached. LaunchSession does all three: medical information, safeguarding case files and home addresses of children, across many organisations. The ICO Children's Code also expects a DPIA for online services likely to be accessed by children (public forms, volunteer portal).

## 2. Description

- **What:** a multi-tenant web and mobile app where youth organisations keep records about children and young people, families, staff and volunteers (see ROPA Part 2).
- **Scale:** [number] organisations, about [number] young people (Livity Youth Edinburgh alone ~300), England, Wales and Scotland.
- **How:** React app on Vercel; Supabase Postgres with row-level security in Frankfurt; files in private storage buckets; server functions in Frankfurt; email via Resend; optional AI summaries via Anthropic; optional WhatsApp and Stripe Connect through the organisation's own accounts.
- **Who sees what:** roles owner / admin / manager / staff / volunteer / parent, with module access per role, and named access for some safeguarding records. LaunchSession staff only via approved, logged, 24-hour support access.

## 3. Necessity and proportionality

- Purpose is the organisation's own work with young people; LaunchSession uses the data for nothing else (no ads, profiling, sale or AI training).
- Organisations choose which modules and fields to use; sign-up forms ask for what a register and emergency care need.
- Data stays in the EEA except named US suppliers under transfer safeguards; AI receives placeholders instead of names.
- Data subjects' rights are exercised through the organisation, which has export, edit and delete tools.

## 4. Risks and measures

Likelihood × severity on a 1–3 scale (3 = high). Residual is after the existing measures.

| # | Risk to people | L×S before | Measures in place | Residual | Further action |
|---|---|---|---|---|---|
| R1 | One organisation sees another's children (RLS bug) | 2×3 | RLS on every org table with `get_my_org_id()`; per-feature offline RLS test suites; rolled-back live dry runs before migrations | 1×3 | Keep "test RLS before trusting it" in AGENTS.md; add a cross-tenant regression suite that runs on every table |
| R2 | A volunteer or junior staff member sees safeguarding or medical records they should not | 2×3 | Role predicates on safeguarding/medical/HR tables; module access per role; sensitive locks | 1×3 | Periodic access review prompt for org admins |
| R3 | Account takeover of an admin | 2×3 | Two-step sign-in required for owners/admins from 14 Dec 2026; suspension; inactivity sign-out on phones | 1×3 | Breach-password check; alert on new device sign-in |
| R4 | Records left on a shared tablet after sign-out | 2×2 | Offline register cache cleared on sign-out (this PR); signed photo URLs cleared | 1×2 | Cache only the columns a register needs, not whole `children(*)` rows |
| R5 | LaunchSession staff misuse access | 1×3 | Org-approved, 24-hour, logged support access; super admins cannot accept terms for orgs; internal safeguarding procedure | 1×2 | Name a DSL; background checks; quarterly production access review |
| R6 | Data sent to a US AI provider identifies a child | 2×2 | Names replaced with placeholders; aggregated scores; Anthropic API does not train on inputs | 1×2 | Strip free-text goal titles; per-org opt-in switch; record zero-retention status |
| R7 | Records kept longer than needed | 3×2 | Register auto-delete off by design; archiving after 3 months | 3×2 | **Build retention settings and the end-of-agreement deletion job** (retention schedule section C) |
| R8 | Organisation leaves and loses safeguarding records it must keep | 1×3 | Read-only, not deleted, at trial end; 60-day export window; export tools | 1×2 | Warning emails before deletion; "export everything" bundle |
| R9 | Misdirected email/WhatsApp to the wrong family | 2×2 | Messages sent from the org's own records; WhatsApp through the org's own account | 2×2 | Confirm recipient count before broadcast; sending logs visible to admins |
| R10 | Child fills in a public form without understanding what happens to their data (Children's Code) | 2×2 | Forms belong to the org; no tracking on public pages | 1×2 | Link the young people's privacy summary on public forms; least-data defaults |
| R11 | Supplier breach (Supabase, Resend, Vercel, Cloudflare) | 1×3 | Reputable suppliers with DPAs; secrets server-side only | 1×3 | File signed DPAs/TRAs; breach plan names supplier contacts |
| R12 | Visitor IP addresses go to Google via fonts | 3×1 | None | 3×1 | Self-host fonts and the QR library |
| R13 | Contract evidence missing (who agreed to the DPA) | 3×1 | `org_legal_acceptances` with version, time, person (this PR) | 1×1 | — |

## 5. Children's Code: summary self-check

| Standard | Position |
|---|---|
| Best interests of the child | Purpose is child safety and service delivery; no commercial use of children's data |
| DPIA | This document |
| Age appropriate application | Service is used by adults; public forms and portal are the child-facing surfaces |
| Transparency | Young people's summary in the Privacy Policy; **link it from forms** |
| Detrimental use of data | None (no nudges, no engagement features aimed at children) |
| Policies and community standards | Acceptable Use Policy |
| Default settings | No optional sharing; public reports need staff to share them [check defaults] |
| Data minimisation | Organisations choose fields; **reduce offline cache columns** |
| Data sharing | None beyond the organisation and named suppliers |
| Geolocation | None for young people; postcode map is staff-only |
| Parental controls | Not applicable (no parental monitoring of children) |
| Profiling | None; AI summaries are about programmes, not individual decisions |
| Nudge techniques | None |
| Connected toys and devices | Not applicable |
| Online tools | Rights exercised through the organisation |

## 6. Outcome

With the measures in place the residual risk is **acceptable, subject to** completing the further actions for R1, R4, R6, R7 and R10 within [timescale], and LaunchNexus Ltd's facts in the compliance README. Residual risk is not high, so prior consultation with the ICO is not required.

**Signed off by:** [name, role, date] · **DPO / data protection lead advice:** [summary] · **Next review:** [date, or on any new module or supplier]
