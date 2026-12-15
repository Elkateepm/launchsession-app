import { newToken, tokenHash, sendDetailsChecks } from './detailsCheckSend'

// A tiny stand-in for the service-role client: records writes, answers reads.
function fakeAdmin({ children, insertError = null, sendOk = true }) {
  const log = { inserts: [], updates: [], invokes: [] }
  const from = table => {
    const q = { table, filters: {} }
    const chain = {
      select: () => chain,
      eq: (k, v) => { q.filters[k] = v; return chain },
      in: (k, v) => { q.filters[k] = v; return chain },
      maybeSingle: async () => ({ data: table === 'organisations' ? { id: 'o1', name: 'Riverside', primary_color: '#123456' } : null }),
      single: async () => ({ data: insertError ? null : { id: `r${log.inserts.length}` }, error: insertError }),
      insert: row => { log.inserts.push({ table, row }); return chain },
      update: patch => { log.updates.push({ table, patch, filters: q.filters }); return chain },
      then: (resolve) => resolve({ data: table === 'children' ? children.filter(c => q.filters.id.includes(c.id)) : null }),
    }
    return chain
  }
  return {
    log,
    from,
    functions: { invoke: async (name, opts) => { log.invokes.push({ name, opts }); return { data: { results: [{ ok: sendOk }] }, error: null } } },
  }
}

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

test('tokens are long, url-safe and stored only as a hash', () => {
  const t = newToken()
  expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
  expect(newToken()).not.toBe(t)
  expect(tokenHash(t)).toMatch(/^[0-9a-f]{64}$/)
})

test('sends to people with an email, skips the rest, never stores the token itself', async () => {
  const admin = fakeAdmin({ children: [
    { id: A, org_id: 'o1', first_name: 'Ada', parent_email: 'sam@example.org', active: true },
    { id: B, org_id: 'o1', first_name: 'Bo', parent_email: null, active: true },
  ] })
  const r = await sendDetailsChecks(admin, { orgId: 'o1', childIds: [A, B, 'not-an-id'], reason: 'bulk', sentBy: 'u1', sentByName: 'Jo' })
  expect(r).toMatchObject({ sent: 1, skipped: 1, failed: 0 })
  const claim = admin.log.inserts.find(i => i.table === 'details_check_requests').row
  expect(claim).toMatchObject({ org_id: 'o1', child_id: A, reason: 'bulk', status: 'sending', sent_by: 'u1' })
  expect(claim.token_hash).toMatch(/^[0-9a-f]{64}$/)
  const email = admin.log.invokes[0].opts.body
  expect(email.recipients).toEqual([{ email: 'sam@example.org' }])
  expect(email.body_html).toMatch(/\/update-details\/[A-Za-z0-9_-]{43}/)
  expect(email.body_html).not.toContain(claim.token_hash)
  // The older link is closed first, then this one is marked sent.
  expect(admin.log.updates[0]).toMatchObject({ patch: { status: 'replaced' }, filters: { child_id: A, status: 'sent' } })
  expect(admin.log.updates.at(-1).patch.status).toBe('sent')
})

test('a failed email leaves the link unusable', async () => {
  const admin = fakeAdmin({ children: [{ id: A, org_id: 'o1', first_name: 'Ada', parent_email: 'sam@example.org', active: true }], sendOk: false })
  const r = await sendDetailsChecks(admin, { orgId: 'o1', childIds: [A], reason: 'staff' })
  expect(r).toMatchObject({ sent: 0, failed: 1 })
  expect(admin.log.updates.at(-1).patch).toEqual({ status: 'failed' })
})

test('someone already sending to them is a skip, not a second email', async () => {
  const admin = fakeAdmin({ children: [{ id: A, org_id: 'o1', first_name: 'Ada', parent_email: 'sam@example.org', active: true }], insertError: { code: '23505' } })
  const r = await sendDetailsChecks(admin, { orgId: 'o1', childIds: [A], reason: 'staff' })
  expect(r.results[0]).toEqual({ id: A, outcome: 'skipped', why: 'already_sending' })
  expect(admin.log.invokes).toHaveLength(0)
})
