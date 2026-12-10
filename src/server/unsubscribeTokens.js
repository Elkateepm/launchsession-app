import { randomBytes, createHash } from 'crypto'

// Unsubscribe tokens.
//
// The link in each email used to carry the recipient row id. That id is
// readable by org members with messaging access (the delivery log lists
// recipients), so anyone who could see the log could unsubscribe other
// people. Now the link carries an opaque random token and only its
// SHA-256 hash is stored (unsubscribe_token_hash); the plaintext exists
// only in the recipient's own email. unsubscribe_by_token() resolves
// new links; the legacy id-based RPC remains for links already sent.

export function makeUnsubscribeToken() {
  return randomBytes(32).toString('base64url')
}

export function hashUnsubscribeToken(token) {
  return createHash('sha256').update(String(token), 'utf8').digest('hex')
}

/**
 * Mint a token per claimed recipient, persist only the hashes, and
 * return the recipients enriched with `unsub_token` for the edge
 * function. A retry mints fresh tokens: the earlier attempt failed to
 * send, so no live link is invalidated in practice.
 */
export async function attachUnsubscribeTokens(adminClient, table, claimed) {
  const enriched = claimed.map(c => ({ ...c, unsub_token: makeUnsubscribeToken() }))
  await Promise.all(enriched.map(c => adminClient
    .from(table)
    .update({ unsubscribe_token_hash: hashUnsubscribeToken(c.unsub_token) })
    .eq('id', c.id)))
  return enriched
}
