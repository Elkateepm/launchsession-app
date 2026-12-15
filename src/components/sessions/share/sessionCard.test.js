import { initialOptions, sessionCard, suggestedScene } from './sessionCard'

const org = { name: 'Riverside Club', id: 'private-org-id' }
const session = {
  title: 'After-School Football',
  session_date: '2026-12-08',
  start_time: '16:00:00',
  end_time: '17:30:00',
  location: 'Sports Hall',
  meeting_point: 'Side gate',
  age_range: '8–12',
  packed_lunch: true,
  consent_required: true,
  description: 'Private description',
  internal_notes: 'Private notes',
  child_ids: ['private-id'],
  staff: ['Private name'],
}
function build(overrides = {}, options = {}, phase = 'upcoming') {
  const row = { ...session, ...overrides }
  return sessionCard(org, row, phase, { ...initialOptions(row, phase), ...options }, 'Session')
}

test('uses a fixed UK date, times and practical details in a standalone message', () => {
  const { message } = build()
  for (const value of [
    'Riverside Club',
    'Tuesday, 8 December 2026',
    '16:00 – 17:30',
    'Sports Hall',
    '8–12',
    'packed lunch',
    'consent required',
  ]) {
    expect(message).toContain(value)
  }
})

test('the whole export model excludes internal fields and respects the selected details', () => {
  const card = build({}, { venue: false, ages: false, reminders: false, title: 'Football club', note: 'Bring water' })
  expect(JSON.stringify(card)).not.toMatch(/private|Side gate|Sports Hall|8–12|lunch|consent|After-School/i)
  expect(card.message).toContain('Bring water')
  expect(card.file).toBe('football-club-2026-12-08')
  expect(build({}, { meeting: true }).message).toContain('Meet at: Side gate')
})

test('uses the right end date for trips and overnight events and ignores stray end dates', () => {
  expect(build({ session_type: 'trip', end_date: '2026-12-11' }).message).toContain(
    'Ends: Friday, 11 December 2026 · 17:30',
  )
  expect(build({ end_time: '02:00' }).message).toContain('Ends: Wednesday, 9 December 2026 · 02:00')
  expect(build({ end_date: '2026-12-30' }).message).not.toContain('30 December')
  expect(build({ session_date: null, start_time: null, end_time: null }).message).toMatch(
    /Date to be confirmed[\s\S]*Time to be confirmed/,
  )
})

test('draft and cancellation labels cannot be edited away and past notices omit instructions', () => {
  const cancelled = build({ cancelled_at: '2026-12-01' }, { title: 'Change of plan' })
  expect(cancelled.label).toBe('Cancelled')
  expect(cancelled.message).toMatch(/^CANCELLED/)
  expect(cancelled.reminders).toEqual([])
  expect(build({ status: 'draft' }).message).toMatch(/^DRAFT/)
  expect(build({}, {}, 'completed').reminders).toEqual([])
})

test('suggests artwork from the activity and allows a manual choice', () => {
  expect(suggestedScene(session)).toBe('football')
  expect(suggestedScene({ title: 'Cook and Create' })).toBe('cooking')
  expect(suggestedScene({ title: 'Club night' })).toBe('calendar')
  expect(build({}, { scene: 'music' }).scene).toBe('music')
})
