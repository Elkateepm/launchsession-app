-- Discover Funding directory: weekly verification corrections from the
-- 14 Dec 2026 run, approved by Moe 17 Dec 2026 ("Approve all corrections").
-- Data-only updates to curated grants rows. BBC Children in Need untouched
-- (unverifiable that run). Angus Irvine status NOT flipped here: it closes
-- 18 Dec 2026 1pm and flips to needs_review/watch after close.

-- Angus Irvine Playing Fields Fund: eligibility clean-up, review after close.
update grants set
  eligibility = 'Local community groups and sports clubs (priority to sports clubs) based in Greater Manchester, Oxfordshire, Greater London or the West Midlands; projects for young people aged 5–18 in areas in the top 20% of the Index of Multiple Deprivation, with a Changing Places qualifier.',
  review_due_at = '2026-12-19',
  last_verified_at = '2026-12-14'
where id = 'b82fa851-daa2-4df6-af35-adc0bc86f184';

-- UK Youth Fund: co-funder, closed/previous-grants, three-year note, source.
update grants set
  funder_name = 'UK Youth (in partnership with Pears Foundation and The Julia Rausing Trust)',
  amount_note = 'Multi-year unrestricted funding of up to 10% of annual turnover, over three years. Currently closed — listed under Previous grants; no next round announced (TBA).',
  source_url = 'https://www.ukyouth.org/our-grants/',
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = 'd8ef393f-e3bb-4d58-bf84-8d7bb7832c18';

-- Ernest Cook Communities Grant: eligibility rewrite, amount/closed note.
-- (Drafted source_url change to a closed-info PDF had no URL recorded, so
-- source_url is left as the grants page.)
update grants set
  eligibility = 'Charities and non-profits (not schools) in Cumbria (CA and LA5–LA23 postcodes), Gloucestershire (GL), Swindon (SN) or Bristol (BS). Young people aged 11–19 (to 25 for SEND). Requires a safeguarding policy, bank account, constitution and a board of 3+; the grant must be spent within 1 year.',
  amount_note = '£500 grants, awarded annually. 2026 round closed; next round TBA.',
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = '344f738f-f771-4a02-b50b-7e0fc5739741';

-- KCCF Small Grants: project-cost cap £200k -> £50k, income band, Feb window.
update grants set
  amount_note = 'Up to £3,000 per year for up to 3 years (max £9,000 total); total project cost should not exceed £50,000. Next window February 2027 (Health & Wellbeing / Social Inclusion themes); exact dates TBA.',
  eligibility = 'UK-registered not-for-profit organisations with annual income £25,000–£500,000, at least 2 years'' activity, and less than 6 months'' unrestricted free reserves. Rounds open a few times a year on rotating themes; food projects excluded — check the website for the current window.',
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = 'cb97ed4f-65c3-451a-be1b-9a9c87cb0edf';

-- Greggs Community Action Fund: verified unchanged; closed/TBA note appended.
update grants set
  amount_note = amount_note || ' Currently closed; next round dates are published per round (TBA).',
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = 'b01481e5-1fea-4760-9135-bb72671a6fd8';

-- Postcode Community Trust (Wales): amount note + eligibility rewrite,
-- registered-charity requirement corrected to false.
update grants set
  amount_note = 'Up to £50,000 over three years (minimum £1,000); request capped at 75% of annual income, max 50% in any one year. 2027 rounds to be published in the new year (TBA); 2026 criteria may change for 2027.',
  eligibility = 'Registered charities/CIOs, asset-locked CICs and charitable Community Benefit Societies operating in Wales, with annual income £10,000–£1,000,000. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  requires_registered_charity = false,
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = '1000d37a-b3e5-49bf-aaa0-7095d12465d7';

-- Wolfson (schools): monthly review per judgement call; no verified-date
-- bump (page crawl dated 23 Sep 2026).
update grants set review_due_at = '2027-01-14'
where id = 'a1958b4f-f2ea-47d7-998a-a06593c47ca8';

-- Comic Relief Community Fund: closed window, income wording, monthly review.
update grants set
  amount_note = 'Currently closed — the 2026/27 window ran 1–30 September 2026; next window TBA.',
  eligibility = 'Grassroots community organisations and charities with income of £250,000 or less. Three themes: Basic Needs; Early Childhood Development (to age 8); Safety. Mental-health-led organisations excluded.',
  review_due_at = '2027-01-14',
  last_verified_at = '2026-12-14'
where id = '222d9465-9a4b-435e-9f71-83a90a91aac8';

