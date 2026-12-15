import { launchChecks, launchSummary, launchTitle, whenLabel, upcomingSessions, FIX_STEP } from './launchCheck'
import { addDaysIso } from './calendarItems'

const by = (checks, key) => checks.find(c => c.key === key)

test('a session with nobody leading, no risk assessment and nobody coming is not ready', () => {
  const checks = launchChecks({ risk_assessment_required: true, location: 'Fulham Hub' })
  expect(checks.filter(c => !c.ok).map(c => c.label)).toEqual(['Choose who’s leading', 'Add a risk assessment', 'Say who’s coming'])
  const summary = launchSummary(checks)
  expect(summary).toMatchObject({ ready: false, open: 3, urgent: 2, mood: 'focused' })
  expect(launchTitle(summary)).toBe('3 things to sort before launch')
})

test('lead, walk-ins and a place with no risk assessment required is ready', () => {
  const checks = launchChecks({ lead_staff_id: 'u1', allow_walk_ins: true, location: 'Park' }, { leadName: 'Sam Taylor' })
  expect(checks.map(c => c.label)).toEqual(['Led by Sam Taylor', 'Walk-ins welcome', 'Park'])
  expect(launchSummary(checks)).toMatchObject({ ready: true, mood: 'excited' })
  expect(launchTitle(launchSummary(checks), { session: 'activity' })).toBe('Your next activity is ready for launch!')
  expect(launchTitle(launchSummary(checks), { first: false })).toBe('Ready for launch!')
})

test('the leader is counted once, whether or not they also have a staff row', () => {
  const s = { lead_staff_id: 'lead', min_staff: 3, location: 'Hall', allow_walk_ins: true }
  expect(by(launchChecks(s, { staffRows: [{ user_id: 'lead' }, { user_id: 'b' }] }), 'team')).toMatchObject({ ok: false, label: '1 more staff needed' })
  expect(by(launchChecks(s, { staffRows: [{ user_id: 'b' }, { user_id: null }] }), 'team')).toMatchObject({ ok: true, label: '3 of 3 staff' })
  // Only the planner's "Staff needed" counts: volunteer_limit is no longer set
  // there, so a gap counted from it could not be fixed where Orbit sends you.
  expect(by(launchChecks({ ...s, min_staff: null, volunteer_limit: 4 }), 'team')).toBeUndefined()
  // No minimum set: no staff check at all, so it can never hold a session back.
  expect(by(launchChecks({ ...s, min_staff: null }), 'team')).toBeUndefined()
})

test('the risk assessment check follows the assessment, the same way the planner does', () => {
  const s = { lead_staff_id: 'u', location: 'x', allow_walk_ins: true, risk_assessment_required: true }
  const future = addDaysIso(new Date().toISOString().slice(0, 10), 120)
  expect(by(launchChecks(s, { assessment: true }), 'risk')).toMatchObject({ ok: true, label: 'Risk assessment linked' })
  expect(by(launchChecks(s, { assessment: { status: 'approved', next_review_date: future, manager_approved_at: '2026-11-01T10:00:00Z' } }), 'risk')).toMatchObject({ ok: true, label: 'Risk assessment ready' })
  // Waiting for a manager's approval is not ready yet, as on the Risk Assessments page.
  expect(by(launchChecks(s, { assessment: { status: 'approved', next_review_date: future } }), 'risk')).toMatchObject({ ok: false, label: 'Review the risk assessment' })
  expect(by(launchChecks(s, { assessment: { status: 'draft', next_review_date: future } }), 'risk')).toMatchObject({ ok: false, label: 'Finish the risk assessment' })
  expect(by(launchChecks(s, { assessment: { status: 'approved', next_review_date: '2020-01-01' } }), 'risk')).toMatchObject({ ok: false, label: 'Review the risk assessment' })
  // Not required and none linked: not part of the check.
  expect(by(launchChecks({ ...s, risk_assessment_required: false }), 'risk')).toBeUndefined()
})

test('young people expected, in the organisation’s own words, and over the limit', () => {
  const s = { lead_staff_id: 'u', location: 'x', max_capacity: 10 }
  expect(by(launchChecks(s, { expected: 1, people: 'members' }), 'people').label).toBe('1 member expected')
  expect(by(launchChecks(s, { expected: 12 }), 'people').label).toBe('12 young people expected')
  expect(by(launchChecks(s, { expected: 12 }), 'capacity')).toMatchObject({ ok: false, label: '12 expected, but the limit is 10' })
  expect(by(launchChecks(s, { expected: 9 }), 'capacity')).toBeUndefined()
})

test('invited groups count as coming, as in the planner, before names reach the register', () => {
  const s = { lead_staff_id: 'u', location: 'x' }
  expect(by(launchChecks({ ...s, bubbles: ['Juniors'] }), 'people')).toMatchObject({ ok: true, label: 'Juniors invited' })
  expect(by(launchChecks({ ...s, bubbles: ['Juniors', 'Seniors'] }), 'people').label).toBe('Juniors and Seniors invited')
  expect(by(launchChecks({ ...s, bubbles: ['A', 'B', 'C'] }), 'people').label).toBe('3 groups invited')
  // Names on the register say more than group names, so they win.
  expect(by(launchChecks({ ...s, bubbles: ['Juniors'] }, { expected: 7 }), 'people').label).toBe('7 young people expected')
})

test('one thing left reads as one thing', () => {
  const checks = launchChecks({ lead_staff_id: 'u', allow_walk_ins: true })
  expect(launchSummary(checks)).toMatchObject({ open: 1, urgent: 0, mood: 'helpful' })
  expect(launchTitle(launchSummary(checks))).toBe('One thing to sort before launch')
})

test('every check that can be open has a planner step that fixes it', () => {
  const checks = launchChecks({ min_staff: 2, max_capacity: 1, risk_assessment_required: true }, { expected: 3 })
  checks.filter(c => !c.ok).forEach(c => expect(FIX_STEP[c.key]).toBeTruthy())
})

test('when: today, tomorrow, then the date', () => {
  const today = '2026-12-07'
  expect(whenLabel({ session_date: today, start_time: '16:00:00' }, today)).toBe('Today at 16:00')
  expect(whenLabel({ session_date: '2026-12-08', start_time: '16:00:00' }, today)).toBe('Tomorrow at 16:00')
  expect(whenLabel({ session_date: '2026-12-15' }, today)).toBe('Tue 15 Dec')
})

test('upcoming: soonest first, by date then time, open plans only, at most five', () => {
  const today = '2026-12-07'
  const rows = [
    { id: 'c', session_date: '2026-12-09', start_time: '09:00:00' },
    { id: 'b', session_date: '2026-12-08', start_time: '18:00:00' },
    { id: 'a', session_date: '2026-12-08', start_time: '16:00:00' },
    { id: 'old', session_date: '2026-12-01' },
    { id: 'draft', session_date: '2026-12-08', status: 'draft' },
    ...['d', 'e', 'f'].map((id, i) => ({ id, session_date: `2026-12-1${i}` })),
  ]
  const list = upcomingSessions(rows, { today, isOpen: s => s.status !== 'draft', phaseOf: () => 'upcoming' })
  expect(list.map(s => s.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
})
