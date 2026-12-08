// Pure Discover-directory filtering, kept out of the component so the
// nation/amount/deadline rules are testable without rendering.

export const NATIONS = ['England', 'Scotland', 'Wales', 'Northern Ireland']

export const AMOUNT_BANDS = [
  { key: 'any', label: 'Any amount', min: 0, max: Infinity },
  { key: 'under5k', label: 'Under £5,000', min: 0, max: 5000 },
  { key: '5to25k', label: '£5,000–£25,000', min: 5000, max: 25000 },
  { key: '25to100k', label: '£25,000–£100,000', min: 25000, max: 100000 },
  { key: 'over100k', label: '£100,000+', min: 100000, max: Infinity },
]

export const DEADLINE_FILTERS = [
  { key: 'any', label: 'Any deadline' },
  { key: 'closing30', label: 'Closing in 30 days' },
  { key: 'rolling', label: 'Rolling' },
  { key: 'watch', label: 'Closed — watch' },
]

// A grant covers a nation when its nations list names it or says UK-wide.
// Rows verified before nations were structured have an empty list; treat
// them as UK-wide rather than hiding them.
export function coversNation(grant, nation) {
  if (!nation || nation === 'any') return true
  const nations = grant.nations || []
  if (!nations.length) return true
  return nations.includes('UK') || nations.includes(nation)
}

export function inAmountBand(grant, bandKey) {
  const band = AMOUNT_BANDS.find(b => b.key === bandKey) || AMOUNT_BANDS[0]
  if (band.key === 'any') return true
  const min = grant.amount_min == null ? 0 : Number(grant.amount_min)
  const max = grant.amount_max == null ? Infinity : Number(grant.amount_max)
  return max >= band.min && min <= band.max
}

export function matchesDeadline(grant, key, today = new Date()) {
  if (!key || key === 'any') return true
  if (key === 'watch') return grant.status === 'needs_review'
  if (key === 'rolling') return grant.deadline_type === 'rolling' && grant.status === 'active'
  if (key === 'closing30') {
    if (grant.deadline_type !== 'fixed' || !grant.deadline_date || grant.status !== 'active') return false
    const days = Math.ceil((new Date(grant.deadline_date) - today) / 86400000)
    return days >= 0 && days <= 30
  }
  return true
}

export function filterGrants(grants, { search = '', category = 'all', nation = 'any', band = 'any', deadline = 'any', savedOnly = false, saves = {} } = {}) {
  const q = search.trim().toLowerCase()
  return (grants || []).filter(g => {
    if (g.status === 'archived') return false
    if (category !== 'all' && g.category !== category) return false
    if (savedOnly && !saves[g.id]) return false
    if (!coversNation(g, nation)) return false
    if (!inAmountBand(g, band)) return false
    if (!matchesDeadline(g, deadline)) return false
    if (q && !(`${g.name} ${g.funder_name} ${g.description || ''}`.toLowerCase().includes(q))) return false
    return true
  })
}

// Closing-soon fixed deadlines first, then rolling, then watch rows.
export function sortGrants(grants) {
  const rank = (g) => {
    if (g.status === 'needs_review') return 2
    if (g.deadline_type === 'fixed' && g.deadline_date) return 0
    return 1
  }
  return [...(grants || [])].sort((a, b) => {
    const r = rank(a) - rank(b)
    if (r) return r
    if (rank(a) === 0) return new Date(a.deadline_date) - new Date(b.deadline_date)
    return (a.funder_name || '').localeCompare(b.funder_name || '')
  })
}

export function eligibilityFacts(grant) {
  const facts = []
  if (grant.income_min != null || grant.income_max != null) {
    const fmt = n => `£${Number(n).toLocaleString()}`
    if (grant.income_min != null && grant.income_max != null) facts.push(`For organisations with income ${fmt(grant.income_min)}–${fmt(grant.income_max)}`)
    else if (grant.income_min != null) facts.push(`For organisations with income over ${fmt(grant.income_min)}`)
    else facts.push(`For organisations with income under ${fmt(grant.income_max)}`)
  }
  if (grant.requires_registered_charity === true) facts.push('Registered charities only')
  if (grant.requires_registered_charity === false) facts.push('Open to non-charities too')
  return facts
}
