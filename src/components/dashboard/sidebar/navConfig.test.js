import {
  isItemVisible, visibleItems, HIDEABLE_ITEMS, NAV_SECTIONS, SIDEBAR_BLOCKS, NAV_GROUPS, CREATE_ACTIONS, OFFICE_TABS,
  groupContainingTab,
} from './navConfig'

// An organisation with everything, so only the hidden list is under test.
const ctx = (hiddenItems = []) => ({
  hasModule: () => true,
  isAdmin: true,
  moduleLevel: () => 'edit',
  hiddenItems,
})

const allItems = [...NAV_SECTIONS.flatMap(s => s.items), ...NAV_GROUPS.flatMap(g => g.items)]

describe('switching a sidebar entry off', () => {
  it('omits Mentoring even when every module is enabled', () => {
    expect(visibleItems(allItems, ctx()).map(i => i.id)).not.toContain('mentoring')
  })
  it('hides only the entry that was switched off', () => {
    const shown = visibleItems(allItems, ctx(['calendar']))
    expect(shown.some(i => i.id === 'calendar')).toBe(false)
    expect(shown.length).toBe(allItems.length - 1)
  })

  it('shows everything when nothing is hidden', () => {
    expect(visibleItems(allItems, ctx([])).length).toBe(allItems.length)
    // Undefined is the shape an org row carries before anyone has saved.
    expect(visibleItems(allItems, ctx(undefined)).length).toBe(allItems.length)
  })

  it('is reversible — the entry returns when it is switched back on', () => {
    const off = visibleItems(allItems, ctx(['messaging', 'payments']))
    expect(off.some(i => i.id === 'messaging')).toBe(false)
    const on = visibleItems(allItems, ctx([]))
    expect(on.some(i => i.id === 'messaging')).toBe(true)
  })

  it('ignores an id that no longer matches anything', () => {
    // A tab removed from the product leaves its id behind in saved settings.
    expect(visibleItems(allItems, ctx(['a_tab_that_was_deleted'])).length).toBe(allItems.length)
  })

  it('does not confuse hiding with access', () => {
    // Hidden but entitled, versus entitled but not hidden: different reasons,
    // and only the module one means the org cannot open the screen.
    const item = { id: 'mentoring', moduleKey: 'mentoring' }
    expect(isItemVisible(item, ctx(['mentoring']))).toBe(false)
    expect(isItemVisible(item, { ...ctx([]), hasModule: () => false })).toBe(false)
    expect(isItemVisible(item, ctx([]))).toBe(true)
  })
})

describe('what an organisation is allowed to switch off', () => {
  it('offers every sidebar entry, and Office as its five modules', () => {
    // Office is one row but five switches: hiding the row would take all five
    // away at once, and its modules were individually hideable before it
    // existed.
    const offered = HIDEABLE_ITEMS.flatMap(g => g.items.map(i => i.id))
    const expected = allItems.filter(i => i.id !== 'office').map(i => i.id).concat(OFFICE_TABS.map(t => t.id))
    expect(new Set(offered)).toEqual(new Set(expected))
  })

  it('never offers a way to hide the route back to Settings', () => {
    // Settings and Branding live in ORG_ITEMS, and Home is not in the nav at
    // all. That is what stops an organisation switching off the only screen
    // that could switch anything back on.
    const offered = HIDEABLE_ITEMS.flatMap(g => g.items.map(i => i.id))
    for (const id of ['settings', 'branding', 'home']) {
      expect(offered).not.toContain(id)
    }
  })

  it('keeps its groups in the order the sidebar uses', () => {
    expect(HIDEABLE_ITEMS.map(g => g.group))
      .toEqual([...NAV_SECTIONS.map(s => s.label), ...NAV_GROUPS.map(g => g.label)])
  })
})

describe('the Create menu follows the sidebar', () => {
  // Hiding Forms and leaving "New Form" in the Create menu would be a shortcut
  // into a tab the organisation has just said it does not use.
  const hiddenTabs = (hiddenIds) => {
    // Office's modules are hideable but are not sidebar rows, so they have to
    // be considered here exactly as Dashboard considers them.
    const everything = [...allItems, ...OFFICE_TABS]
    const tabs = new Set(everything.filter(i => hiddenIds.includes(i.id)).map(i => i.tab))
    return CREATE_ACTIONS.filter(a => tabs.has(a.tab)).map(a => a.id)
  }

  it('drops the shortcut for a hidden tab', () => {
    const shown = visibleItems(CREATE_ACTIONS, ctx(hiddenTabs(['forms'])))
    expect(shown.some(a => a.id === 'form')).toBe(false)
  })

  it('leaves the rest of the menu alone', () => {
    const shown = visibleItems(CREATE_ACTIONS, ctx(hiddenTabs(['forms'])))
    expect(shown.length).toBe(CREATE_ACTIONS.length - 1)
    expect(shown.some(a => a.id === 'session')).toBe(true)
  })

  it('changes nothing when the hidden tab has no shortcut', () => {
    // A saved Mentoring visibility setting has no Create action to hide.
    expect(hiddenTabs(['mentoring'])).toEqual([])
    expect(visibleItems(CREATE_ACTIONS, ctx([])).length).toBe(CREATE_ACTIONS.length)
  })
})


