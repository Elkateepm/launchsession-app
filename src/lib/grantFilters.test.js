import { coversNation, filterGrants, inAmountBand, matchesDeadline, sortGrants, eligibilityFacts } from './grantFilters'

const grants = [
  { id: '1', name: 'England Sport Fund', funder_name: 'A', category: 'sport', nations: ['England'], amount_min: 300, amount_max: 20000, deadline_type: 'rolling', status: 'active', description: '' },
  { id: '2', name: 'UK Youth Fund', funder_name: 'B', category: 'youth', nations: ['UK'], amount_min: 10000, amount_max: 100000, deadline_type: 'rounds', status: 'needs_review', description: '' },
  { id: '3', name: 'Closing Soon', funder_name: 'C', category: 'community', nations: ['Scotland', 'Wales'], amount_min: 2500, amount_max: 5000, deadline_type: 'fixed', deadline_date: '2026-12-18', status: 'active', description: '' },
  { id: '4', name: 'Archived One', funder_name: 'D', category: 'general', nations: [], amount_min: null, amount_max: null, deadline_type: 'rolling', status: 'archived', description: '' },
]

test('nation filter honours UK-wide and per-nation lists', () => {
  expect(coversNation(grants[0], 'Scotland')).toBe(false)
  expect(coversNation(grants[1], 'Scotland')).toBe(true)
  expect(coversNation(grants[2], 'Wales')).toBe(true)
  expect(coversNation(grants[3], 'England')).toBe(true)
})

test('amount bands overlap grant ranges', () => {
  expect(inAmountBand(grants[0], 'under5k')).toBe(true)
  expect(inAmountBand(grants[0], '25to100k')).toBe(false)
  expect(inAmountBand(grants[1], 'over100k')).toBe(true)
})

test('deadline filters split rolling, closing and watch rows', () => {
  const today = new Date('2026-12-07')
  expect(matchesDeadline(grants[0], 'rolling', today)).toBe(true)
  expect(matchesDeadline(grants[2], 'closing30', today)).toBe(true)
  expect(matchesDeadline(grants[1], 'watch', today)).toBe(true)
  expect(matchesDeadline(grants[1], 'rolling', today)).toBe(false)
})

test('archived rows never surface and sorting puts closing deadlines first', () => {
  const out = sortGrants(filterGrants(grants, {}))
  expect(out.map(g => g.id)).toEqual(['3', '1', '2'])
  expect(filterGrants(grants, { nation: 'Scotland' }).map(g => g.id)).toEqual(['2', '3'])
})

test('eligibility facts render income bands and charity rules', () => {
  expect(eligibilityFacts({ income_min: 25000, income_max: 500000, requires_registered_charity: true }))
    .toEqual(['For organisations with income £25,000–£500,000', 'Registered charities only'])
  expect(eligibilityFacts({})).toEqual([])
})
