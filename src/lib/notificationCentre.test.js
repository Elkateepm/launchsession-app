import {
  actionUrl, buildNotificationView, collapseNotifications, countOccasions,
  isActionable, priorityRank, sessionIdsToCheck, staleReason,
} from './notificationCentre'

const DISCO = '0831f08c-6765-4cd9-96bd-c361cebda848'
const HORSE = '4ac5ae09-5b8d-44f5-ab0c-6fc389d47874'
const NOW = new Date('2026-12-15T23:59:00')

const row = (id, event_type, extra = {}) => ({
  id, event_type, title: extra.title || event_type, body: extra.body || `${event_type} body`,
  category: extra.category || 'sessions', priority: extra.priority || 'normal',
  target_url: extra.target_url ?? '/?tab=registers', created_at: extra.created_at || '2026-12-14T12:00:00',
  read_at: extra.read_at ?? null,
})
const reflBody = (t) => `The session "${t}" is ready for its reflection to be written up.`

// The bell as it was on 15 Dec: the screenshot that started this.
const screenshotRows = [
  row('r1', 'REFLECTION_DUE', { title: 'Reflection due', body: reflBody('Disco Night'), priority: 'low', target_url: `/?tab=registers&session=${DISCO}`, created_at: '2026-12-14T15:40:01' }),
  row('r2', 'REFLECTION_DUE', { title: 'Reflection due', body: reflBody('Disco Night'), priority: 'low', target_url: '/?tab=registers', created_at: '2026-12-14T15:39:59' }),
  row('o1', 'REGISTER_LEFT_OPEN', { title: 'Register still open', priority: 'high', target_url: `/?tab=registers&session=${DISCO}`, created_at: '2026-12-14T11:20:23' }),
  row('s1', 'SESSION_STARTING_SOON', { title: 'Session starting soon', priority: 'high', target_url: `/?tab=registers&session=${DISCO}`, created_at: '2026-12-14T08:30:35' }),
  row('r3', 'REFLECTION_DUE', { title: 'Reflection due', body: reflBody('Horse racing'), priority: 'low', target_url: `/?tab=registers&session=${HORSE}`, created_at: '2026-12-13T13:51:49' }),
  row('r4', 'REFLECTION_DUE', { title: 'Reflection due', body: reflBody('Horse racing'), priority: 'low', target_url: '/?tab=registers', created_at: '2026-12-13T13:51:45' }),
  row('o2', 'REGISTER_LEFT_OPEN', { title: 'Register still open', priority: 'high', target_url: `/?tab=registers&session=${HORSE}`, created_at: '2026-12-13T11:20:22' }),
  row('s2', 'SESSION_STARTING_SOON', { title: 'Session starting soon', priority: 'high', target_url: `/?tab=registers&session=${HORSE}`, created_at: '2026-12-13T08:30:36' }),
  row('i1', 'INVITATION_ACCEPTED', { priority: 'low', target_url: '/?tab=team', created_at: '2026-12-13T00:37:47' }),
]
const liveState = {
  sessions: new Map([
    [DISCO, { id: DISCO, session_date: '2026-12-14', start_time: '09:00', end_time: '11:00', closed_at: '2026-12-14T15:39:59Z', reflection_required: true }],
    [HORSE, { id: HORSE, session_date: '2026-12-13', start_time: '09:00', end_time: '11:00', closed_at: '2026-12-13T13:51:44Z', reflection_required: true }],
  ]),
  reflected: new Set([DISCO]),
}

describe('the 15 Dec screenshot', () => {
  const view = buildNotificationView(screenshotRows, liveState, { now: NOW })

  test('only the one thing still waiting needs you: the Horse racing reflection', () => {
    expect(view.needsYou).toHaveLength(1)
    expect(view.needsYou[0].body).toBe(reflBody('Horse racing'))
    expect(view.badge).toBe(1)
  })

  test('the two Horse racing rows are one event, not "2 times"', () => {
    expect(view.needsYou[0].rows.map(r => r.id).sort()).toEqual(['r3', 'r4'])
    expect(view.needsYou[0].repeats).toBe(1)
    expect(view.needsYou[0].target_url).toContain(HORSE)
  })

  test('past starting-soon, closed registers and written reflections are tidied away', () => {
    expect(view.tidied).toBe(6)
    expect(view.staleRowIds.sort()).toEqual(['o1', 'o2', 'r1', 'r2', 's1', 's2'])
  })

  test('news stays in the list under its day, without counting in the badge', () => {
    const all = view.days.flatMap(d => d.items)
    expect(all.map(s => s.event_type)).toEqual(['INVITATION_ACCEPTED'])
  })
})

