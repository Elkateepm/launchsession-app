import { orgIsReadOnly, refuseIfReadOnly, READ_ONLY_CODE } from './orgLock'

// Service-role client stand-in: org_write_locked() answers from `locked`,
// super_admins from `staff`.
function fakeAdmin({ locked = [], staff = [], rpcError = null } = {}) {
  const calls = []
  return {
    calls,
    rpc: async (fn, args) => {
      calls.push([fn, args])
      if (rpcError) return { data: null, error: rpcError }
      return { data: locked.includes(args.p_org_id), error: null }
    },
    from: (table) => {
      let id
      const q = {
        select: () => q,
        eq: (_k, v) => { id = v; return q },
        maybeSingle: async () => ({ data: table === 'super_admins' && staff.includes(id) ? { id } : null, error: null }),
      }
      return q
    },
  }
}

function fakeRes() {
  const res = { statusCode: null, body: null }
  res.status = (c) => { res.statusCode = c; return res }
  res.json = (b) => { res.body = b; return res }
  return res
}

test('an organisation whose plan is still running is not read-only', async () => {
  expect(await orgIsReadOnly(fakeAdmin(), 'org1', 'u1')).toBe(false)
})

test('a lapsed organisation is read-only for its members', async () => {
  const admin = fakeAdmin({ locked: ['org1'] })
  expect(await orgIsReadOnly(admin, 'org1', 'u1')).toBe(true)
  expect(admin.calls).toEqual([['org_write_locked', { p_org_id: 'org1' }]])
})

test('LaunchSession staff are never locked out, as in the database', async () => {
  expect(await orgIsReadOnly(fakeAdmin({ locked: ['org1'], staff: ['sa'] }), 'org1', 'sa')).toBe(false)
})

test('no organisation, nothing to lock', async () => {
  const admin = fakeAdmin({ locked: ['org1'] })
  expect(await orgIsReadOnly(admin, null, 'u1')).toBe(false)
  expect(admin.calls).toEqual([])
})

test('refuseIfReadOnly sends 403 with the code the app branches on', async () => {
  const res = fakeRes()
  expect(await refuseIfReadOnly(res, fakeAdmin({ locked: ['org1'] }), 'org1', 'u1')).toBe(true)
  expect(res.statusCode).toBe(403)
  expect(res.body.code).toBe(READ_ONLY_CODE)
  expect(res.body.error).toMatch(/read-only because its plan has ended/)
})

test('refuseIfReadOnly lets an active organisation through untouched', async () => {
  const res = fakeRes()
  expect(await refuseIfReadOnly(res, fakeAdmin(), 'org1', 'u1')).toBe(false)
  expect(res.statusCode).toBeNull()
})

test('if the plan cannot be checked, nothing is written (fails closed)', async () => {
  const res = fakeRes()
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
  expect(await refuseIfReadOnly(res, fakeAdmin({ rpcError: { message: 'timeout' } }), 'org1', 'u1')).toBe(true)
  quiet.mockRestore()
  expect(res.statusCode).toBe(503)
})
