import { hrAttentionBreakdown } from './hrAccess'

test('overdue comes from severity, due this week from real due dates', () => {
  const rows = [
    { severity: 1, due_date: '2026-11-01' },
    { severity: 1, due_date: null },
    { severity: 2, due_date: '2026-11-20' }, // today
    { severity: 2, due_date: '2026-11-27' }, // 7 days out
    { severity: 3, due_date: '2026-11-28' }, // just beyond the week
    { severity: 3, due_date: null },
    { severity: 2, due_date: 'not-a-date' },
  ]
  expect(hrAttentionBreakdown(rows, '2026-11-20')).toEqual({ overdue: 2, dueThisWeek: 2, later: 3 })
})

test('empty and missing rows split to zeroes', () => {
  expect(hrAttentionBreakdown([], '2026-11-20')).toEqual({ overdue: 0, dueThisWeek: 0, later: 0 })
  expect(hrAttentionBreakdown(null, '2026-11-20')).toEqual({ overdue: 0, dueThisWeek: 0, later: 0 })
})