describe('staleReason', () => {
  const live = (s, reflected = []) => ({ sessions: new Map([[DISCO, { id: DISCO, ...s }]]), reflected: new Set(reflected) })
  const soon = row('x', 'SESSION_STARTING_SOON', { target_url: `/?tab=registers&session=${DISCO}` })

  test('starting soon holds until the start time', () => {
    const s = { session_date: '2026-12-14', start_time: '09:00', end_time: '11:00' }
    expect(staleReason(soon, live(s), new Date('2026-12-14T08:40:00'))).toBeNull()
    expect(staleReason(soon, live(s), new Date('2026-12-14T09:00:00'))).toBe('started')
  })

  test('a cancelled session retires its alerts', () => {
    expect(staleReason(soon, live({ session_date: '2026-12-20', start_time: '09:00', cancelled_at: 'x' }), NOW)).toBe('cancelled')
  })

  test('register still open stays until the register closes', () => {
    const open = row('x', 'REGISTER_LEFT_OPEN', { target_url: `/?session=${DISCO}` })
    expect(staleReason(open, live({}), NOW)).toBeNull()
    expect(staleReason(open, live({ closed_at: 'x' }), NOW)).toBe('register_closed')
  })

  test('reflection due clears when written, marked done or not needed', () => {
    const due = row('x', 'REFLECTION_DUE', { target_url: `/?session=${DISCO}` })
    expect(staleReason(due, live({ reflection_required: true }), NOW)).toBeNull()
    expect(staleReason(due, live({ reflection_required: true }, [DISCO]), NOW)).toBe('reflection_written')
    expect(staleReason(due, live({ reflection_required: true, reflection_marked_done_at: 'x' }), NOW)).toBe('reflection_done')
    expect(staleReason(due, live({ reflection_required: false }), NOW)).toBe('reflection_not_needed')
  })

  test('session news goes stale once the session is over', () => {
    const edited = row('x', 'SESSION_EDITED', { target_url: `/?session=${DISCO}` })
    expect(staleReason(edited, live({ session_date: '2026-12-20', end_time: '11:00' }), NOW)).toBeNull()
    expect(staleReason(edited, live({ session_date: '2026-12-14', end_time: '11:00' }), NOW)).toBe('session_over')
  })

  test('an unseen session, or no live data, is never judged stale', () => {
    expect(staleReason(soon, { sessions: new Map(), reflected: new Set() }, NOW)).toBeNull()
    expect(staleReason(soon, null, NOW)).toBeNull()
    expect(staleReason(row('x', 'REFLECTION_DUE'), live({ reflection_required: false }), NOW)).toBeNull()
  })
})

describe('collapsing and ranking', () => {
  test('genuine repeats on different days count as separate times', () => {
    const rows = [
      row('a', 'CONSENT_EXPIRING', { created_at: '2026-12-15T09:00:00' }),
      row('b', 'CONSENT_EXPIRING', { created_at: '2026-12-14T09:00:00' }),
    ]
    const [subject] = collapseNotifications(rows)
    expect(subject.repeats).toBe(2)
    expect(countOccasions([])).toBe(0)
  })

  test('different sessions with the same wording stay separate', () => {
    const rows = [
      row('a', 'REGISTER_LEFT_OPEN', { target_url: `/?session=${DISCO}` }),
      row('b', 'REGISTER_LEFT_OPEN', { target_url: `/?session=${HORSE}` }),
    ]
    expect(collapseNotifications(rows)).toHaveLength(2)
  })

  test('safeguarding outranks an open register, which outranks a reflection', () => {
    const sg = row('a', 'SAFEGUARDING_ACTION_REQUIRED', { priority: 'critical' })
    const reg = row('b', 'REGISTER_LEFT_OPEN', { priority: 'high' })
    const refl = row('c', 'REFLECTION_DUE', { priority: 'low' })
    expect(priorityRank(sg)).toBeLessThan(priorityRank(reg))
    expect(priorityRank(reg)).toBeLessThan(priorityRank(refl))
    const view = buildNotificationView([refl, reg, sg], null, { now: NOW })
    expect(view.needsYou.map(s => s.id)).toEqual(['a', 'b', 'c'])
  })

  test('read items leave "Needs you"; informational ones never enter it', () => {
    expect(isActionable(row('a', 'INVITATION_ACCEPTED'))).toBe(false)
    expect(isActionable(row('a', 'ANYTHING', { priority: 'critical' }))).toBe(true)
    const view = buildNotificationView([row('a', 'REGISTER_LEFT_OPEN', { read_at: 'x' })], null, { now: NOW })
    expect(view.badge).toBe(0)
    expect(view.days[0].items).toHaveLength(1)
  })

  test('the unread filter hides read subjects from the day list', () => {
    const rows = [row('a', 'INVITATION_ACCEPTED', { read_at: 'x' }), row('b', 'SESSION_CREATED')]
    const view = buildNotificationView(rows, null, { now: NOW, filter: 'unread' })
    expect(view.days.flatMap(d => d.items).map(s => s.id)).toEqual(['b'])
    expect(view.unreadSubjects).toBe(1)
  })
})

describe('links', () => {
  test('a reflection reminder opens the reflection, not the register', () => {
    expect(actionUrl(row('a', 'REFLECTION_DUE', { target_url: `/?tab=registers&session=${HORSE}` })))
      .toBe(`/?tab=planner&sub=reflect&session=${HORSE}`)
  })
  test('other alerts keep their stored link', () => {
    expect(actionUrl(row('a', 'REGISTER_LEFT_OPEN', { target_url: `/?tab=registers&session=${HORSE}` })))
      .toBe(`/?tab=registers&session=${HORSE}`)
  })
  test('session ids to look up are unique and only real uuids', () => {
    expect(sessionIdsToCheck(screenshotRows).sort()).toEqual([DISCO, HORSE].sort())
    expect(sessionIdsToCheck([row('a', 'X', { target_url: '/?session=not-a-uuid' })])).toEqual([])
  })
})
