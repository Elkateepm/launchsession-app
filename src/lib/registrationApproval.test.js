import { approveRegistration, childFromRequest, contactLabel } from './registrationApproval'

function fakeSupabase({ session }) {
  const calls = []
  const from = table => {
    const q = { table, op: 'select', payload: null, filters: [] }
    const api = {
      select: () => api,
      eq: (k, v) => { q.filters.push([k, v]); return api },
      insert: p => { q.op = 'insert'; q.payload = p; return api },
      update: p => { q.op = 'update'; q.payload = p; return api },
      single: () => api.done(),
      maybeSingle: () => api.done(),
      then: (res, rej) => api.done().then(res, rej),
      done: () => {
        calls.push(q)
        if (table === 'children') return Promise.resolve({ data: { id: 'child-1', ...q.payload }, error: null })
        if (table === 'sessions') return Promise.resolve({ data: session, error: null })
        if (table === 'attendance') return Promise.resolve({ data: { id: 'att-1', ...q.payload }, error: null })
        return Promise.resolve({ data: null, error: null })
      },
    }
    return api
  }
  return { calls, supabase: { from } }
}

const req = { id: 'r1', first_name: 'Ada', last_name: 'L', consent_photo: true, session_id: 's1' }

test('approving makes the profile, consents and marks the request approved', async () => {
  const { supabase, calls } = fakeSupabase({ session: { id: 's1', closed_at: null } })
  const out = await approveRegistration({ supabase, req: { ...req, session_id: null }, orgId: 'o1', authUserId: 'u1', now: () => 'T' })
  expect(out.child.id).toBe('child-1')
  expect(out.attendance).toBeNull()
  expect(calls.map(c => `${c.op} ${c.table}`)).toEqual(['insert children', 'insert child_consents', 'update child_registration_requests'])
  // The old single photo consent maps to internal; public stays off, and
  // the legacy row is kept in step with internal.
  expect(calls[1].payload.find(c => c.consent_type === 'photo_internal')).toMatchObject({ status: 'granted', granted_by: 'u1', granted_at: 'T' })
  expect(calls[1].payload.find(c => c.consent_type === 'photo_public')).toMatchObject({ status: 'not_granted', granted_by: null })
  expect(calls[1].payload.find(c => c.consent_type === 'photo')).toMatchObject({ status: 'granted' })
  expect(calls[2].payload).toMatchObject({ status: 'approved', resulting_child_id: 'child-1' })
})

test('a sign-up from a session invite joins that register as Expected', async () => {
  const { supabase, calls } = fakeSupabase({ session: { id: 's1', closed_at: null } })
  const out = await approveRegistration({ supabase, req, orgId: 'o1', authUserId: 'u1' })
  expect(out.attendance).toMatchObject({ session_id: 's1', child_id: 'child-1', status: 'expected', org_id: 'o1' })
  expect(calls.find(c => c.table === 'sessions').filters).toEqual([['org_id', 'o1'], ['id', 's1']])
})

test('a closed register is left alone', async () => {
  const { supabase, calls } = fakeSupabase({ session: { id: 's1', closed_at: '2026-12-10T20:00:00Z' } })
  const out = await approveRegistration({ supabase, req, orgId: 'o1', authUserId: 'u1' })
  expect(out.attendance).toBeNull()
  expect(calls.some(c => c.table === 'attendance')).toBe(false)
})

test('the profile copies what the parent gave', () => {
  expect(childFromRequest({ first_name: 'A', parent_phone: '07', has_epipen: true }, 'o1')).toMatchObject({ org_id: 'o1', first_name: 'A', parent_phone: '07', has_epipen: true, active: true, profile_incomplete: false })
})

test('the contact is "Contact" for someone 18 or over, "Parent / carer" otherwise', () => {
  expect(contactLabel({ self_registered: true }, '2026-12-10')).toBe('Contact')
  expect(contactLabel({ date_of_birth: '2008-12-10' }, '2026-12-10')).toBe('Contact')
  expect(contactLabel({ date_of_birth: '2008-12-11' }, '2026-12-10')).toBe('Parent / carer')
  expect(contactLabel({}, '2026-12-10')).toBe('Parent / carer')
})

test('relationship, authorised collectors and marketing consent carry onto the profile', () => {
  const child = childFromRequest({ first_name: 'A', parent_relationship: 'Grandmother', authorised_collectors: 'Uncle Bo', marketing_consent: true }, 'o1')
  expect(child).toMatchObject({ parent_relationship: 'Grandmother', authorised_collectors: 'Uncle Bo', marketing_consent: true })
  expect(childFromRequest({ first_name: 'A' }, 'o1')).toMatchObject({ parent_relationship: null, authorised_collectors: null, marketing_consent: false })
})
