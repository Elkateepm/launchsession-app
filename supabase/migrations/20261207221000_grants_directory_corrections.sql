-- Approved directory corrections (Moe, 7 December 2026) from
-- grants-corrections-approved-2026-12-07.json. Verified 2026-12-07;
-- needs_review rows are closed rounds on watch, archived rows leave Discover.

-- Angus Irvine Playing Fields Fund
update public.grants set deadline_type = 'fixed', deadline_date = '2026-12-18', requires_registered_charity = null, nations = array['England'], eligibility = case when coalesce(eligibility,'') = '' then 'Top-20% IMD test + Changing Places qualifier; ''the West Midlands''; remove quarterly-committee line' else eligibility || ' ' || 'Top-20% IMD test + Changing Places qualifier; ''the West Midlands''; remove quarterly-committee line' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = 'b82fa851-daa2-4df6-af35-adc0bc86f184';

-- Awards for All England
update public.grants set deadline_type = 'rolling', requires_registered_charity = false, nations = array['England'], eligibility = case when coalesce(eligibility,'') = '' then '16-week lead/decision; £20k per 12 months cap; 2 unrelated committee members; cross-reference Awards for All England – Environment' else eligibility || ' ' || '16-week lead/decision; £20k per 12 months cap; 2 unrelated committee members; cross-reference Awards for All England – Environment' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = 'e30bfab5-7d9d-46c1-960f-6af0cff2988b';

-- Aviva Communities Fund
update public.grants set deadline_type = 'rolling', income_max = 1000000, nations = array['UK'], website_url = 'https://communitiesfund.avivafoundation.org.uk/', eligibility = case when coalesce(eligibility,'') = '' then 'Legal-form whitelist (Charity/CIO/CIC/CLG); first-pledge-only match; six-week match window; 2027 round queue' else eligibility || ' ' || 'Legal-form whitelist (Charity/CIO/CIC/CLG); first-pledge-only match; six-week match window; 2027 round queue' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '0e8639aa-dc0e-49f4-b1fb-e9bd301cf788';

-- Ernest Cook Communities Grant
update public.grants set deadline_type = 'rounds', deadline_date = null, requires_registered_charity = false, nations = array['England'], eligibility = case when coalesce(eligibility,'') = '' then 'Postcodes CA & LA5–LA23, GL, SN, BS; governance tests; spend within 1 year' else eligibility || ' ' || 'Postcodes CA & LA5–LA23, GL, SN, BS; governance tests; spend within 1 year' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = '344f738f-f771-4a02-b50b-7e0fc5739741';

-- Greggs Community Action Fund
update public.grants set deadline_type = 'rounds', deadline_date = null, income_min = 25000, income_max = 1000000, requires_registered_charity = false, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then 'Core funding; listed-locations-only per round; reserves/board/safeguarding tests; exclusions (uniformed, sports clubs, schools, national branches); ~10-week decisions' else eligibility || ' ' || 'Core funding; listed-locations-only per round; reserves/board/safeguarding tests; exclusions (uniformed, sports clubs, schools, national branches); ~10-week decisions' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = 'b01481e5-1fea-4760-9135-bb72671a6fd8';

-- Community Fund (Comic Relief)
update public.grants set name = 'Community Fund', deadline_type = 'rounds', deadline_date = null, amount_max = 5000, income_max = 250000, requires_registered_charity = false, nations = array['England'], website_url = 'https://www.groundwork.org.uk/comic-relief/', eligibility = case when coalesce(eligibility,'') = '' then 'Three themes: Basic Needs; Early Childhood Development (to age 8); Safety. Mental-health-led excluded. September window' else eligibility || ' ' || 'Three themes: Basic Needs; Early Childhood Development (to age 8); Safety. Mental-health-led excluded. September window' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = '222d9465-9a4b-435e-9f71-83a90a91aac8';

-- Postcode Community Trust Community Grants
update public.grants set deadline_type = 'rounds', deadline_date = null, amount_min = 1000, amount_max = 50000, income_min = 10000, income_max = 1000000, requires_registered_charity = true, nations = array['Wales'], website_url = 'https://www.postcodecommunitytrust.org.uk/apply-for-a-grant', eligibility = case when coalesce(eligibility,'') = '' then 'Multi-year unrestricted; max 75% of annual income, max 50% in any year; registered charities / asset-locked CICs / community benefit societies; themes: poverty, specific mental health, arts participation, marginalised groups' else eligibility || ' ' || 'Multi-year unrestricted; max 75% of annual income, max 50% in any year; registered charities / asset-locked CICs / community benefit societies; themes: poverty, specific mental health, arts participation, marginalised groups' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = '1000d37a-b3e5-49bf-aaa0-7095d12465d7';

-- Barclays Community Sport Fund — Access Grants
update public.grants set deadline_type = 'rounds', deadline_date = null, requires_registered_charity = false, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then '2026 closed 27 May 2026; 2027 TBA; <£250k turnover prioritised; schools excluded' else eligibility || ' ' || '2026 closed 27 May 2026; 2027 TBA; <£250k turnover prioritised; schools excluded' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = '016ee690-0294-432a-b1d7-ed7a1d8b4a9a';

-- Youth Music Trailblazer Fund
update public.grants set name = 'Trailblazer Fund', deadline_type = 'fixed', deadline_date = '2027-07-19', requires_registered_charity = false, nations = array['England'], website_url = 'https://www.youthmusic.org.uk/funding/i-need-funding/trailblazer-fund', eligibility = case when coalesce(eligibility,'') = '' then 'Ages 0–25 facing barriers; six themes; newer orgs capped £15k; 10% match (≥5% cash); capital ≤20%' else eligibility || ' ' || 'Ages 0–25 facing barriers; six themes; newer orgs capped £15k; 10% match (≥5% cash); capital ≤20%' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '434d9143-ae3c-4548-b3a6-66913f233603';

