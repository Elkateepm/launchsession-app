import handler from '../../api/invite-volunteer'
import { deliverInvite } from './inviteDelivery'

const mockRpc = jest.fn()
const mockGenerate = jest.fn()
let mockLevels
jest.mock('./inviteDelivery', () => ({
  deliverInvite: jest.fn(async () => true),
  InviteReceiptError: class extends Error {},
}))
jest.mock('@supabase/supabase-js', () => ({
  createClient: (_url, _key, options) => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'sender' } } }),
      admin: { listUsers: async () => ({ data: { users: [] } }), generateLink: mockGenerate },
    },
    rpc: (name, args) => {
      if (name === 'org_write_locked') return { data: false }
      if (name === 'my_module_access') return { data: options?.global.headers.Authorization === 'Bearer test' ? mockLevels : null }
      return mockRpc(name, args)
    },
    from: table => {
      const q = {
        select: () => q, eq: () => q,
        maybeSingle: async () => ({ data: table === 'user_profiles'
          ? { org_id: 'org', role: 'admin' }
          : { email: 'sam@example.org', status: 'approved' } }),
        single: async () => ({ data: { name: 'Club' } }),
        upsert: async () => ({}),
      }
      return q
    },
  }),
}))

beforeEach(() => {
  jest.clearAllMocks()
  deliverInvite.mockResolvedValue(true)
  process.env.REACT_APP_SUPABASE_URL = 'test'
  process.env.REACT_APP_SUPABASE_ANON_KEY = 'test'
  process.env.REACT_APP_SUPABASE_SERVICE_KEY = 'test'
  mockLevels = { volunteers: 'edit', personal_details: 'edit' }
  mockGenerate.mockResolvedValue({ data: { user: { id: 'recipient' }, properties: { action_link: 'test' } } })
  mockRpc.mockResolvedValue({ error: null })
})

async function invite(extra) {
  const res = { status(code) { this.code = code; return this }, json(body) { this.body = body } }
  await handler({ method: 'POST', headers: { authorization: 'Bearer test' },
    body: { email: 'sam@example.org', name: 'Sam', org_id: 'org', role: 'volunteer', ...extra } }, res)
  return res.code
}

test('approval links the exact application before sending', async () => {
  expect(await invite({ application_id: 'application' })).toBe(200)
  expect(mockRpc).toHaveBeenCalledWith('attach_volunteer_details', expect.objectContaining({
    p_application_id: 'application', p_user_id: 'recipient', p_org_id: 'org', p_reviewer_id: 'sender',
  }))
  expect(deliverInvite).toHaveBeenCalledTimes(1)
})

test('direct invite details go only to private storage', async () => {
  expect(await invite({ volunteer_details: { occupation: ' Teacher ', postcode: 'eh1' } })).toBe(200)
  expect(mockRpc.mock.calls[0][1].p_details).toMatchObject({ occupation: 'Teacher', postcode: 'EH1' })
  expect(JSON.stringify(mockGenerate.mock.calls)).not.toContain('Teacher')
  expect(JSON.stringify(deliverInvite.mock.calls)).not.toContain('Teacher')
})

test('rejects a mismatched recipient, unexpected keys and insufficient permission before creating a link', async () => {
  expect(await invite({ application_id: 'application', email: 'other@example.org' })).toBe(409)
  expect(await invite({ volunteer_details: { application_notes: 'internal' } })).toBe(400)
  mockLevels.personal_details = 'view'
  expect(await invite({ application_id: 'application' })).toBe(403)
  expect(await invite({ volunteer_details: { occupation: 'Teacher' } })).toBe(403)
  expect(mockGenerate).not.toHaveBeenCalled()
})

test('an ordinary invite still works without personal details access', async () => {
  mockLevels.personal_details = 'none'
  expect(await invite({})).toBe(200)
  expect(mockRpc).not.toHaveBeenCalled()
})

test('does not email if the details could not be linked', async () => {
  mockRpc.mockResolvedValue({ error: { code: 'failed' } })
  expect(await invite({ application_id: 'application' })).toBe(500)
  expect(deliverInvite).not.toHaveBeenCalled()
})