describe('Office', () => {
  const officeIds = OFFICE_TABS.map(t => t.id)

  it('holds the desk-work modules and nothing else', () => {
    // HR came back into Office on 8 Oct 2026, when Office became what the
    // middle plan sells (Platform + Office: HR, resource booking, payments).
    // It had been moved out to its own row; the pricing is the reason to undo
    // that, so the sidebar matches what an organisation buys.
    expect(officeIds).toEqual(['forms', 'newsletter', 'hr', 'payments', 'resource_booking', 'templates', 'policies', 'parent_portal'])
  })

  it('opens on Forms, the one with work arriving in it', () => {
    // Office opens on the first module the viewer may use, so the order here
    // decides the landing tab.
    expect(OFFICE_TABS[0].id).toBe('forms')
  })

  it('keeps the unread badge reachable from the sidebar', () => {
    // Forms carried a badge as its own row. Buried a level down it would have
    // gone, so the Office row carries it and so does the Forms tab.
    const office = NAV_SECTIONS.flatMap(s => s.items).find(i => i.id === 'office')
    expect(office.badgeKey).toBe('forms')
    expect(OFFICE_TABS.find(t => t.id === 'forms').badgeKey).toBe('forms')
  })

  it('takes Forms out of Safety', () => {
    const safety = NAV_SECTIONS.find(s => s.label === 'Safety')
    expect(safety.items.map(i => i.id)).not.toContain('forms')
    expect(safety.items.map(i => i.id)).toEqual(['safeguarding', 'risk_assessments', 'medical_alerts'])
  })

  it('takes Newsletter out of People', () => {
    // People is the people themselves now: the young people, the team and the
    // volunteers. Writing to them is a desk job and sits with the other ones.
    const people = NAV_SECTIONS.find(s => s.label === 'People')
    expect(people.items.map(i => i.id)).toEqual(['children', 'team', 'volunteers'])
  })

  it('puts HR in Office, gated on the module and the grant', () => {
    const hr = OFFICE_TABS.find(i => i.id === 'hr')
    expect(NAV_SECTIONS.flatMap(s => s.items).find(i => i.id === 'office').matchTabs).toContain('hr')
    const base = { isAdmin: true, hiddenItems: [] }
    expect(isItemVisible(hr, { ...base, hasModule: () => true, moduleLevel: () => 'edit' })).toBe(true)
    // The organisation has not bought HR.
    expect(isItemVisible(hr, { ...base, hasModule: () => false, moduleLevel: () => 'edit' })).toBe(false)
    // The viewer has not been granted it.
    expect(isItemVisible(hr, { ...base, hasModule: () => true, moduleLevel: () => 'none' })).toBe(false)
    // Staff never see it, however the grants fall.
    expect(isItemVisible(hr, {
      hasModule: () => true, moduleLevel: () => 'edit', hiddenItems: [],
      isAdmin: false, isManager: false,
    })).toBe(false)
  })

  it('shows Team to managers as well as admins, and to nobody else', () => {
    const team = NAV_SECTIONS.find(s => s.label === 'People').items.find(i => i.id === 'team')
    const base = { hasModule: () => true, moduleLevel: () => 'edit', hiddenItems: [] }
    expect(isItemVisible(team, { ...base, isAdmin: true })).toBe(true)
    expect(isItemVisible(team, { ...base, isAdmin: false, isManager: true })).toBe(true)
    expect(isItemVisible(team, { ...base, isAdmin: false, isManager: false })).toBe(false)
  })

  it('gates Newsletter on messaging, the module it is actually part of', () => {
    expect(OFFICE_TABS.find(t => t.id === 'newsletter').moduleKey).toBe('messaging')
  })

  it('takes them out of the sidebar as separate rows', () => {
    const sidebarIds = [
      ...NAV_SECTIONS.flatMap(s => s.items),
      ...NAV_GROUPS.flatMap(g => g.items),
    ].map(i => i.id)
    for (const id of officeIds) expect(sidebarIds).not.toContain(id)
    expect(sidebarIds).toContain('office')
  })

  it('keeps every existing deep link resolving', () => {
    // ?tab=payments and the rest must still land somewhere, so the tab names
    // are unchanged and the Office row claims them all.
    const office = NAV_SECTIONS.flatMap(s => s.items).find(i => i.id === 'office')
    for (const t of OFFICE_TABS) expect(office.matchTabs).toContain(t.tab)
    expect(office.matchTabs).toContain('office')
  })

  it('still offers all five in Settings > Display', () => {
    // Hiding one row would otherwise take all five away at once, and an
    // organisation that switched Payments off before Office existed keeps it.
    const group = HIDEABLE_ITEMS.find(g => g.group === 'Office')
    expect(group.items.map(i => i.id)).toEqual(officeIds)
    expect(HIDEABLE_ITEMS.flatMap(g => g.items.map(i => i.id))).not.toContain('office')
  })

  it('shows an admin every module', () => {
    const ctx = { hasModule: () => true, isAdmin: true, moduleLevel: () => 'edit', hiddenItems: [] }
    expect(visibleItems(OFFICE_TABS, ctx)).toHaveLength(8)
  })

  it('hides the admin-only modules from everyone else', () => {
    const ctx = { hasModule: () => true, isAdmin: false, moduleLevel: () => 'edit', hiddenItems: [] }
    const ids = visibleItems(OFFICE_TABS, ctx).map(i => i.id)
    expect(ids).not.toContain('templates')
    expect(ids).toContain('payments')
  })

  it('drops a module the organisation has not bought', () => {
    const ctx = { hasModule: (k) => k !== 'payments', isAdmin: true, moduleLevel: () => 'edit', hiddenItems: [] }
    expect(visibleItems(OFFICE_TABS, ctx).map(i => i.id)).not.toContain('payments')
  })

  it('drops one the organisation has switched off', () => {
    const ctx = { hasModule: () => true, isAdmin: true, moduleLevel: () => 'edit', hiddenItems: ['templates'] }
    expect(visibleItems(OFFICE_TABS, ctx).map(i => i.id)).not.toContain('templates')
  })

  it('always keeps Policies, which every member reads, unless it is switched off', () => {
    // The row still checks for empty: an organisation can hide Policies too.
    const ctx = { hasModule: () => false, isAdmin: false, moduleLevel: () => 'none', hiddenItems: [] }
    expect(visibleItems(OFFICE_TABS, ctx).map(i => i.id)).toEqual(['policies'])
    expect(visibleItems(OFFICE_TABS, { ...ctx, hiddenItems: ['policies'] })).toHaveLength(0)
  })
})


