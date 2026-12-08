# Personal data breach response plan

> **DRAFT FOR LEGAL REVIEW — version 2026-12-07.** Fill in names and numbers.

**Breach lead:** [name, phone] · **Deputy:** [name, phone] · **DSL (if children may be at risk):** [name] · **Legal adviser:** [firm, phone] · **Insurer (cyber):** [policy no., claims line]

A personal data breach is any security incident that leads to the accidental or unlawful destruction, loss, alteration, unauthorised disclosure of, or access to, personal data. Examples for LaunchSession: one organisation able to see another's records (an RLS bug); a leaked service key; a misdirected email or WhatsApp; a lost device signed in with cached registers; support access used beyond its purpose; a supplier's breach.

## The clocks

- **We are processor for Customer Data:** tell each affected organisation **within 48 hours** of becoming aware (DPA 9.1). They decide on ICO and family notification; their 72 hours run from when *they* are aware, so do not wait.
- **We are controller for account/billing data:** report to the ICO **within 72 hours** unless unlikely to risk people's rights; tell the people affected without undue delay if the risk is high.
- Children's, medical and safeguarding data almost always means high risk.

## Steps

### 1. Contain (hour 0–2)

- Whoever notices tells the breach lead at once. Do not delete evidence.
- Stop the leak: revoke keys (Supabase service role, Stripe, Resend, Anthropic, WhatsApp tokens), roll back the deploy (Vercel instant rollback), disable a function, suspend accounts (`is_access_suspended`), end support grants, or put an affected org read-only.
- If a child may be at risk because of what leaked (e.g. a safeguarding record or address seen by someone who should not have it), the DSL follows the internal safeguarding procedure in parallel.

### 2. Assess (hour 2–24)

Record in the breach log: what happened, when, how found; which organisations; categories and approximate numbers of people and records (use read-only SQL: counts, not contents); whether special category, criminal offence or safeguarding data is involved; whether data was viewed, copied, changed or lost; the likely consequences.

Severity: **High** = children's, medical, safeguarding or HR records exposed outside the organisation, or credentials leaked. **Medium** = contact details exposed to a small number of people within the same org who should not have seen them. **Low** = no realistic risk (e.g. encrypted data, recovered immediately).

### 3. Notify (by hour 48 for organisations, 72 for ICO)

- **Organisations:** email and phone each affected organisation's owners and DSL. Include the DPA 9.2 contents. Offer the template wording below for families.
- **ICO** (controller data, or where an organisation asks us to help): ico.org.uk/for-organisations/report-a-breach, or 0303 123 1113.
- **Suppliers / insurers / police** (if criminal) as needed.
- **Never** contact families or children about Customer Data ourselves unless the organisation asks.

### 4. Fix and learn (week 1–4)

Root cause; fix with a test that fails before and passes after (see the RLS test suites under `supabase/tests/`); check every other table for the same class of bug; update the DPIA and this plan; write up for affected organisations.

## Breach log

Keep every breach, even ones not reported, with facts, effects and remedial action (Art. 33(5)). [Location: restricted folder / spreadsheet to choose.]

## Template: first notice to an organisation

> Subject: LaunchSession security incident affecting [organisation]
> On [date/time] we became aware that [what happened]. It affects [categories] about approximately [number] people in your organisation, including [whether children's / medical / safeguarding data]. We have [containment]. We are still investigating and will update you by [time]. You may need to report this to the ICO within 72 hours of today; we will give you everything you need. Contact [breach lead, phone].
