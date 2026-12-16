import { planBellWrites } from './notificationDedupe'

const S = '4ac5ae09-5b8d-44f5-ab0c-6fc389d47874'
const linked = `/?tab=planner&sub=reflect&session=${S}`
const NOW = new Date('2026-12-13T13:51:49Z')

test("the trigger's unlinked twin is reused and given the session link", () => {
  const existing = [{ id: 'n1', user_id: 'u1', target_url: '/?tab=registers', read_at: null, created_at: '2026-12-13T13:51:45Z' }]
  expect(planBellWrites(['u1'], existing, linked, NOW)).toEqual({ insertIds: [], upgradeRowIds: ['n1'] })
})

test('the twin counts even if it was already read in those seconds', () => {
  const existing = [{ id: 'n1', user_id: 'u1', target_url: '/?tab=registers', read_at: '2026-12-13T13:51:47Z', created_at: '2026-12-13T13:51:45Z' }]
  expect(planBellWrites(['u1'], existing, linked, NOW).insertIds).toEqual([])
})

test('an unread copy with the same link is not written again', () => {
  const existing = [{ id: 'n1', user_id: 'u1', target_url: linked, read_at: null, created_at: '2026-12-13T08:00:00Z' }]
  expect(planBellWrites(['u1', 'u2'], existing, linked, NOW)).toEqual({ insertIds: ['u2'], upgradeRowIds: [] })
})

test('a copy already read hours ago does not stop a new occurrence', () => {
  const existing = [{ id: 'n1', user_id: 'u1', target_url: linked, read_at: '2026-12-13T09:00:00Z', created_at: '2026-12-13T08:00:00Z' }]
  expect(planBellWrites(['u1'], existing, linked, NOW).insertIds).toEqual(['u1'])
})

test("another user's row never covers this recipient", () => {
  const existing = [{ id: 'n1', user_id: 'other', target_url: linked, read_at: null, created_at: '2026-12-13T13:51:45Z' }]
  expect(planBellWrites(['u1', 'u1', null], existing, linked, NOW)).toEqual({ insertIds: ['u1'], upgradeRowIds: [] })
})