-- Barclays/Sported Access Grants: sports-for-women-and-girls requirement,
-- unverified "typically spring" removed.
update grants set
  eligibility = 'Not-for-profit clubs and community groups delivering football, cricket or tennis for women and girls, in areas of high deprivation (IMD bands 1–3) or supporting women/girls facing disability or rural isolation. Turnover under £250,000 prioritised; schools excluded. 2026 round closed 27 May 2026; 2027 window TBA.',
  amount_note = 'Three-year programme running 2025–2027. Opens for set application windows rather than year-round; 2027 window TBA.',
  review_due_at = '2026-12-21',
  last_verified_at = '2026-12-14'
where id = '016ee690-0294-432a-b1d7-ed7a1d8b4a9a';

-- Sport England Movement Fund: correct URL, amount note, shorthand removed.
update grants set
  website_url = 'https://www.sportengland.org/funding-and-campaigns/our-funding/movement-fund',
  source_url = 'https://www.sportengland.org/funding-and-campaigns/our-funding/movement-fund',
  amount_note = 'Grant or crowdfunding pledge. Projects up to 12 months; apply at least 12 weeks ahead; decisions in 6–8 weeks.',
  eligibility = 'Community sports clubs, charities and not-for-profits. Grants over £10,000 require Tier 1 governance code compliance.',
  last_verified_at = '2026-12-14'
where id = '4f801583-1120-4dc4-a697-00e0965c08ab';

-- Aviva Communities Fund: stays active/rolling (judgement call) with the
-- 2026-closed / 2027-round note and themes added.
update grants set
  amount_note = amount_note || ' 2026 round closed (fund nearly allocated; match funding to 31 December 2026) — new applications join the 2027 round, reviewed January 2027.',
  eligibility = eligibility || ' Themes include financial wellbeing and climate action.',
  last_verified_at = '2026-12-14'
where id = '0e8639aa-dc0e-49f4-b1fb-e9bd301cf788';

-- Awards for All England: eligibility tidy (cross-reference shorthand out).
update grants set
  eligibility = 'Charities, community groups, schools and parish councils. Only one active Awards for All grant at a time; £20,000 per 12 months cap; two unrelated committee members required; allow 16 weeks for a decision.',
  last_verified_at = '2026-12-14'
where id = 'e30bfab5-7d9d-46c1-960f-6af0cff2988b';

-- Postcode trusts: website_url unified to /apply-for-a-grant pages
-- (judgement call); verified-date bump; review dates unchanged.
update grants set
  website_url = 'https://www.postcodeplacestrust.org.uk/apply-for-a-grant',
  last_verified_at = '2026-12-14'
where id = 'eabe16df-05bc-4f3c-9244-e371943d6e8c';
update grants set
  website_url = 'https://www.postcodesocietytrust.org.uk/apply-for-a-grant',
  last_verified_at = '2026-12-14'
where id = '96c6b5c2-385b-48d8-834c-c229fc96978d';
update grants set
  website_url = 'https://www.postcodetrust.org.uk/apply-for-a-grant',
  last_verified_at = '2026-12-14'
where id = 'f0e84967-e1d5-4ae7-9643-2575b03899e8';
update grants set last_verified_at = '2026-12-14'
where id = '260d2750-5ab9-4859-9ad7-e6589fffa239';
update grants set
  website_url = 'https://www.postcodeneighbourhoodtrust.org.uk/apply-for-a-grant',
  last_verified_at = '2026-12-14'
where id = '1e69c726-784b-4aa6-af49-40a83f3e164a';

-- Lloyds Good Place to Live (watch): amount-note wording refresh.
update grants set
  amount_note = 'Two fixed sizes over four years: £100,000 (4 × £25,000) or £200,000 (4 × £50,000); income under £100,000 restricted to the smaller grant. Watch row — 2026 round closed 9 September 2026, decisions by 18 December 2026; next round TBA.',
  last_verified_at = '2026-12-14'
where id = '1eac6262-f5a1-4f26-9299-f7e4cab81efc';

-- Verified, no substantive change: verified-date bump only.
-- (Catalyser; Grass Pitch Maintenance Fund; HERe for Teams — the drafted
-- contact/eligibility additions had no exact text recorded, so only the
-- verified date moves for those two.)
update grants set last_verified_at = '2026-12-14'
where id in (
  '2a424809-1be3-47ff-b731-1bad91aab903',
  'fca8af5e-40ed-47ee-a1be-365f09912bd5',
  'bb5dc9b1-5d8d-4522-a8a3-258fb0268a83'
);
