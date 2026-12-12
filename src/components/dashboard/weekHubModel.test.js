import {
  addDays, buildWeek, countdownLabel, daySubLabel, defaultSelection,
  familyMessage, friendlyTime, planPrompts, prepChecklist, quietSuggestions,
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
  const attendance = [{ id: 'a1', session_id: 'tue', status: 'expected' }, { id: 'a2', session_id: 'tue', status: 'expected' }]
  const broadcasts = [{ id: 'b1', session_id: 'tue', status: 'sent', emailed_count: 24, sent_at: '2026-12-11T18:00:00Z' }]

  test('real signals tick themselves; only kit is manual', () => {
    const list = prepChecklist(tue, { attendance, staff, broadcasts, staffNames: names, terms })
    const byKey = Object.fromEntries(list.items.map(i => [i.key, i]))
    expect(byKey.team).toMatchObject({ state: 'done' })
    expect(byKey.team.detail).toContain('Priya')
    expect(byKey.families).toMatchObject({ state: 'done' })
    expect(byKey.families.detail).toContain('24 reached')
    expect(byKey.expected).toMatchObject({ state: 'done' })
    expect(byKey.kit).toMatchObject({ state: 'todo', manual: true })
    expect(list).toMatchObject({ done: 3, total: 4, ready: false, label: '3 of 4 prep steps done' })
  })

  test('a stored kit tick completes the list; venue tick appears only when required', () => {
    const list = prepChecklist({ ...tue, prep_ticks: { kit: true } }, { attendance, staff, broadcasts, staffNames: names, terms })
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
    const list = prepChecklist({ ...tue, min_staff: 3 }, { attendance, staff, broadcasts, terms })
    expect(list.items.find(i => i.key === 'team')).toMatchObject({ state: 'todo' })
    expect(list.items.find(i => i.key === 'team').detail).toContain('1 of 3')
  })
})

describe('familyMessage and planPrompts', () => {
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

  test('four prompts fill from real plan blocks and kit', () => {
    const plan = [
      { id: '1', kind: 'warmup', title: 'Warm-up game', minutes: 10 },
      { id: '2', kind: 'game', title: 'Small-sided matches', minutes: 40, equipment: ['Balls', 'Bibs'] },
      { id: '3', kind: 'cooldown', title: 'Shout-outs', minutes: 10, equipment: ['Balls'] },
    ]
    const { groups, count } = planPrompts({ ...tue, plan })
    expect(count).toBe(3)
    expect(groups.map(g => g.label)).toEqual(['Start', 'Main event', 'Kit & bits', 'Finish'])
    expect(groups[0].lines[0]).toMatchObject({ title: 'Warm-up game', start: '16:00' })
    expect(groups[2].lines.map(l => l.title)).toEqual(['Balls', 'Bibs'])
    expect(planPrompts(tue).groups[1].lines).toHaveLength(0)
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
