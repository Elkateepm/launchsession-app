# LaunchSession internal safeguarding procedure

> **DRAFT FOR LEGAL REVIEW — version 2026-12-07.** Not yet reviewed by a
> solicitor or a safeguarding professional. Fill in the bracketed facts before
> adopting it. Public summary: `/safeguarding.html`.

**Owner:** LaunchNexus Ltd · **Designated Safeguarding Lead (DSL):** [name] · **Deputy DSL:** [name] · **Review:** every 12 months and after any incident.

## 1. Purpose and scope

LaunchSession stores children's records, medical information and safeguarding case files for youth organisations in England, Wales and Scotland. This procedure applies to everyone who works on LaunchSession (directors, employees, contractors, and AI coding agents acting for us) whenever they could see, or change the handling of, that data.

It covers: when staff may look at customer data; how support access works; what to do if you see a concern about a child; allegations against people working with children; and how we keep a record.

It does **not** make LaunchSession responsible for customers' safeguarding. Each organisation has its own DSL, policy and statutory duties (Working Together to Safeguard Children 2023 in England; the Wales Safeguarding Procedures; the National Guidance for Child Protection in Scotland 2021, updated 2023).

## 2. Principles

1. The welfare of the child is paramount.
2. Need to know: do not look at a record unless the task requires it.
3. Never investigate, never contact a child or family, never tell an alleged person.
4. Pass concerns to the organisation's DSL quickly and leave decisions to them, except in an emergency.
5. Write it down: what you saw, when, what you did.

## 3. When staff may access customer data

| Situation | Allowed? | How |
|---|---|---|
| Customer asks for help in their workspace | Yes, with approval | Support access (section 4) |
| Fixing a fault or incident that cannot be done without seeing data | Yes, minimum necessary | Record in the access log; tell the org afterwards |
| Database change or migration | Only structure and counts | Use rolled-back dry runs; do not read record contents |
| Curiosity, demos, testing | **Never** | Use sample organisations (e.g. Solidarity Sports sample data) |
| Police or court request | Only with a lawful order, via the DSL and a director | Section 7 |

Never copy customer records to personal devices, email, chat tools, AI tools or screenshots. Screenshots for bug reports must use sample data.

## 4. Support access

- Requested from the Command Centre; approved by an owner or admin of the organisation in the app.
- Lasts at most 24 hours; the organisation can end it at any time; a scheduled job ends expired grants every minute.
- Every action is logged in `support_access_log`, visible to the organisation.
- While inside, do only what was asked. Do not open safeguarding cases, medical records or HR files unless the request is about them.
- Support staff must not accept terms, change plans, invite users or change roles on the organisation's behalf. (`accept_org_legal` refuses them.)

## 5. If you see a concern about a child

Signs include: a safeguarding record that appears not to have been acted on; information suggesting a child is being harmed; a record describing a child in danger right now; inappropriate content about a child.

1. **Immediate danger** (a child at risk of serious harm now): call **999**, give the child's location if known, then tell the LaunchSession DSL and the organisation's DSL or owner.
2. **Otherwise:** stop, write down what you saw (organisation, record, time, exact words), and tell the LaunchSession DSL **the same day**. Do not discuss it with anyone else.
3. **The DSL** contacts the organisation's DSL (or an owner if no DSL is named in Settings → Safeguarding) by phone, normally within one working day, says what was seen and where, and confirms it in writing. The organisation decides what to do.
4. **If the organisation cannot be reached within a reasonable time for the level of risk, or the concern is about its leadership,** the DSL seeks advice:
   - **England:** children's social care for the area where the child lives; for allegations against someone working with children, the Local Authority Designated Officer (LADO).
   - **Wales:** the local authority children's services, following the Wales Safeguarding Procedures (the Designated Officer for allegations).
   - **Scotland:** the local authority social work service or Police Scotland on 101 (999 in an emergency). There is no LADO.
   - **Anywhere:** NSPCC helpline 0808 800 5000 for advice.
5. The DSL records the concern in the restricted safeguarding log (section 8).

## 6. Allegations against people working with children

If you see information suggesting that a member of an organisation's staff or volunteers has harmed a child, behaved in a way that indicates they may pose a risk, or committed an offence against a child: follow section 5, and the DSL considers whether the organisation's own leadership can be trusted with it. If not, go to the LADO (England), the designated officer (Wales), or social work / Police Scotland (Scotland).

If the allegation is about **LaunchSession's own staff**, tell a director who is not involved. The person's access is suspended at once while it is looked at. Where the person's work involved children's data, take advice from the LADO or equivalent. Consider a referral to the DBS (England and Wales) or Disclosure Scotland (PVG) if the legal duty to refer applies.

## 7. Requests from police or authorities

Customer data belongs to the organisation (the controller). Refer requests to the organisation unless the law requires us to answer directly or telling the organisation would put a child at risk. Any disclosure needs a written request citing its legal basis (e.g. Schedule 2 paragraph 2 of the Data Protection Act 2018), sign-off by the DSL and a director, and the minimum data. Record it.

## 8. Records

The DSL keeps a restricted log (not in any customer's workspace): date, who raised it, organisation, what was seen, who was told and when, advice taken, outcome. Kept for [6 years after the last entry, or longer if the matter is ongoing: confirm].

## 9. People

- Staff with routine production data access: [background check: basic DBS, or enhanced DBS / PVG if eligible: confirm with advice], references, signed confidentiality agreement.
- Training on joining and every year: safeguarding awareness (including Scotland's framework), data protection, this procedure. Keep a training record.
- Access removed the day someone leaves; production access reviewed every quarter.
- AI coding agents work on code and run checks; they must not read record contents and must use rolled-back transactions on live data.

## 10. Useful numbers

Emergency 999 · Police non-emergency 101 · NSPCC 0808 800 5000 · Childline 0800 1111 · ICO 0303 123 1113.