-- Wolfson Foundation Secondary Schools
update public.grants set deadline_type = 'rounds', deadline_date = null, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then 'Schools only flag; £25k minimum project cost; match tiers; next round details spring 2027' else eligibility || ' ' || 'Schools only flag; £25k minimum project cost; match tiers; next round details spring 2027' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = 'a1958b4f-f2ea-47d7-998a-a06593c47ca8';

-- Peter Cruddas Foundation
update public.grants set status = 'archived', active = false, last_verified_at = date '2026-12-07', review_due_at = null where id = '9b53fadf-2b29-4024-b68b-f322c5d7fb6c';

-- Football Foundation Grassroots Facility Grants
update public.grants set deadline_type = 'rolling', amount_min = 500, amount_max = 50000, nations = array['England'], eligibility = case when coalesce(eligibility,'') = '' then 'Per-scheme caps + 75% rule; CICs/CLGs/LAs eligible; tenure requirements; closed sub-schemes noted' else eligibility || ' ' || 'Per-scheme caps + 75% rule; CICs/CLGs/LAs eligible; tenure requirements; closed sub-schemes noted' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '0fb40bc9-1b25-4deb-af1b-353fbadee2ca';

-- Esmée Fairbairn Main Fund
update public.grants set deadline_type = 'rolling', income_min = 100000, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then '£30k hard minimum; 3–5 year terms; non-charities eligible; remove ''median £150k'' (not funder-stated)' else eligibility || ' ' || '£30k hard minimum; 3–5 year terms; non-charities eligible; remove ''median £150k'' (not funder-stated)' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '48bf1cb5-4582-446c-ba48-692c8c1a75be';

-- BBC Children in Need Project and Core Grants
update public.grants set deadline_type = 'rolling', nations = array['UK','Isle of Man','Channel Islands'], eligibility = case when coalesce(eligibility,'') = '' then '£15k registration threshold; Core £1m / Project £2m income caps; £15,001 CSE/CCE/SYV floor; stream names' else eligibility || ' ' || '£15k registration threshold; Core £1m / Project £2m income caps; £15,001 CSE/CCE/SYV floor; stream names' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = 'd55c2087-78ac-453a-bb2c-c931ebb60ae1';

-- Garfield Weston Regular Grants
update public.grants set deadline_type = 'rolling', requires_registered_charity = true, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then 'Under £100,000; sizing rules; Major ≥£1m project-cost rule; 4–6 month decisions; website_url to how-to-apply page' else eligibility || ' ' || 'Under £100,000; sizing rules; Major ≥£1m project-cost rule; 4–6 month decisions; website_url to how-to-apply page' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = 'fed3a4b1-1b00-466b-8671-c33f92702f71';

-- Sport England Movement Fund
update public.grants set name = 'Movement Fund', deadline_type = 'rolling', nations = array['England'], eligibility = case when coalesce(eligibility,'') = '' then 'Grant-or-pledge; ≥12-week lead; priority groups; website_url to Movement Fund page' else eligibility || ' ' || 'Grant-or-pledge; ≥12-week lead; priority groups; website_url to Movement Fund page' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '4f801583-1120-4dc4-a697-00e0965c08ab';

-- King Charles III Charitable Fund Small Grants
update public.grants set deadline_type = 'rounds', deadline_date = null, income_min = 25000, income_max = 500000, nations = array['UK'], eligibility = case when coalesce(eligibility,'') = '' then 'Income £25k–£500k; project cap £50k; themed windows; next window Feb 2027' else eligibility || ' ' || 'Income £25k–£500k; project cap £50k; themed windows; next window Feb 2027' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = 'cb97ed4f-65c3-451a-be1b-9a9c87cb0edf';

-- Lloyds Bank Foundation Specialist Small Charities
update public.grants set status = 'archived', active = false, last_verified_at = date '2026-12-07', review_due_at = null where id = 'febd63df-e880-4f24-ab43-1ec1950a8ca8';

-- Tesco Fruit & Veg Grants
update public.grants set name = 'Tesco Fruit & Veg Grants', deadline_type = 'rolling', requires_registered_charity = false, nations = array['UK'], website_url = 'https://www.tescoplc.com/fruit-and-veg-grants', eligibility = case when coalesce(eligibility,'') = '' then 'Healthy-food/fruit-and-veg theme required; 4-monthly votes; £500/£1,000/£1,500 by vote' else eligibility || ' ' || 'Healthy-food/fruit-and-veg theme required; 4-monthly votes; £500/£1,000/£1,500 by vote' end, status = 'active', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2027-01-04' where id = '7db7c08b-20ab-410c-9b06-5c64bc31c2dd';

-- UK Youth Fund
update public.grants set deadline_type = 'rounds', deadline_date = null, income_max = 500000, requires_registered_charity = false, nations = array['UK'], website_url = 'https://www.ukyouth.org/what-we-do/the-uk-youth-fund/', eligibility = case when coalesce(eligibility,'') = '' then '≥70% beneficiaries aged 8–25; ≥2 years operating; top-3 IMD decile areas; schools excluded; monthly recheck for next round' else eligibility || ' ' || '≥70% beneficiaries aged 8–25; ≥2 years operating; top-3 IMD decile areas; schools excluded; monthly recheck for next round' end, status = 'needs_review', active = true, last_verified_at = date '2026-12-07', review_due_at = date '2026-12-14' where id = 'd8ef393f-e3bb-4d58-bf84-8d7bb7832c18';

update public.grants set source_url = website_url where source_url is null;
