import { untilLabel, timeLeft, whenLabel, logLine, pageLabel, supportError } from './supportAccess'

jest.mock('./supabase', () => ({ supabase: {} }))

const now = new Date('2026-12-01T10:00:00Z') // 10:00 London (GMT)

test('untilLabel words the end time in London time', () => {
  expect(untilLabel('2026-12-01T15:30:00Z', now)).toBe('15:30 today')
  expect(untilLabel('2026-12-02T09:05:00Z', now)).toBe('09:05 tomorrow')
  expect(untilLabel('2026-12-05T09:05:00Z', now)).toBe('09:05 on 5 Dec')
  expect(untilLabel(null, now)).toBe('')
})

test('untilLabel uses BST in summer', () => {
  const summer = new Date('2026-07-01T10:00:00Z')
  expect(untilLabel('2026-07-01T23:30:00Z', summer)).toBe('00:30 tomorrow')
})

test('timeLeft counts down', () => {
  expect(timeLeft('2026-12-02T10:00:00Z', now)).toBe('24 h left')
  expect(timeLeft('2026-12-01T13:20:00Z', now)).toBe('3 h 20 min left')
  expect(timeLeft('2026-12-01T10:12:00Z', now)).toBe('12 min left')
  expect(timeLeft('2026-12-01T10:00:30Z', now)).toBe('less than a minute left')
  expect(timeLeft('2026-12-01T09:00:00Z', now)).toBe('ended')
})

test('whenLabel says today and yesterday', () => {
  expect(whenLabel('2026-12-01T08:15:00Z', now)).toBe('Today 08:15')
  expect(whenLabel('2026-11-30T20:00:00Z', now)).toBe('Yesterday 20:00')
  expect(whenLabel('2026-11-20T20:00:00Z', now)).toBe('20 Nov 20:00')
})

test('logLine words each event', () => {
  expect(logLine({ actor_kind: 'support', actor_name: 'Sam', event: 'requested', detail: 'Check imports' })).toBe('Sam asked for access: “Check imports”')
  expect(logLine({ actor_kind: 'organisation', actor_name: 'Ada', event: 'approved', detail: 'Access until 02 Dec 10:00' })).toBe('Ada approved access (Access until 02 Dec 10:00)')
  expect(logLine({ actor_kind: 'support', actor_name: 'Sam', event: 'entered' })).toBe('Sam opened your account')
  expect(logLine({ actor_kind: 'support', actor_name: 'Sam', event: 'viewed', detail: 'Young people' })).toBe('Sam viewed Young people')
  expect(logLine({ actor_kind: 'support', actor_name: 'Sam', event: 'changed', detail: 'Added to children' })).toBe('Sam: Added to children')
  expect(logLine({ actor_kind: 'system', event: 'expired', detail: 'Access ended automatically after 24 hours' })).toBe('Access ended automatically after 24 hours')
  expect(logLine({ actor_kind: 'organisation', actor_name: 'Ada', event: 'ended' })).toBe('Ada ended access')
  expect(logLine({ actor_kind: 'support', event: 'left' })).toBe('LaunchSession support left your account')
})

test('pageLabel prefers the module label', () => {
  expect(pageLabel('planner', [{ key: 'planner', label: 'Sessions' }])).toBe('Sessions')
  expect(pageLabel('risk_assessments', [])).toBe('Risk assessments')
  expect(pageLabel('', [])).toBe('')
})

test('supportError keeps the database sentence, hides RLS jargon', () => {
  expect(supportError({ message: 'This request has already been answered.' })).toBe('This request has already been answered.')
  expect(supportError({ message: 'new row violates row-level security policy' })).toBe('You do not have permission to do that.')
  expect(supportError(null)).toBe('Something went wrong. Try again.')
})
