import { makeUnsubscribeToken, hashUnsubscribeToken, attachUnsubscribeTokens } from './unsubscribeTokens.js'

test('tokens are opaque, unique and URL-safe; hashes are stable SHA-256 hex', () => {
  const a = makeUnsubscribeToken()
  const b = makeUnsubscribeToken()
  expect(a).not.toBe(b)
  expect(a).toMatch(/^[A-Za-z0-9_-]{40,}$/)
  expect(hashUnsubscribeToken(a)).toMatch(/^[0-9a-f]{64}$/)
  expect(hashUnsubscribeToken(a)).toBe(hashUnsubscribeToken(a))
  expect(hashUnsubscribeToken(a)).not.toBe(hashUnsubscribeToken(b))
  // The hash must not be the token (that was the old row-id design).
  expect(hashUnsubscribeToken(a)).not.toContain(a)
})

test('attachUnsubscribeTokens stores only hashes and returns plaintext once', async () => {
  const updates = []
  const adminClient = {
    from: () => ({
      update: (patch) => ({
        eq: async (col, id) => { updates.push({ id, patch }); return { error: null } },
      }),
    }),
  }
  const claimed = [{ id: 'r1', email: 'a@example.org' }, { id: 'r2', email: 'b@example.org' }]
  const out = await attachUnsubscribeTokens(adminClient, 'session_broadcast_recipients', claimed)
  expect(out[0].unsub_token).toBeTruthy()
  expect(out[0].unsub_token).not.toBe(out[1].unsub_token)
  expect(updates).toHaveLength(2)
  for (const u of updates) {
    expect(u.patch.unsubscribe_token_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(u.patch)).not.toContain(out.find(o => o.id === u.id).unsub_token)
  }
})
