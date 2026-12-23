// Who may send a volunteer broadcast (api/send-volunteer-broadcast.js).
// Volunteers must never send one; everyone who runs the organisation may.

let mockRole = 'staff'
let mockStatus = 'active'
let mockCanEdit = true
let mockMemberAccess = true
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    const q = {
      select: () => q, eq: () => q, in: () => q, contains: () => q,
      single: () => Promise.resolve({ data: { org_id: 'o1', role: mockRole, status: mockStatus, full_name: 'Sender' }, error: null }),
      // Resolving the audience: nobody, so the handler stops right after the role check.
      then: (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej),
    }
    return {
      auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } }, error: null }) },
      from: () => q,
      // The messaging edit predicate, asked with the caller's JWT.
      rpc: (name) => Promise.resolve({ data: name === 'module_can_edit' ? mockCanEdit : name === 'member_access_ok' ? mockMemberAccess : null, error: null }),
    }
  },
}))
jest.mock('./orgLock.js', () => ({ refuseIfReadOnly: () => Promise.resolve(false) }))

const handler = require('../../api/send-volunteer-broadcast.js').default

const call = async () => {
  const out = {}
  const res = { status: code => { out.code = code; return res }, json: body => { out.body = body; return res } }
  await handler({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { org_id: 'o1', channel: 'email', body_html: '<p>Hi</p>', audience: { volunteer_ids: ['v1'] } } }, res)
  return out
}

beforeAll(() => {
  process.env.REACT_APP_SUPABASE_URL = 'http://x'
  process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon'
  process.env.REACT_APP_SUPABASE_SERVICE_KEY = 'service'
})

test.each(['owner', 'admin', 'manager', 'staff'])('%s gets past the sender check', async role => {
  mockRole = role
  const out = await call()
  expect(out.code).toBe(400)
  expect(out.body.error).toBe('No volunteers match this audience')
})

test.each(['volunteer', null])('%s is refused', async role => {
  mockRole = role
  const out = await call()
  expect(out.code).toBe(403)
})

// Security quick-check M1: role alone used to be enough. A pending or
// suspended profile holding a valid JWT, and a view-only staff account
// calling the API directly, must both be refused.
test('a non-active profile is refused even with a sender role', async () => {
  mockRole = 'staff'; mockStatus = 'pending_invite'; mockCanEdit = true
  const out = await call()
  expect(out.code).toBe(403)
  expect(out.body.error).toMatch(/not active/)
  mockStatus = 'active'
})

test('a sender without messaging edit level is refused', async () => {
  mockRole = 'staff'; mockStatus = 'active'; mockCanEdit = false
  const out = await call()
  expect(out.code).toBe(403)
  expect(out.body.error).toMatch(/permission to send messages/)
  mockCanEdit = true
})

// The service key skips the member_access policy, so the route asks
// member_access_ok itself: a password-only owner or a pending invitee is refused.
test('a sender who has not passed two-step (or approval) is refused', async () => {
  mockRole = 'owner'
  mockStatus = 'active'
  mockMemberAccess = false
  const out = await call()
  expect(out.code).toBe(403)
  expect(out.body.code).toBe('MEMBER_ACCESS')
  mockMemberAccess = true
})
