import {
  MAX_PINS, searchSections, defaultPins, resolvePins, togglePin,
  needsYou, sheetBrand, areaSubLine,
} from './moreSheetModel'
import { moreSections, totalBadges } from './mobileNav'

// An organisation with everything switched on, so each test varies only
// the one thing it is about.
const ctx = (over = {}) => ({
  hasModule: () => true,
  isAdmin: true,
  isManager: true,
  moduleLevel: () => 'edit',
  hiddenItems: [],
  ...over,
})

const sections = (over = {}) => moreSections(ctx(over), {
  exclude: ['planner', 'registers'],
  officeTabCount: 3,
})
const ids = secs => secs.flatMap(s => s.items.map(i => i.id))

describe('search', () => {
  it('finds Broadcast Station by route and respects messaging permissions', () => {
    expect(ids(searchSections(sections(), 'whatsapp').sections)).toContain('broadcast_station')
    const restricted = sections({ moduleLevel: k => k === 'messaging' ? 'none' : 'edit' })
    expect(ids(searchSections(restricted, 'whatsapp').sections)).not.toContain('broadcast_station')
  })
  it('finds Fundraising by "gift aid", the words people actually type', () => {
    const { sections: found, count } = searchSections(sections(), 'gift aid')
    expect(ids(found)).toContain('fundraising')
    expect(count).toBeGreaterThan(0)
  })

  it('finds areas by synonym: rota, injury, qr, money', () => {
    expect(ids(searchSections(sections(), 'rota').sections)).toContain('volunteers')
    expect(ids(searchSections(sections(), 'injury').sections)).toContain('accident_book')
    expect(ids(searchSections(sections(), 'qr').sections)).toContain('signup_qr')
    expect(ids(searchSections(sections(), 'money').sections)).toContain('fundraising')
    expect(ids(searchSections(sections(), 'policies').sections)).toContain('office')
    expect(ids(searchSections(sections(), 'broadcast').sections)).toContain('messaging')
  })

  it('requires every word to match', () => {
    expect(searchSections(sections(), 'gift rota').count).toBe(0)
  })

  it('drops empty groups and reports the match count', () => {
    const { sections: found, count } = searchSections(sections(), 'calendar')
    expect(found.every(s => s.items.length > 0)).toBe(true)
    expect(count).toBe(ids(found).length)
  })

  it('never surfaces an area this viewer cannot open', () => {
    // Staff: settings/branding/today are admin-only, team is manager-only.
    const staff = sections({ isAdmin: false, isManager: false })
    expect(ids(searchSections(staff, 'settings').sections)).not.toContain('settings')
    expect(ids(searchSections(staff, 'billing').sections)).not.toContain('settings')
    expect(ids(searchSections(staff, 'staff accounts').sections)).not.toContain('team')
  })

  it('returns everything untouched for an empty search', () => {
    const all = sections()
    expect(searchSections(all, '  ').sections).toBe(all)
  })
})

describe('pins', () => {
  it('defaults to four areas this viewer can open', () => {
    const pins = defaultPins(sections())
    expect(pins).toHaveLength(MAX_PINS)
    pins.forEach(id => expect(ids(sections())).toContain(id))
  })

  it('defaults never include an area hidden from this role', () => {
    const staff = sections({ isAdmin: false, isManager: false })
    defaultPins(staff).forEach(id => expect(ids(staff)).toContain(id))
  })

  it('respects a saved list, including choosing none', () => {
    expect(resolvePins(['volunteers', 'calendar'], sections())).toEqual(['volunteers', 'calendar'])
    expect(resolvePins([], sections())).toEqual([])
  })

  it('falls back to defaults when never chosen', () => {
    expect(resolvePins(null, sections())).toEqual(defaultPins(sections()))
    expect(resolvePins(undefined, sections())).toEqual(defaultPins(sections()))
  })

  it('drops pins for areas the viewer can no longer open', () => {
    // Pinned as a manager, now staff: Team must not stay as a dead end.
    const staff = sections({ isAdmin: false, isManager: false })
    expect(resolvePins(['team', 'volunteers'], staff)).toEqual(['volunteers'])
    // Module switched off since pinning.
    const noFundraising = sections({ hasModule: k => k !== 'fundraising' })
    expect(resolvePins(['fundraising', 'calendar'], noFundraising)).toEqual(['calendar'])
  })

  it('caps at four and says when a pin was refused', () => {
    const four = ['calendar', 'children', 'volunteers', 'fundraising']
    const refused = togglePin(four, 'safeguarding')
    expect(refused).toEqual({ pins: four, changed: false, full: true })
    expect(togglePin(four.slice(0, 3), 'safeguarding').pins).toHaveLength(4)
    expect(togglePin(four, 'calendar').pins).toEqual(four.slice(1))
  })
})