describe('People navigation', () => {
  const peopleItems = NAV_SECTIONS.find(s => s.id === 'people').items
  it('shows Team and Volunteers on their own, whatever the plan', () => {
    // They used to fold into a "People & HR" row when HR was bought. HR is in
    // Office now, so an organisation on any plan sees the same People section.
    expect(visibleItems(peopleItems, ctx()).map(i => i.id)).toEqual(['children', 'team', 'volunteers'])
    expect(visibleItems(peopleItems, { ...ctx(), hasModule: key => key !== 'hr' }).map(i => i.id)).toEqual(['children', 'team', 'volunteers'])
  })
  it('keeps ordinary staff to the people they work with', () => {
    const staff = visibleItems(peopleItems, { ...ctx(), isAdmin: false, isManager: false })
    expect(staff.map(i => i.id)).toEqual(['children', 'volunteers'])
  })
})

describe('Fundraising navigation', () => {
  const fundraising = allItems.find(i => i.id === 'fundraising')

  it('sits top-level in the Money section, not inside a collapsed group', () => {
    const money = NAV_SECTIONS.find(s => s.id === 'money')
    expect(money.items.map(i => i.id)).toEqual(['fundraising'])
    expect(NAV_GROUPS.flatMap(g => g.items.map(i => i.id))).not.toContain('fundraising')
    expect(groupContainingTab('fundraising')).toBeNull()
  })

  it('keeps the fundraising tab and module gate', () => {
    expect(fundraising).toMatchObject({ label: 'Fundraising', tab: 'fundraising', moduleKey: 'fundraising' })
    expect(isItemVisible(fundraising, ctx())).toBe(true)
    expect(isItemVisible(fundraising, { ...ctx(), hasModule: key => key !== 'fundraising' })).toBe(false)
    expect(isItemVisible(fundraising, { ...ctx(), moduleLevel: key => (key === 'fundraising' ? 'none' : 'edit') })).toBe(false)
  })

  it('is hideable from Settings under Money', () => {
    const money = HIDEABLE_ITEMS.find(g => g.group === 'Money')
    expect(money.items.map(i => i.id)).toEqual(['fundraising'])
  })
})

test('Communication keeps saved group state and gates Broadcast Station with Messaging', () => {
  const group = NAV_GROUPS.find(g => g.id === groupContainingTab('broadcast_station'))
  expect(group.label).toBe('Communication')
  expect(group.id).toBe('operations')
  expect(group.items.map(i => i.id)).toEqual(['messaging', 'broadcast_station', 'messages_log'])
  const station = group.items.find(i => i.id === 'broadcast_station')
  expect(isItemVisible(station, ctx())).toBe(true)
  expect(isItemVisible(station, ctx(['broadcast_station']))).toBe(false)
  expect(isItemVisible(station, { ...ctx(), hasModule: name => name !== 'messaging' })).toBe(false)
  expect(isItemVisible(station, { ...ctx(), moduleLevel: name => name === 'messaging' ? 'none' : 'edit' })).toBe(false)
})

describe('side bar blocks', () => {
  test('show every section exactly once', () => {
    const shown = SIDEBAR_BLOCKS.flatMap(b => b.sections)
    expect([...shown].sort()).toEqual(NAV_SECTIONS.map(s => s.id).sort())
    expect(new Set(shown).size).toBe(shown.length)
  })

  test('have fewer headings than sections, so one-row sections share one', () => {
    expect(SIDEBAR_BLOCKS.length).toBeLessThan(NAV_SECTIONS.length)
  })
})
