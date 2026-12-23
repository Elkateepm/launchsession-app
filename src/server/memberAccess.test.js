// memberAccessOk(): the API routes run with the service key, which skips the
// RESTRICTIVE member_access policy, so they must ask the database themselves.
let mockRpcResult = { data: true, error: null }
let mockRpcCalls = []
jest.mock('@supabase/supabase-js', () => ({
  createClient: (url, key, opts) => ({
    rpc: name => { mockRpcCalls.push({ name, auth: opts?.global?.headers?.Authorization }); return Promise.resolve(mockRpcResult) },
  }),
}))

const { memberAccessOk, MEMBER_ACCESS_REFUSED } = require('./apiGuards.js')

beforeEach(() => {
  process.env.REACT_APP_SUPABASE_URL = 'http://x'
  process.env.REACT_APP_SUPABASE_ANON_KEY = 'anon'
  mockRpcCalls = []
})

test('asks member_access_ok with the caller\'s own token', async () => {
  mockRpcResult = { data: true, error: null }
  expect(await memberAccessOk('tok')).toBe(true)
  expect(mockRpcCalls).toEqual([{ name: 'member_access_ok', auth: 'Bearer tok' }])
})

test.each([
  ['false', { data: false, error: null }],
  ['an error', { data: null, error: { message: 'boom' } }],
  ['null', { data: null, error: null }],
])('refuses when the database answers %s', async (_label, result) => {
  mockRpcResult = result
  expect(await memberAccessOk('tok')).toBe(false)
})

test('refuses with no token or no config, without asking', async () => {
  expect(await memberAccessOk('')).toBe(false)
  delete process.env.REACT_APP_SUPABASE_ANON_KEY
  expect(await memberAccessOk('tok')).toBe(false)
  expect(mockRpcCalls).toHaveLength(0)
})

test('the refusal says what to do', () => {
  expect(MEMBER_ACCESS_REFUSED.code).toBe('MEMBER_ACCESS')
})