describe('Needs you', () => {
  it('totals only the job rows, from the same counts that badge the bar', () => {
    const secs = sections()
    const badges = { forms: 2, volunteers: 3 }
    const strip = needsYou({ attention: 1, registerJobs: 2, badges, liveCount: 4, sections: secs })
    // 1 attention (Home badge) + 2 register jobs (Registers badge)
    // + the More roll-up (forms + volunteers, the More badge).
    expect(strip.total).toBe(1 + 2 + totalBadges(secs, badges))
    expect(strip.jobs.map(j => j.id)).toEqual(['attention', 'registers', 'volunteers', 'office'])
  })

  it('keeps live state green and out of the total', () => {
    const strip = needsYou({ liveCount: 10, sections: sections() })
    expect(strip.total).toBe(0)
    expect(strip.jobs).toEqual([])
    expect(strip.live.title).toContain('10')
  })

  it('collapses to nothing when there is nothing', () => {
    const strip = needsYou({ sections: sections() })
    expect(strip).toEqual({ jobs: [], live: null, total: 0 })
  })

  it('never lists a job behind an area this viewer cannot open', () => {
    const noVolunteers = sections({ hasModule: k => k !== 'volunteers' })
    const strip = needsYou({ badges: { volunteers: 5, forms: 1 }, sections: noVolunteers })
    expect(strip.jobs.map(j => j.id)).toEqual(['office'])
    expect(strip.total).toBe(1)
  })
})

describe('org branding', () => {
  it('falls back to slate when the organisation has set no colour', () => {
    expect(sheetBrand({ name: 'New Org' }).branded).toBe(false)
    expect(sheetBrand(null).base).toBe('#1E293B')
    expect(sheetBrand({ primary_color: 'not-a-colour' }).branded).toBe(false)
  })

  it('carries the org colour, deepened until white text holds on it', () => {
    const brand = sheetBrand({ primary_color: '#FDE68A' }) // pale yellow
    expect(brand.branded).toBe(true)
    expect(brand.primary).toBe('#FDE68A')
    expect(brand.base).not.toBe('#FDE68A')
  })
})

describe('row sub-lines', () => {
  it('prefers real live state over the hint', () => {
    const item = { id: 'fundraising' }
    expect(areaSubLine(item, { stateLines: { fundraising: '£10.00 Gift Aid ready to reclaim' } }))
      .toBe('£10.00 Gift Aid ready to reclaim')
    expect(areaSubLine(item, {})).toContain('Gift Aid')
  })

  it("uses the organisation's own words", () => {
    expect(areaSubLine({ id: 'children' }, { terms: { People: 'Players' } }))
      .toContain('Players')
  })
})

describe('destinations preserved', () => {
  it('every area the old sheet reached is still in the sheet', () => {
    const tabs = sections().flatMap(s => s.items.map(i => i.tab))
    expect(tabs).toEqual(expect.arrayContaining([
      'today', 'calendar', 'projects_list', 'children', 'team', 'volunteers',
      'office', 'fundraising', 'safeguarding', 'risk_assessments',
      'medical_alerts', 'reports', 'impact_outcomes', 'messaging',
      'broadcast_station', 'messages_log', 'settings', 'branding', 'help',
    ]))
    // The accident book keeps its own row, opening the hub injuries view.
    const book = sections().flatMap(s => s.items).find(i => i.id === 'accident_book')
    expect(book).toMatchObject({ tab: 'safeguarding', subTab: 'injuries' })
    // Sign-up QR is an action row opening the existing QR sheet.
    const qr = sections().flatMap(s => s.items).find(i => i.id === 'signup_qr')
    expect(qr).toMatchObject({ action: 'qr' })
  })
})
