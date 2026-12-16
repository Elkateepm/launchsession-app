# LaunchSession legal and compliance pack

> **DRAFT FOR LEGAL REVIEW — 7 December 2026.** Everything in `docs/legal/` and
> `docs/compliance/` was drafted by an AI assistant from the code, the live
> database and the published pages. None of it has been reviewed by a solicitor
> or data protection specialist, and it must not be relied on as legal advice
> or presented as signed off. Items in [square brackets] are facts only
> LaunchNexus Ltd can supply.

## What is here

| File | What it is | Audience |
|---|---|---|
| `docs/legal/terms.md` → `/terms.html` | Terms of Service (B2B, trial, read-only, Stripe, Scotland) | Public, accepted by orgs |
| `docs/legal/data-processing-agreement.md` → `/data-processing-agreement.html` | Article 28 DPA with TOMs and sub-processors | Public, accepted by orgs |
| `docs/legal/privacy.md` → `/privacy.html` | Privacy Policy (LaunchSession as controller) + young people's summary | Public |
| `docs/legal/cookies.md` → `/cookies.html` | Cookie and device-storage notice (PECR) | Public |
| `docs/legal/subprocessors.md` → `/subprocessors.html` | Sub-processor list with locations and safeguards | Public |
| `docs/legal/safeguarding.md` → `/safeguarding.html` | Public summary of our own safeguarding procedure | Public |
| `docs/legal/legal.md` → `/legal.html` | Every version, current and archived | Public |
| `internal-safeguarding-procedure.md` | How LaunchSession staff handle child data and concerns | Internal; give to customers on request |
| `ropa.md` | Records of processing activities (Art. 30) | Internal; ICO on request |
| `dpia-childrens-data.md` | DPIA for children's, health and safeguarding data (Art. 35) | Internal; summary to customers |
| `retention-schedule.md` | Retention periods and how deletion happens | Internal |
| `breach-response-plan.md` | Personal data breach response (Art. 33/34) | Internal |

Regenerate the public pages after editing the Markdown:

```bash
python3 scripts/build-legal-pages.py
```

## How acceptance works (code)

- `public.legal_document_versions` lists every version; one `is_current` per
  document. `src/lib/legalVersions.js` mirrors the current Terms and DPA
  versions. Change both together.
- Sign-up (`create_trial_signup`) now requires the versions the box was ticked
  against and writes two rows to `public.org_legal_acceptances` (Terms, DPA),
  with name, email, role `owner`, `source = 'signup'` and the trial request id.
  No auth user exists at that moment, so `accepted_by` is null for signup rows;
  the email is the identifier.
- Existing organisations, and everyone after a new version: an owner or admin
  sees `LegalAcceptancePrompt` on the dashboard. `accept_org_legal()` records
  the user id, name, email and role with `source = 'in_app'`.
- Staff, volunteers and LaunchSession staff (super admins, or support sessions
  switched into an org) cannot accept. "Not now" puts the prompt off until the
  app is next opened; it never blocks the app.
- The record survives deletion of the organisation (`org_id` set null, name kept).

## Audit: what existed on 7 December 2026

| Area | Found | Gap |
|---|---|---|
| Terms | `/terms.html` (27 Nov 2026), LaunchNexus Ltd named, company no., address | No trial / read-only / Stripe / cancellation / price-change terms; no Scotland; no safeguarding-suspension; not versioned |
| DPA | `/data-processing-agreement.html` (27 Nov) | Missing Art. 28(3) items: assistance with rights requests, deletion at end, audit, objection to new sub-processors, breach timescale; omitted Cloudflare; no criminal-offence data; no support-access rules |
| Privacy | `/privacy.html` (27 Nov), controller/processor split explained | No retention table, no rights section with timescales, no ICO number, no young-person version, contact was `launchsession@outlook.com` |
| Cookies | `/cookies.html` (27 Nov) | Did not list the actual storage items or third-party requests (Google Fonts, cdnjs, OSM, postcodes.io, Open-Meteo) |
| Acceptance | Sign-up checkbox "Terms and Privacy"; `trial_requests.terms_agreed(_at)` | No version, no DPA, no accepting user record, nothing for the 7 existing orgs, nothing on change |
| Our safeguarding | Org-side features (Policies library, Safeguarding Hub, support access with org approval + logs) | No written procedure for LaunchSession staff; no named DSL |
| ROPA / DPIA / retention / breach plan | None in the repo | All drafted here |
| PECR | No analytics or ad tags anywhere (checked `src/`, `public/`, `api/`) | No banner needed; Google Fonts loads from Google (IP transfer) |
| Device security | Registers cache whole `children(*)` rows in `localStorage` (`ls_cache:`) for offline use | Was never cleared on sign-out. **Fixed in this PR** (cleared on `SIGNED_OUT` / `PASSWORD_RECOVERY`) |
| Contact addresses | `hello@` / `support@launchsession.co.uk` used on the landing page, footers, and in `create_trial_signup` error text | **No MX record: mail to them bounces.** Legal pages now use info@launchnexus.co.uk; the landing page, footer elsewhere and the RPC error text still name the dead addresses |

## Gap list against the law

### UK GDPR and the Data Protection Act 2018

