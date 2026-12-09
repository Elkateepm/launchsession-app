# Who can see sensitive information (9 Dec 2026)

The rule: a **staff** login sees no sensitive information unless an admin has
opened it, for that person or for every staff member, in Settings → Team access.
Owners and admins always see everything. Managers keep their current defaults
but cannot open sensitive areas for anyone. Volunteers and parents use their
own portals and are narrowed by their own policies.

Everything below is enforced in the database. The app only explains it,
showing "Ask an admin for access" where something is hidden.

## The permissions

| Permission (module key) | Opens |
|---|---|
| `safeguarding` | Concerns, cases, case notes and chronology, safeguarding documents, accidents and injuries |
| `medical_alerts` | Allergies, medication, EpiPen, asthma, diabetes, SEND, disability and behaviour plans on young people's records; the Medical Alerts page |
| `personal_details` (**new**) | Young people's date of birth, address, postcode, parent phone and email, emergency contacts, school, notes, gender, pronouns, ethnicity, religion, first language, free school meals, young carer, looked after; consents; registration requests; volunteer applications; colleagues' and volunteers' private details |
| `personal_details` **or** `registers` | What the sign-out step needs: the parent or carer's name, collection contacts, the collection restriction note, travel consent (`20261209190000_register_collection_fields`) |
| `payments` | Charges, transactions, bank details, payment accounts |
| `fundraising` | Donations, donors, Gift Aid (donor details stay admin-only at every level) |
| `hr` | Staff records, compliance, training, supervision, absence, HR documents |
| `hr_sensitive` | Disciplinary cases, hearings, outcomes, warnings and appeals (per person only) |

Staff start at **none** for all of these (`module_access_legacy_default`), and
only an admin can change them (`enforce_module_grant_rules`).

## Every sensitive data path and what gates it

Measured as a real staff login on live (rolled back, Solidarity Sports, 9 Dec
2026). "Before" means before this change; "After" means with migration
`20261209170000_staff_sensitive_lockdown.sql`.

### Young people

| Path | Before (staff) | After (staff without the permission) | Gate |
|---|---|---|---|
| `children` medical fields | All 98 records, 22 allergies | Records listed, medical fields blank, `medical_hidden = true` | `medical_alerts`, enforced by the `public.children` view over `private.children_records` |
| `children` personal fields (date of birth, address, contacts, demographics, school, notes) | All, 94 dates of birth | Blank, `details_hidden = true`; `age_years` still given for registers | `personal_details`, same view |
| Writing hidden fields on an existing record | Could overwrite | Refused (403, "Ask an admin for access"); blanks are ignored | `children_view_write()` INSTEAD OF trigger |
| Adding a young person (incl. medical details) | Allowed | Still allowed: write-only, reads back masked | same trigger |
| `child_consents` | 29 of 29 | 0 | `personal details (read/insert/update/delete)` restrictive policies |
| `child_registration_requests` | 2 of 2 | 0 | same |
| Realtime changes on `children` | Whole rows | Table removed from the `supabase_realtime` publication (nothing used it) | migration |
| SECURITY DEFINER reports reading `children` (`report_*`, newsletter audience) | Unmasked | Masked for staff callers (the view checks the caller); unmasked for cron and the service key | view |
| `cause_for_concern`, `cases`, `case_notes`, `case_events`, `case_audit_log`, `child_injuries`, `safeguarding_documents`, `safeguarding_audit_log` | Already 0 | 0 | `safeguarding` / `case_management` gates (PR #125); a concern's own reporter still sees it |
| `medical_alert_reviews` | Already 0 | 0 | `medical_alerts` gate |
| `wellbeing_checks`, `form_submissions` | Already 0 | 0 | existing policies |
| `safeguarding-docs` storage | Admins only | Admins only | storage policy |

### Volunteers and colleagues

| Path | Before (staff) | After | Gate |
|---|---|---|---|
| `volunteer_applications` (address, postcode, date of birth, DBS, emergency contacts) | All | 0 | `personal_details` restrictive policies |
| `user_profiles` private columns: date of birth, address, postcode, medical conditions, dietary needs, emergency contacts, DBS number, application notes | Every colleague's and volunteer's | Columns always empty on `user_profiles` (check constraint); kept in `member_private_details`: your own row, or anyone's with `personal_details` | RLS on `member_private_details`; `a00_file_member_private_details` trigger files writes |
| Legacy `volunteers` table: date of birth, DBS number and expiry, emergency contacts | Readable | Column privilege refused (names, email and phone still listed) | column grants |
| `hr_staff` and the HR views, `staff_*`, `disciplinary_*`, `hr_cases`, HR documents | Already 0 | 0 | `hr` / `hr_sensitive` |

### Money

| Path | Before | After | Gate |
|---|---|---|---|
| `payment_charges`, `payment_transactions`, `payment_charge_balances`, `organisation_payment_accounts`, `org_payment_settings` (bank details) | Already 0 | 0 | `payments` |
| Fundraising donors and donations | Already admin-only | same | `fundraising` |

### Section passwords

| Path | Before | After |
|---|---|---|
| Hashes of the Young People, Safeguarding and Fundraising section passwords on `organisations` | Readable by every member | Moved to `private.org_section_passwords` (no member access); the columns must stay empty (check constraint). None were set on live. |

### Edge functions and API routes

Checked again: every edge function that reads people's data is service-role
only or refuses anon (security check, 24 Nov). The `api/` routes use the
service key server-side and return no sensitive fields to the caller.
`api/import-children` no longer upserts (a view can't take ON CONFLICT); it
skips existing names first, as before.

## Deliberately left as is

- **Collection restricted** (yes/no) stays visible, so the person at the door
  knows to stop; who and why are personal details.
- **Group, year group, photo, active, walk-in, family link** stay visible:
  registers and sessions need them. The **age in years** stays visible so the
  Over 18 / Under 18 register views still work.
- **Volunteers and parents** (portal roles) are unchanged: their policies
  already narrow them to the young people on their own sessions, and module
  access does not govern them, so nothing could reopen it for them.
- **Session reflections** (behaviour notes, a safeguarding flag) and **attendance
  collection notes** stay in the Sessions and Registers areas.
- **Mentoring referral safeguarding notes** (none filled in on live) stay with
  Mentoring access. Moving them behind `safeguarding` would need the same
  treatment as `children`; flagged as a follow-up.
- **Aggregate counts** in reports (number of concerns this term) are not
  personal and stay with Reports access.

## For whoever changes the schema next

- The young people table is `private.children_records`. `public.children` is a
  view: add a new column to the view (and, if sensitive, to
  `children_masked_columns()` and `src/lib/sensitiveFields.js`) or the app
  won't see it.
- `volunteers` uses column grants: a new column needs
  `grant select (col) on public.volunteers to authenticated`.
- A new private field for people goes in `member_private_details`, not
  `user_profiles`.
