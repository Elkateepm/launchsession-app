import {
  addDays, buildWeek, countdownLabel, daySubLabel, defaultSelection,
  familyMessage, friendlyTime, planOverview, prepChecklist, quietSuggestions,
  sessionMode, weekChips,
} from './weekHubModel'

const terms = { session: 'session', sessions: 'sessions', Session: 'Session', people: 'young people' }
// Saturday 12 Dec 2026, 10:00 London.
const now = new Date('2026-12-12T10:00:00Z')
const tue = { id: 'tue', title: 'After-School Football', session_date: '2026-12-15', start_time: '16:00', end_time: '17:30', location: 'Fulham Hub', status: 'published', session_type: 'activity' }
const fri = { id: 'fri', title: 'Friday Youth Night', session_date: '2026-12-18', start_time: '17:30', end_time: '19:30', location: 'Fulham Hub', status: 'published', session_type: 'activity' }
const staff = [{ id: 't1', session_id: 'fri', user_id: 'me' }, { id: 't2', session_id: 'tue', user_id: 'u2' }]
const names = { me: 'Mohammed', u2: 'Priya' }

describe('buildWeek day grouping', () => {
  test('seven days from today, sessions on their start day, quiet days flagged', () => {
    const week = buildWeek([tue, fri], [], staff, [], { now, currentUserId: 'me', staffNames: names, terms })
    expect(week.days).toHaveLength(7)
    expect(week.days[0]).toMatchObject({ date: '2026-12-12', isToday: true, quiet: true })
    expect(week.days[3].sessions.map(s => s.id)).toEqual(['tue'])
    expect(week.days[6].sessions.map(s => s.id)).toEqual(['fri'])
    expect(week.next.id).toBe('tue')
    expect(week.mine.map(s => s.id)).toEqual(['fri'])
    expect(week.days[6].sessions[0]).toMatchObject({ youreOnIt: true, staffNames: ['Mohammed'] })
  })

  test("you're-on-it matches assigned staff, volunteer rows and the lead — and nobody else", () => {
    const asStaff = buildWeek([fri], [], staff, [], { now, currentUserId: 'me', terms })
    expect(asStaff.days[6].sessions[0].youreOnIt).toBe(true)
    const asVolunteer = buildWeek([fri], [], [{ id: 'v1', session_id: 'fri', volunteer_id: 'me' }], [], { now, currentUserId: 'me', terms })
    expect(asVolunteer.days[6].sessions[0].youreOnIt).toBe(true)
    const asLead = buildWeek([{ ...fri, lead_staff_id: 'me' }], [], [], [], { now, currentUserId: 'me', terms })
    expect(asLead.days[6].sessions[0].youreOnIt).toBe(true)
    const someoneElse = buildWeek([fri], [], staff, [], { now, currentUserId: 'u2', terms })
    expect(someoneElse.days[6].sessions[0].youreOnIt).toBe(false)
    const signedOut = buildWeek([fri], [], staff, [], { now, currentUserId: null, terms })
    expect(signedOut.days[6].sessions[0].youreOnIt).toBe(false)
  })

  test('cancelled sessions vanish and a running trip also sits on today', () => {
    const trip = { id: 'trip', title: 'Residential', session_date: '2026-12-11', end_date: '2026-12-13', start_time: '09:00', end_time: '17:00', session_type: 'residential', status: 'published' }
    const week = buildWeek([{ ...tue, id: 'gone', cancelled_at: 'now' }, trip], [], [], [], { now, terms })
    expect(week.sessions.map(s => s.id)).toEqual(['trip'])
    expect(week.days[0].sessions.map(s => s.id)).toEqual(['trip'])
    expect(week.days[0].sessions[0].mode).toBe('during')
  })

  test('default selection opens on the next session when today is quiet', () => {
    const week = buildWeek([tue, fri], [], staff, [], { now, terms })
    expect(defaultSelection(week)).toEqual({ date: '2026-12-15', sessionId: 'tue' })
    const live = { ...tue, id: 'live', session_date: '2026-12-12', start_time: '09:00', end_time: '11:00' }
    const week2 = buildWeek([live, tue], [], [], [], { now, terms })
    expect(defaultSelection(week2)).toEqual({ date: '2026-12-12', sessionId: 'live' })
  })
})

