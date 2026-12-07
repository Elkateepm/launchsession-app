-- New directory rows verified against funder pages on 2026-12-07:
-- Football Foundation split into scheme rows (the single row is archived),
-- Youth Music Catalyser, five Postcode sister trusts, Lloyds successor
-- watch row. Closed rounds ship as needs_review ("Closed — watch").

update public.grants set status = 'archived', active = false,
  eligibility = coalesce(eligibility, '') || ' Split into scheme rows on 2026-12-07 — see Goalposts, Portable Floodlights, Changing Pavilions and Clubhouses, 3G Pitches, Grass Pitch Maintenance Fund and Lionesses HERe to Play.'
where id = '0fb40bc9-1b25-4deb-af1b-353fbadee2ca';

insert into public.grants
  (name, funder_name, description, category, amount_min, amount_max, amount_note, deadline_type, deadline_date,
   eligibility, website_url, source_url, funding_type, scope, active, status, nations,
   income_min, income_max, requires_registered_charity, last_verified_at, review_due_at)
values
(
  'Goalposts', 'Football Foundation',
  'Funding for new goalposts for grassroots football, bought in pairs from approved suppliers.',
  'sport', null, 25000, 'Pairs only, approved suppliers, two like-for-like quotes. Up to 75% of cost — confirm at application.',
  'rolling', null,
  'Grassroots football must be integral to your offer. Eligible: not-for-profit clubs/voluntary groups, local authorities, County FAs, professional club community organisations, education sites with community access, registered charities, CICs and companies limited by guarantee. Regular organised community football (not ad-hoc play). No tenure requirement for goalposts. One application per season.',
  'https://footballfoundation.org.uk/grant/goalposts', 'https://footballfoundation.org.uk/grant/goalposts',
  'grant', 'national', true, 'active', array['England'], null, null, false, date '2026-12-07', date '2027-01-04'
),
(
  'Portable Floodlights', 'Football Foundation',
  'Portable floodlights so training can run through winter evenings on artificial or natural turf training areas.',
  'sport', null, 25000, 'Up to 75% of cost (25% partnership funding). Decisions normally within 10 working days.',
  'rolling', null,
  'Grassroots football must be integral to your offer. Training areas only — not grass matchplay pitches, not fixed floodlights. Show the area can cope with extra use, secure on-site storage with photo evidence, trained operators aged 18+. Pre-owned lights only from a reputable dealer with a 12-month warranty. One application per season.',
  'https://footballfoundation.org.uk/grant/portable-floodlights', 'https://footballfoundation.org.uk/grant/portable-floodlights',
  'grant', 'national', true, 'active', array['England'], null, null, false, date '2026-12-07', date '2027-01-04'
),
(
  'Changing Pavilions and Clubhouses', 'Football Foundation',
  'Building or improving changing pavilions and clubhouses for grassroots football.',
  'sport', null, null, 'Amount by project — tenure bands run to £100,000. Discuss with your County FA / Foundation Delivery Manager before applying.',
  'rolling', null,
  'Grassroots football must be integral to your offer. Tenure: 5 years for small works up to £25,000; 10 years above that, with community-engagement evidence. Condition survey or photo evidence, specifications/drawings, planning permission where needed, landlord consent. Decisions normally within 4 weeks.',
  'https://footballfoundation.org.uk/grant/changing-pavilions-and-clubhouses', 'https://footballfoundation.org.uk/grant/changing-pavilions-and-clubhouses',
  'grant', 'national', true, 'active', array['England'], null, null, false, date '2026-12-07', date '2027-01-04'
),
(
  '3G Pitches', 'Football Foundation',
  'Major capital funding for 3G artificial grass pitches, prioritised through Local Football Facility Plans.',
  'sport', null, null, 'Amount by project — partnership funding required. Start with your County FA.',
  'rolling', null,
  'Grassroots football must be integral to your offer. Projects are prioritised through the Local Football Facility Plan process with your County FA; Pitch Replacement Fund terms apply. Eligible: not-for-profit clubs/voluntary groups, local authorities, County FAs, professional club community organisations, education sites with community access, registered charities, CICs and companies limited by guarantee.',
  'https://footballfoundation.org.uk/grant/3g-pitch', 'https://footballfoundation.org.uk/grant/3g-pitch',
  'grant', 'national', true, 'active', array['England'], null, null, false, date '2026-12-07', date '2027-01-04'
),
(
  'Grass Pitch Maintenance Fund', 'Football Foundation',
  'Six-year tapered grants toward contractor works and materials that keep grass pitches match-fit.',
  'sport', 384, 3200, 'Per pitch, per year at 100% in years 1–2 (Enhance: 11v11 £3,200, 9v9 £2,560, mini £1,920; Sustain: £960/£640/£384), tapering over six years. Closed at 7 Dec 2026 — reopens spring 2027.',
  'rounds', null,
  'Grassroots clubs, leagues, charities, education sites with community use, and town/parish councils hosting clubs. PitchPower report within the last 12 months, 10-year tenure or landlord agreement, two members to complete GMA Level 1. Not for machinery purchase or routine cutting/line-marking.',
  'https://footballfoundation.org.uk/grant/grass-pitch-maintenance-fund', 'https://footballfoundation.org.uk/grant/grass-pitch-maintenance-fund',
  'grant', 'national', true, 'needs_review', array['England'], null, null, false, date '2026-12-07', date '2027-02-01'
),
(
  'Lionesses HERe to Play: HERe for Facilities', 'Football Foundation',
  'Facility improvements that make football welcoming for women and girls — lighting, signage, cubicle showers, baby-change and breastfeeding spaces, officials changing rooms.',
  'sport', null, 25000, 'Item caps apply within the £25,000 maximum; two quotes per item.',
  'rolling', null,
  'Facility must be used for women and girls football; show how the improvements benefit women and girls. Affiliated clubs need a womens/girls development plan via the County FA and the Equal Game workshop. One application per organisation per 12 months.',
  'https://footballfoundation.org.uk/grant/lionesses-here-to-play/here-for-facilities', 'https://footballfoundation.org.uk/grant/lionesses-here-to-play/here-for-facilities',
  'grant', 'national', true, 'active', array['England'], null, null, false, date '2026-12-07', date '2027-01-04'
),
(
  'Lionesses HERe to Play: HERe for Teams', 'Football Foundation',
  'Start-up funding for new womens, girls and mixed disability teams and recreational programmes (Wildcats, Comets, Squad, Just Play).',
  'sport', 500, 7500, '£500 per recreational programme or £1,500 per new affiliated team; up to five combined. Annual May–September window — closed at 7 Dec 2026, reopens May 2027.',
  'rounds', null,
  'Clubs and organisations starting or expanding womens/girls provision. Clubs must have completed, booked or be waitlisted for The FA Equal Game or Journey to Inclusion workshop. Verified Football Foundation account and site required. Covers facility hire, kit, fees, referees, insurance and courses.',
  'https://footballfoundation.org.uk/grant/lionesses-here-to-play/here-for-teams-apply', 'https://footballfoundation.org.uk/grant/lionesses-here-to-play/here-for-teams-apply',
  'grant', 'national', true, 'needs_review', array['England'], null, null, false, date '2026-12-07', date '2027-04-01'
),
(
  'Catalyser Fund', 'Youth Music',
  'Larger grants for experienced organisations sustaining, scaling or changing music-making for children and young people aged 0–25 facing barriers.',
  'youth', 30001, 150000, 'Maximum £50,000 per project year. Round 7 opens 25 January 2027, closes 8 March 2027; guidance due early January 2027.',
  'rounds', date '2027-03-08',
  'Previous Youth Music grantees only: your organisation must have held an active Youth Music grant at any point since 1 January 2022. Organisations new to Youth Music should use the Trailblazer Fund instead. Single-stage application; partnership working required. Themes: early years; disabled, d/Deaf and neurodivergent young people; youth justice; young people facing barriers; young adults; organisations and workforce.',
  'https://www.youthmusic.org.uk/funding/i-need-funding/catalyser-fund', 'https://www.youthmusic.org.uk/funding/i-need-funding/catalyser-fund',
  'grant', 'national', true, 'needs_review', array['England'], null, null, false, date '2026-12-07', date '2027-01-05'
),
(
  'Community Grants — Scotland', 'People''s Postcode Trust',
  'Flexible, unrestricted three-year funding for charities and community organisations in Scotland.',
  'community', 1000, 50000, 'Up to £50,000 over three years; request capped at 75% of annual income, max 50% in any one year. Three 8-day rounds a year (2026: late Mar, late Jun, late Sep) — 2027 dates published in the new year.',
  'rounds', null,
  'Registered charities/CIOs (OSCR or Charity Commission), asset-locked CICs (Schedule 1/2) and charitable Community Benefit Societies. Income £10,000–£1,000,000, operating 12+ months with signed accounts, 3+ trustees/directors. Apply to the trust covering the postcode where activities take place; one application per organisation per round across all Postcode trusts. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  'https://www.postcodetrust.org.uk/funding-guide/overview', 'https://www.postcodetrust.org.uk/funding-guide/overview',
  'grant', 'national', true, 'needs_review', array['Scotland'], 10000, 1000000, false, date '2026-12-07', date '2027-01-05'
),
(
  'Community Grants — West of England', 'Postcode Local Trust',
  'Flexible, unrestricted three-year funding for charities and community organisations in the West of England.',
  'community', 1000, 50000, 'Up to £50,000 over three years; request capped at 75% of annual income, max 50% in any one year. Three 8-day rounds a year (2026: late Feb, late May, late Aug) — 2027 dates published in the new year. Check your postcode on the trust site.',
  'rounds', null,
  'Registered charities/CIOs, asset-locked CICs (Schedule 1/2) and charitable Community Benefit Societies. Income £10,000–£1,000,000, operating 12+ months with signed accounts, 3+ trustees/directors. Apply to the trust covering the postcode where activities take place; one application per organisation per round across all Postcode trusts. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  'https://www.postcodelocaltrust.org.uk/apply-for-a-grant', 'https://www.postcodelocaltrust.org.uk/apply-for-a-grant',
  'grant', 'national', true, 'needs_review', array['England'], 10000, 1000000, false, date '2026-12-07', date '2027-01-05'
),
(
  'Community Grants — North of England', 'Postcode Neighbourhood Trust',
  'Flexible, unrestricted three-year funding for charities and community organisations in the North of England (North East, North West, Yorkshire and the Humber).',
  'community', 1000, 50000, 'Up to £50,000 over three years; request capped at 75% of annual income, max 50% in any one year. Three 8-day rounds a year (2026: late Mar, late Jun, late Sep) — 2027 dates published in the new year. Check your postcode on the trust site.',
  'rounds', null,
  'Registered charities/CIOs, asset-locked CICs (Schedule 1/2) and charitable Community Benefit Societies. Income £10,000–£1,000,000, operating 12+ months with signed accounts, 3+ trustees/directors. Apply to the trust covering the postcode where activities take place; one application per organisation per round across all Postcode trusts. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  'https://www.postcodeneighbourhoodtrust.org.uk/funding-guide/overview', 'https://www.postcodeneighbourhoodtrust.org.uk/funding-guide/overview',
  'grant', 'national', true, 'needs_review', array['England'], 10000, 1000000, false, date '2026-12-07', date '2027-01-05'
),
(
  'Community Grants — East of England', 'Postcode Places Trust',
  'Flexible, unrestricted three-year funding for charities and community organisations in the East of England.',
  'community', 1000, 50000, 'Up to £50,000 over three years; request capped at 75% of annual income, max 50% in any one year. Three 8-day rounds a year (2026: late Mar, late Jun, late Sep) — 2027 dates published in the new year. Check your postcode on the trust site.',
  'rounds', null,
  'Registered charities/CIOs, asset-locked CICs (Schedule 1/2) and charitable Community Benefit Societies. Income £10,000–£1,000,000, operating 12+ months with signed accounts, 3+ trustees/directors. Apply to the trust covering the postcode where activities take place; one application per organisation per round across all Postcode trusts. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  'https://www.postcodeplacestrust.org.uk/funding-guide/faqs', 'https://www.postcodeplacestrust.org.uk/funding-guide/faqs',
  'grant', 'national', true, 'needs_review', array['England'], 10000, 1000000, false, date '2026-12-07', date '2027-01-05'
),
(
  'Community Grants — South of England', 'Postcode Society Trust',
  'Flexible, unrestricted three-year funding for charities and community organisations in the South of England.',
  'community', 1000, 50000, 'Up to £50,000 over three years; request capped at 75% of annual income, max 50% in any one year. Three 8-day rounds a year (2026: late Feb, late May, late Aug) — 2027 dates published in the new year. Check your postcode on the trust site.',
  'rounds', null,
  'Registered charities/CIOs, asset-locked CICs (Schedule 1/2) and charitable Community Benefit Societies. Income £10,000–£1,000,000, operating 12+ months with signed accounts, 3+ trustees/directors. Apply to the trust covering the postcode where activities take place; one application per organisation per round across all Postcode trusts. Themes: preventing/reducing poverty, improving mental health, enabling arts participation, supporting marginalised groups.',
  'https://www.postcodesocietytrust.org.uk/funding-guide/faqs', 'https://www.postcodesocietytrust.org.uk/funding-guide/faqs',
  'grant', 'national', true, 'needs_review', array['England'], 10000, 1000000, false, date '2026-12-07', date '2027-01-05'
),
(
  'Good Place to Live: New Beginnings Fund (watch)', 'Lloyds Bank Foundation for England and Wales',
  'Unrestricted four-year grants preventing homelessness at turning points — leaving prison, leaving care, leaving an abusive relationship, or securing the right to remain after asylum. The 2026 round closed 9 September 2026; further community rounds will follow with no dates published yet.',
  'community', 100000, 200000, 'Two fixed sizes over four years: £100,000 (4 × £25,000) or £200,000 (4 × £50,000); income under £100,000 restricted to the smaller grant. Watch row — no open round at 7 Dec 2026.',
  'rounds', null,
  'Charities/CIOs and CICs in England and Wales, income £25,000–£2,000,000, 1+ year operating with accounts, 3+ unrelated trustees/directors, safeguarding lead and public liability insurance. Must have supported people at risk of homelessness for 1+ year. Future-round criteria unpublished — checked monthly.',
  'https://www.lloydsbankfoundation.org.uk/funding/good-place-to-live-new-beginnings', 'https://www.lloydsbankfoundation.org.uk/funding/good-place-to-live-new-beginnings',
  'grant', 'national', true, 'needs_review', array['England','Wales'], 25000, 2000000, false, date '2026-12-07', date '2027-01-07'
);
