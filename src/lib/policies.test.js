import { reviewState, readStatus, titleFromFileName, checkPolicyFile, defaultReviewDate, categoryOf } from './policies'

jest.mock('./supabase', () => ({ supabase: {} }))

const today = new Date(2026, 11, 3)

test('review dates: overdue, due soon, or nothing to say', () => {
  expect(reviewState({ review_due: '2026-12-01' }, today)).toMatchObject({ kind: 'overdue', label: 'Review overdue' })
  expect(reviewState({ review_due: '2026-12-03' }, today)).toMatchObject({ kind: 'soon', label: 'Review due today' })
  expect(reviewState({ review_due: '2026-12-04' }, today).label).toBe('Review in 1 day')
  expect(reviewState({ review_due: '2027-01-02' }, today).label).toBe('Review in 30 days')
  expect(reviewState({ review_due: '2027-01-03' }, today)).toBeNull()
  expect(reviewState({ review_due: null }, today)).toBeNull()
})

test('who has read the current version, among the people it is for', () => {
  const members = [
    { id: 'a', role: 'admin' }, { id: 's', role: 'staff' }, { id: 'v', role: 'volunteer' },
  ]
  const reads = [
    { policy_id: 'p', user_id: 'a', read_at: '2026-11-01T10:00:00Z' }, // before the new file
    { policy_id: 'p', user_id: 's', read_at: '2026-11-20T10:00:00Z' },
    { policy_id: 'p', user_id: 'v', read_at: '2026-11-21T10:00:00Z' },
    { policy_id: 'other', user_id: 'a', read_at: '2026-11-21T10:00:00Z' },
  ]
  const everyone = readStatus({ id: 'p', audience: 'everyone', file_updated_at: '2026-11-10T00:00:00Z' }, members, reads)
  expect(everyone.total).toBe(3)
  expect(everyone.read.map(m => m.id)).toEqual(['s', 'v'])
  expect(everyone.notRead.map(m => m.id)).toEqual(['a'])
  const staffOnly = readStatus({ id: 'p', audience: 'staff', file_updated_at: '2026-11-10T00:00:00Z' }, members, reads)
  expect(staffOnly.total).toBe(2)
  expect(staffOnly.read.map(m => m.id)).toEqual(['s'])
})

test('a file name makes a sensible title', () => {
  expect(titleFromFileName('Safeguarding_Policy_v3 (final).pdf')).toBe('Safeguarding Policy v3 (final)')
  expect(titleFromFileName('policy.docx')).toBe('policy')
})

test('only documents under 20MB are accepted', () => {
  expect(checkPolicyFile({ name: 'p.pdf', size: 1000 })).toBeNull()
  expect(checkPolicyFile({ name: 'p.DOCX', size: 1000 })).toBeNull()
  expect(checkPolicyFile({ name: 'p.exe', size: 1000 })).toMatch(/PDF or a Word/)
  expect(checkPolicyFile({ name: 'p.pdf', size: 21 * 1024 * 1024 })).toMatch(/20MB/)
  expect(checkPolicyFile(null)).toMatch(/Choose/)
})

test('a new policy is due for review a year on, and unknown types read as Other', () => {
  expect(defaultReviewDate(new Date(2026, 11, 3))).toBe('2027-12-03')
  expect(categoryOf('nope').label).toBe('Other')
  expect(categoryOf('safeguarding').label).toBe('Safeguarding')
})