describe('sessionMode and countdown', () => {
  test('before, during and after follow the session clock', () => {
    expect(sessionMode(tue, now)).toBe('before')
    expect(sessionMode({ ...tue, session_date: '2026-12-12', start_time: '09:00', end_time: '11:00' }, now)).toBe('during')
    expect(sessionMode({ ...tue, session_date: '2026-12-12', start_time: '07:00', end_time: '08:00' }, now)).toBe('after')
    expect(sessionMode({ ...tue, closed_at: '2026-12-12T09:00:00Z' }, now)).toBe('after')
  })

  test('countdown speaks plainly', () => {
    expect(countdownLabel(tue, now)).toBe('In 3 days — plenty of time to get ready')
    expect(countdownLabel({ ...tue, session_date: '2026-12-13' }, now)).toBe('Tomorrow — nearly there')
    expect(countdownLabel({ ...tue, session_date: '2026-12-12', start_time: '10:25', end_time: '12:00' }, now)).toBe('Starts in 25 minutes')
    expect(countdownLabel({ ...tue, session_date: '2026-12-12', start_time: '09:00', end_time: '11:00' }, now)).toBe('On now')
  })

  test('friendlyTime reads like a person', () => {
    expect(friendlyTime('16:00')).toBe('4pm')
    expect(friendlyTime('15:45')).toBe('3:45pm')
    expect(friendlyTime('09:30')).toBe('9:30am')
    expect(friendlyTime(null)).toBeNull()
  })
})

describe('prepChecklist derivation', () => {
  const led = { ...tue, lead_staff_id: 'u2' }
  const attendance = [{ id: 'a1', session_id: 'tue', status: 'expected' }, { id: 'a2', session_id: 'tue', status: 'expected' }]
  const broadcasts = [{ id: 'b1', session_id: 'tue', status: 'sent', emailed_count: 24, sent_at: '2026-12-11T18:00:00Z' }]

  test('real signals tick themselves; only kit is manual', () => {
    const list = prepChecklist(led, { attendance, staff, broadcasts, staffNames: names, terms })
    const byKey = Object.fromEntries(list.items.map(i => [i.key, i]))
    expect(byKey.team).toMatchObject({ state: 'done' })
    expect(byKey.team.detail).toContain('Priya')
    expect(byKey.families).toMatchObject({ state: 'done' })
    expect(byKey.families.detail).toContain('24 emailed')
    expect(byKey.expected).toMatchObject({ state: 'done' })
    expect(byKey.kit).toMatchObject({ state: 'todo', manual: true })
    expect(list).toMatchObject({ done: 3, total: 4, ready: false, label: '3 of 4 prep steps done' })
  })

  test('a stored kit tick completes the list; venue tick appears only when required', () => {
    const list = prepChecklist({ ...led, prep_ticks: { kit: true } }, { attendance, staff, broadcasts, staffNames: names, terms })
    expect(list.ready).toBe(true)
    expect(list.label).toBe('All ready. See you there')
    const withVenue = prepChecklist({ ...tue, venue_confirmation_required: true }, { attendance, staff, broadcasts, terms })
    expect(withVenue.items.map(i => i.key)).toContain('venue')
    expect(withVenue.total).toBe(5)
  })

  test('missing data is unknown, never a false todo or a false all-clear', () => {
    const list = prepChecklist(tue, { attendance: null, staff: null, broadcasts: null, terms })
    expect(list.items.filter(i => i.state === 'unknown')).toHaveLength(3)
    expect(list.total).toBe(1) // only the manual kit tick can be judged
    const empty = prepChecklist(tue, { attendance: [], staff: [], broadcasts: [], terms })
    expect(empty.label).toBe('Not started yet — tap to get ready')
  })

  test('min_staff shortfall stays todo with the count', () => {
    const list = prepChecklist({ ...led, min_staff: 3 }, { attendance, staff, broadcasts, terms })
    expect(list.items.find(i => i.key === 'team')).toMatchObject({ state: 'todo' })
    expect(list.items.find(i => i.key === 'team').detail).toContain('1 of 3')
  })
})

