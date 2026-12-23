// complete-invite-account must only complete a PENDING invite.
// Security quick-check L2: the lookup matched token+email only, so an
// accepted invite could be replayed against the password-setting path.

let mockInvite = null
let mockApprovers = 0
let lastUpsert = null
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: (col, val) => { q._filters = { ...(q._filters || {}), [col]: val }; return q },
        neq: () => q,
        in: () => q,
        // The approver count: select(..., { head: true }) then awaited.
        then: (ok, bad) => Promise.resolve({ count: mockApprovers, error: null }).then(ok, bad),
        maybeSingle: () => Promise.resolve({
          data: mockInvite && q._filters?.status === mockInvite.status ? mockInvite : null,
          error: null,
        }),
        upsert: row => { lastUpsert = row; return Promise.resolve({ error: null }) },
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      }
      return q
    },
    auth: {
      admin: {
        listUsers: () => Promise.resolve({
          data: { users: [{ id: 'u9', email: 'new@example.org', last_sign_in_at: null }] },
          error: null,
        }),
        updateUserById: () => Promise.resolve({ error: null }),
      },
    },
  }),
}))

const handler = require('../../api/complete-invite-account.js').default

const call = async () => {
  const out = {}
  const res = { status: code => { out.code = code; return res }, json: body => { out.body = body; return res } }
  await handler({ method: 'POST', body: { email: 'new@example.org', password: 'long-enough', invite_token: 'tok' } }, res)
  return out
}

beforeAll(() => {
  process.env.REACT_APP_SUPABASE_URL = 'http://x'
  process.env.REACT_APP_SUPABASE_SERVICE_KEY = 'service'
})

test('a pending invite completes', async () => {
  mockInvite = { id: 'i1', org_id: 'o1', role: 'admin', full_name: 'New Person', status: 'pending' }
  const out = await call()
  expect(out.code).toBe(200)
  expect(out.body.success).toBe(true)
})

test.each(['accepted', 'cancelled', 'expired'])('a %s invite is refused', async status => {
  mockInvite = { id: 'i1', org_id: 'o1', role: 'admin', full_name: 'New Person', status }
  const out = await call()
  expect(out.code).toBe(400)
  expect(out.body.error).toMatch(/Invalid or expired invite/)
})

// The approval rule matches claim_invite_profile(): user_profiles defaults
// approval_status to 'approved', so this route used to skip approval.
describe('approval', () => {
  beforeEach(() => { lastUpsert = null; mockApprovers = 0 })

  test('a staff invitee waits for approval', async () => {
    mockInvite = { id: 'i1', org_id: 'o1', role: 'staff', full_name: 'New Person', status: 'pending' }
    mockApprovers = 2
    expect((await call()).code).toBe(200)
    expect(lastUpsert).toMatchObject({ role: 'staff', approval_status: 'pending', approved_at: null })
  })

  test('an admin invitee waits when the organisation already has an approver', async () => {
    mockInvite = { id: 'i1', org_id: 'o1', role: 'admin', full_name: 'New Person', status: 'pending' }
    mockApprovers = 1
    await call()
    expect(lastUpsert.approval_status).toBe('pending')
  })

  test("the organisation's first admin is approved", async () => {
    mockInvite = { id: 'i1', org_id: 'o1', role: 'admin', full_name: 'New Person', status: 'pending' }
    mockApprovers = 0
    await call()
    expect(lastUpsert.approval_status).toBe('approved')
  })

  test('an invite with no role becomes staff, not admin', async () => {
    mockInvite = { id: 'i1', org_id: 'o1', role: null, full_name: 'New Person', status: 'pending' }
    mockApprovers = 0
    await call()
    expect(lastUpsert).toMatchObject({ role: 'staff', approval_status: 'pending' })
  })
})
