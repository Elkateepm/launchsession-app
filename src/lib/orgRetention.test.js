import { deletionSentence, deletionDateLabel } from './orgRetention'

test('says the London date it will be deleted', () => {
  expect(deletionSentence('2027-01-15T00:00:00+00:00')).toBe('It will be deleted on 15 January 2027 unless you choose a plan.')
  // 23:30 UTC on 14 Jan is still the 14th in London in winter.
  expect(deletionDateLabel('2027-01-14T23:30:00Z')).toBe('14 January 2027')
})

test('says nothing when no deletion is scheduled or the date is bad', () => {
  expect(deletionSentence(null)).toBe('')
  expect(deletionSentence('not a date')).toBe('')
})
