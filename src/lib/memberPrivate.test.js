import { savePrivateDetails, saveProfileAndPrivate, listWithPrivate, isPrivateField } from './memberPrivate'

jest.mock('./supabase', () => ({ supabase: {} }))

function fakeClient(rows = []) {
  const calls = []
  const chain = table => {
    const q = {
      select: () => q, in: (col, ids) => { q._ids = ids; return q },
      eq: (col, val) => { calls.push({ table, op: 'eq', col, val }); return Promise.resolve({ error: null }) },
      update: payload => { calls.push({ table, op: 'update', payload }); return q },
      upsert: (payload, opts) => { calls.push({ table, op: 'upsert', payload, opts }); return Promise.resolve({ error: null }) },
      then: (resolve) => resolve({ data: rows.filter(r => (q._ids || []).includes(r.user_id)), error: null }),
    }
    return q
  }
  return { calls, from: chain }
}

test('private fields go to member_private_details, the rest to user_profiles', async () => {
  const client = fakeClient()
  await saveProfileAndPrivate('u1', { phone: '07700', date_of_birth: '1990-01-01', emergency_contact_name: '', full_name: 'A B' }, client)
  expect(client.calls).toContainEqual({ table: 'user_profiles', op: 'update', payload: { phone: '07700', full_name: 'A B' } })
  expect(client.calls).toContainEqual({ table: 'member_private_details', op: 'upsert', payload: { user_id: 'u1', date_of_birth: '1990-01-01', emergency_contact_name: null }, opts: { onConflict: 'user_id' } })
})

test('nothing private to save sends nothing', async () => {
  const client = fakeClient()
  await savePrivateDetails('u1', { phone: '07' }, client)
  expect(client.calls).toEqual([])
  expect(isPrivateField('dbs_number')).toBe(true)
  expect(isPrivateField('dbs_expiry')).toBe(false)
})

test('lists merge only the rows the database returned', async () => {
  const client = fakeClient([{ user_id: 'u2', dbs_number: '1234' }])
  const out = await listWithPrivate([{ id: 'u1' }, { id: 'u2' }], client)
  expect(out).toEqual([{ id: 'u1' }, { id: 'u2', dbs_number: '1234' }])
})
