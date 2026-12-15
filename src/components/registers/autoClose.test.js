import { autoCloseAttention, autoCloseNotice, needsAutoCloseLook } from './autoClose'
import { registerPhase } from './dayRegisters'

const auto = extra => ({ id: 's1', title: 'Multi-sport', closed_at: '2026-12-10T00:10:00Z', auto_closed_at: '2026-12-10T00:10:00Z', auto_close_onsite: 30, auto_close_unmarked: 0, ...extra })

test('only an unchecked automatic close with someone left on it needs a look', () => {
  expect(needsAutoCloseLook(auto())).toBe(true)
  expect(needsAutoCloseLook(auto({ auto_close_reviewed_at: 'x' }))).toBe(false)
  expect(needsAutoCloseLook(auto({ auto_close_onsite: 0 }))).toBe(false)
  expect(needsAutoCloseLook(auto({ closed_at: null }))).toBe(false) // reopened since
  expect(needsAutoCloseLook({ closed_at: 'x' })).toBe(false) // closed by a person
})

test('the notice reads from the marks the register has now', () => {
  expect(autoCloseNotice({ closed_at: 'x' })).toBeNull()
  expect(autoCloseNotice(auto(), { onsite: 30 })).toMatchObject({ clean: false, detail: expect.stringContaining('30 people not signed out') })
  expect(autoCloseNotice(auto(), { onsite: 0, unmarked: 0 })).toMatchObject({ clean: true })
  expect(autoCloseNotice(auto({ auto_close_reviewed_at: 'x' }), { onsite: 30 })).toMatchObject({ clean: true, title: 'Closed automatically, and checked' })
})

test("Home's item counts them and opens the newest first", () => {
  expect(autoCloseAttention([auto({ auto_close_onsite: 0 })])).toBeNull()
  const item = autoCloseAttention([auto(), auto({ id: 's2', title: 'Cook and Create', auto_closed_at: '2026-12-11T00:10:00Z', auto_close_onsite: 0, auto_close_unmarked: 4 })])
  expect(item.count).toBe(2)
  expect(item.first.id).toBe('s2')
  expect(item.title).toBe('2 registers closed themselves and need a look')
  expect(item.detail).toContain('"Cook and Create" closed at midnight with 4 not marked')
})

test("today's register card says when a register closed itself", () => {
  expect(registerPhase(auto(), null).label).toBe('Closed automatically')
  expect(registerPhase({ closed_at: 'x', session_date: '2026-12-09' }, null).label).toBe('Register closed')
})