- **Done here:** controller/processor roles; Art. 28 terms; acceptance evidence; sub-processor list; transfer safeguards described; Art. 30 ROPA; Art. 35 DPIA; retention schedule; breach plan with 48h processor / 72h controller clocks; data subject request routing.
- **Owed by LaunchNexus Ltd:** ICO registration (data protection fee) number on the Privacy Policy; decide whether a DPO is required (large-scale special category/children's data as a core activity may make it mandatory under Art. 37: get advice) and name a data protection lead either way; sign DPAs/IDTAs with Supabase, Vercel, Cloudflare, Resend and Anthropic and file copies; transfer risk assessments for the US suppliers; Supabase plan and backup retention confirmed 16 December 2026: Pro, daily backups kept 7 days, point-in-time recovery not enabled; Terms 10.3 and DPA 11.2 now state 7 days.
- **Product gaps to schedule:**
  - No automated retention: organisations cannot set retention periods and nothing deletes old records (register auto-delete is off; archiving after 3 months is on). Needed for storage limitation; see `retention-schedule.md`.
  - Deleting an organisation leaves its users' logins (known issue): accounts must be removed too.
  - Subject access: no single "export everything about this person" action for an org to answer a SAR quickly.
  - Impact insights send goal *titles* (free text, could contain names) and per-child outcome scores under placeholders to Anthropic; pseudonymised data is still personal data. Consider an org-level off switch (default off for new orgs) and stripping free text.
  - Self-host Google Fonts (app brand fonts and landing page) and the QR library to stop IP addresses going to Google/Cloudflare CDN.
  - The offline register cache stores whole children rows: reduce it to the columns a register needs.

### ICO Children's Code (Age Appropriate Design Code)

LaunchSession is a B2B tool, but public forms (registration, feedback, Quick review QR) and the volunteer portal are likely to be used by under-18s, so the Code applies to those surfaces.

- **Done here:** child-friendly privacy summary (Privacy Policy, "For young people"); no profiling, no analytics, no nudges to share data, no geolocation of young people (postcode map is staff-only, postcode-level).
- **Gaps:** link the young people's summary from public forms an under-18 may fill in; check that feedback forms default to the least data (e.g. name optional); a Code self-assessment against all 15 standards should be added to the DPIA after a walk-through of each public form.

### PECR

- No non-essential storage → no consent banner needed (documented in the Cookie Policy). Keep it that way: any analytics tool needs a consent mechanism first.
- Marketing email: only to existing customers under the soft opt-in, with unsubscribe. Organisations' own messages to families (email/WhatsApp) are their responsibility; the Terms say so.

### Consumer rights / B2B contract

- B2B only (Terms 1.1); Consumer Rights Act 2015 does not apply to organisations, but small unincorporated clubs may be run by individuals: a solicitor should confirm the liability cap and exclusions are reasonable under the Unfair Contract Terms Act 1977 for small customers.
- **Owed:** liability cap figure (Terms 11.3 has a placeholder); VAT registration status (Terms 6.1 bracket); refund policy confirmation; professional indemnity and cyber insurance (cover should match the cap).
- The 12-month deletion of read-only workspaces (Terms 5.3) and 60-day post-termination window (10.3) are commitments: confirm they are what you want, then build the deletion job.

### Safeguarding: England and Wales

- Working Together to Safeguard Children 2023 (England) and the Wales Safeguarding Procedures put the duty on organisations working with children, not on their software supplier; Keeping Children Safe in Education applies to schools and colleges that use LaunchSession, not to LaunchSession. The Terms (2.2, 3.2) say the tool does not replace the org's DSL or duties.
- LaunchSession's own staff can see child data during support → **internal procedure drafted** (`internal-safeguarding-procedure.md`); **owed:** name a DSL and deputy, decide on checks (staff with routine production access are not in "regulated activity", so an enhanced DBS check may not be legally available; a basic DBS check is; get advice), training records.

### Safeguarding and law: Scotland (Livity Youth Edinburgh and others)

- **National Guidance for Child Protection in Scotland 2021 (updated 2023)** replaces Working Together; referrals go to the local authority social work service or Police Scotland; no LADO role (the procedure names the right route).
- **PVG scheme (Protecting Vulnerable Groups (Scotland) Act 2007, reformed by the Disclosure (Scotland) Act 2020)** replaces DBS for regulated roles; the Terms mention both. If the app shows "DBS" labels only, Scottish orgs need PVG wording: check `useTerms()` / HR vetting labels.
- **Age of Legal Capacity (Scotland) Act 1991:** full capacity at 16; under-16s may consent to medical treatment if they understand it. **DPA 2018 s.208:** a child of 12+ in Scotland is presumed mature enough to exercise data rights. Both reflected in Terms 4.3 and the Privacy summary.
- **UNCRC (Incorporation) (Scotland) Act 2024:** duties on Scottish public authorities; relevant if councils become customers.
- **Charities:** Scottish charities are regulated by **OSCR**, not the Charity Commission; the charity discount check must accept an OSCR number (SC…). Check the Billing charity claim accepts it.
- **Governing law:** Terms are English law; Scottish customers may sue in Scotland (Terms 15.6). A solicitor should confirm this is acceptable for Scottish public bodies.

## Needs a solicitor or your own facts

1. Review all seven public documents and the internal pack. The "Draft for legal review" banner came off the public pages on 14 December 2026 at the owner's request (`status: final` in each Markdown file), before that review; to show it again, set `status: draft` and rerun the script.
2. ICO registration number.
3. DPO decision and the name of the data protection lead.
4. Named Designated Safeguarding Lead and deputy for LaunchSession; a monitored safeguarding inbox.
5. Liability cap (Terms 11.3), insurance (PI, cyber, and whether it covers data breach costs for customers).
6. VAT status; refund policy; whether the read-only deletion (Terms 5.3) and 30-day window (10.3) are right.
7. Signed supplier DPAs and transfer agreements; confirm Resend's data region and Anthropic's zero-retention status.
8. Background checks for LaunchSession staff (basic vs enhanced DBS / PVG eligibility).
9. Which email receives mail: replace `hello@` / `support@launchsession.co.uk` everywhere or add MX records.
10. Whether Northern Ireland customers are expected (not covered beyond the privacy summary).