describe('familyMessage and planOverview', () => {
  test('message is written from real details', () => {
    const msg = familyMessage(tue, { orgName: 'Solidarity Sports', now })
    expect(msg).toContain('After-School Football is on Tuesday 15 December at 4pm at Fulham Hub')
    expect(msg).not.toMatch(/\b(\w+) \1\b/i)
    expect(msg).toContain('— Solidarity Sports')
    const tomorrow = familyMessage({ ...tue, session_date: '2026-12-13' }, { now })
    expect(tomorrow).toContain('tomorrow (Sunday)')
    const bare = familyMessage({ ...tue, location: null, start_time: null }, { now })
    expect(bare).toContain('confirm the venue shortly')
    expect(bare).toContain('confirm the start time shortly')
  })

  test('the running order preserves activity order, spare time and combined equipment', () => {
    const plan = [
      { id: '1', kind: 'warmup', title: 'Warm-up game', minutes: 10 },
      { id: '2', kind: 'game', title: 'Small-sided matches', minutes: 40, equipment: ['Balls', 'Bibs'] },
      { id: '3', kind: 'cooldown', title: 'Shout-outs', minutes: 10, equipment: ['Balls'] },
    ]
    const { blocks, timing, kit } = planOverview({ ...tue, plan })
    expect(blocks.map(b => b.start)).toEqual(['16:00', '16:10', '16:50'])
    expect(blocks[0].title).toBe('Warm-up game')
    expect(kit.map(k => k.item)).toEqual(['Balls', 'Bibs'])
    expect(kit[0].uses).toEqual(['Small-sided matches', 'Shout-outs'])
    expect(timing).toMatchObject({ total: 60, length: 90, spare: 30 })
    expect(planOverview(tue).blocks).toHaveLength(0)
    expect(planOverview({ ...tue, plan, end_time: '16:45' }).timing.over).toBe(15)
    expect(planOverview({ ...tue, plan, session_type: 'trip', end_date: '2026-12-16' }).timing.length).toBeNull()
  })
})

