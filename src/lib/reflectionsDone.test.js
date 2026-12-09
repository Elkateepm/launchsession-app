import { canMarkReflectionsDone, markAllReflectionsDone, reflectionMarkedDone, withReflectionsMarked } from './reflectionsDone'

test('only owners and admins may mark reflections done', () => {
  expect(canMarkReflectionsDone('owner')).toBe(true)
  expect(canMarkReflectionsDone('admin')).toBe(true)
  for (const role of ['staff', 'volunteer', undefined]) expect(canMarkReflectionsDone(role)).toBe(false)
})

test('the database picks the sessions; the app sends only the organisation', async () => {
  const supabase = { rpc: jest.fn().mockResolvedValue({ data: 110, error: null }) }
  await expect(markAllReflectionsDone(supabase, 'o1')).resolves.toMatchObject({ count: 110 })
  expect(supabase.rpc).toHaveBeenCalledWith('mark_reflections_done', { p_org: 'o1' })
})

test('a read-only organisation is told why', async () => {
  const supabase = { rpc: jest.fn().mockResolvedValue({ data: null, error: { message: 'ORG_BILLING_LOCKED: read-only' } }) }
  await expect(markAllReflectionsDone(supabase, 'o1')).rejects.toThrow(/plan has ended/)
})

test('marking locally stamps only the chosen sessions and keeps an earlier stamp', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c', reflection_marked_done_at: 'earlier' }]
  const out = withReflectionsMarked(list, ['a', 'c'], 'now')
  expect(out.map(reflectionMarkedDone)).toEqual([true, false, true])
  expect(out[2].reflection_marked_done_at).toBe('earlier')
  expect(list[0].reflection_marked_done_at).toBeUndefined()
})
