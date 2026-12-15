import { afterTap, attendedTotal, countProblem, fromRow, headcountTotal, headcountWords, showTally } from './headcountRules'

test('a row becomes new/returning counts; no row is zero', () => {
  expect(fromRow({ new_count: 15, returning_count: 27, corrected_at: null })).toEqual({ new: 15, returning: 27, correctedAt: null })
  expect(fromRow(null)).toEqual({ new: 0, returning: 0 })
  expect(fromRow({ new_count: -3, returning_count: 'x' })).toMatchObject({ new: 0, returning: 0 })
})

test('totals and words', () => {
  expect(headcountTotal({ new: 15, returning: 27 })).toBe(42)
  expect(headcountTotal(null)).toBe(0)
  expect(attendedTotal(3, { new: 2, returning: 5 })).toBe(10)
  expect(headcountWords({ new: 15, returning: 27 })).toBe('15 new · 27 returning')
  expect(headcountWords({ new: 0, returning: 0 })).toBe('')
})

test('the tally shows on walk-in sessions, or once anyone was counted', () => {
  expect(showTally({ allow_walk_ins: true }, { new: 0, returning: 0 })).toBe(true)
  expect(showTally({ allow_walk_ins: false }, { new: 0, returning: 0 })).toBe(false)
  expect(showTally({ allow_walk_ins: false }, { new: 0, returning: 1 })).toBe(true)
})

test('a tap never takes a count below 0', () => {
  expect(afterTap({ new: 1, returning: 0 }, 'new', -1)).toMatchObject({ new: 0, returning: 0 })
  expect(afterTap({ new: 0, returning: 0 }, 'new', -1)).toMatchObject({ new: 0 })
  expect(afterTap({ new: 0, returning: 4 }, 'returning', 1)).toMatchObject({ returning: 5 })
})

test('corrected counts must be whole numbers, 0 or more', () => {
  expect(countProblem('0')).toBeNull()
  expect(countProblem('42')).toBeNull()
  expect(countProblem('')).toMatch(/whole number/)
  expect(countProblem('-1')).toMatch(/whole number/)
  expect(countProblem('2.5')).toMatch(/whole number/)
})