describe('quiet days and chips stay honest', () => {
  test('suggestions point at the real next session or offer rest', () => {
    const week = buildWeek([tue, fri], [], staff, [], { now, currentUserId: 'me', terms })
    const mon = week.days[2]
    const suggestions = quietSuggestions(mon, week)
    expect(suggestions[0]).toMatchObject({ sessionId: 'tue', action: 'ready' })
    expect(suggestions[0].title).toContain('Get Tuesday ready')
    expect(suggestions.at(-1).action).toBe('rest')
    expect(daySubLabel(mon, week)).toBe('Get Tuesday ready')
    expect(daySubLabel(week.days[3], week)).toContain('16:00')
  })

  test('an open register outranks gentle suggestions', () => {
    const week = buildWeek([tue], [], [], [], { now, terms })
    const suggestions = quietSuggestions(week.days[0], week, { leftOpen: [{ id: 'old', title: 'Friday club', present: 3 }] })
    expect(suggestions[0]).toMatchObject({ key: 'close', action: 'register', sessionId: 'old' })
  })

  test('chips only claim what the week shows', () => {
    const week = buildWeek([tue, fri], [], staff, [], { now, currentUserId: 'me', terms })
    expect(weekChips(week, terms)).toEqual(['2 sessions planned', "You're on Friday Youth Night", 'All at Fulham Hub'])
    const empty = buildWeek([], [], [], [], { now, terms })
    expect(weekChips(empty, terms)).toEqual([])
  })

  test('addDays steps calendar days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('planning checks', () => {
  test('only overlapping assignments clash, including leads without duplicate team rows', () => {
    const first = { ...tue, lead_staff_id: 'u2' }
    const second = { ...first, id: 'also', start_time: '17:15', end_time: '18:15' }
    const edge = { ...first, id: 'before', start_time: '15:00', end_time: '16:00' }
    const week = buildWeek([first, second, edge, { ...first, id: 'draft', status: 'draft' },
      { ...second, id: 'gone', status: 'cancelled' }, { ...first, id: 'tbc', start_time: null }],
    [], staff, [], { now, staffNames: names, terms })
    const clashes = id => week.byId.get(id).checklist.items.filter(i => i.action === 'clash')
    expect(week.byId.get('tue').staffAssigned).toBe(1)
    expect(clashes('tue')).toHaveLength(1)
    expect(clashes('tue')[0]).toMatchObject({ targetId: 'also', state: 'todo', detail: expect.stringContaining('Priya') })
    expect(clashes('also')[0].targetId).toBe('tue')
    expect(clashes('before')).toEqual([])
    expect(clashes('draft')).toEqual([])
    expect(clashes('tbc')).toEqual([])
  })

  test('an unconfirmed start is not a live register, even on the day', () => {
    const week = buildWeek([{ ...tue, session_date: '2026-12-12', start_time: null }], [], [], [], { now })
    expect(week.next).toMatchObject({ mode: 'before', phase: 'scheduled' })
    expect(week.next.checklist.items[0].action).toBe('details')
  })

  test('unknown evidence never becomes a complete checklist', () => {
    const list = prepChecklist({ ...tue, prep_ticks: { kit: true }, risk_assessment_required: true })
    expect(list).toMatchObject({ done: 1, unknown: 4, ready: false })
    expect(list.label).toContain('4 unavailable')
  })

  test('an unlinked, inaccessible or draft risk assessment is distinguished from a current one', () => {
    const required = { ...tue, risk_assessment_required: true }
    const risk = risks => prepChecklist(required, { risks }).items.find(i => i.key.startsWith('risk'))
    const linked = a => [{ session_id: tue.id, risk_assessments: a }]
    expect(risk([])).toMatchObject({ state: 'todo', action: 'risk' })
    expect(risk(linked(null)).state).toBe('unknown')
    expect(risk(linked({ id: 'r', status: 'draft' }))).toMatchObject({ state: 'todo', detail: 'Still a draft' })
    expect(risk(linked({ id: 'r', status: 'active', approval_required: false })).state).toBe('done')
    expect(risk(linked({ id: 'r', archived: true })).state).toBe('todo')
  })

  test('staff email, shared drafts, skipped and failed recipients do not complete the family check', () => {
    const family = b => prepChecklist(tue, { broadcasts: [{ session_id: tue.id, status: 'sent', emailed_count: 2, ...b }] }).items.find(i => i.key === 'families')
    expect(family({ audience: 'staff' }).state).toBe('todo')
    expect(family({ channel: 'copy' }).state).toBe('todo')
    expect(family({ audience: 'expected', failed_count: 1 }).detail).toContain('1 failed')
    expect(family({ skipped_count: 1 }).state).toBe('todo')
    expect(family({ emailed_count: 0 }).state).toBe('todo')
    expect(family({ audience: 'expected', sent_at: '2026-07-05T23:15:00Z' })).toMatchObject({ state: 'done', detail: 'Mon 6 Jul · 2 emailed' })
  })

  test('over-capacity and over-running plans are flagged without penalising open walk-ins', () => {
    const list = prepChecklist({ ...tue, max_capacity: 1, plan: [{ minutes: 100 }] },
      { attendance: [{ session_id: tue.id }, { session_id: tue.id }] })
    expect(list.items.find(i => i.key === 'expected')).toMatchObject({ state: 'todo', action: 'capacity' })
    expect(list.items.find(i => i.key === 'plan')).toMatchObject({ state: 'todo', detail: '10 min past the finish time.' })
    expect(prepChecklist({ ...tue, allow_walk_ins: true }, { attendance: [] }).items.find(i => i.key === 'expected').state).toBe('done')
  })
})
