// Throttled, retrying delivery for the send-volunteer-broadcast edge
// function.
//
// Why this exists: the function used to fire every send at Resend at once
// (Promise.all over all recipients). Resend allows 10 requests per second,
// so a 62-person broadcast got 10 accepted and 52 rejected with HTTP 429
// (Riverside test, 10 Dec 2026). Sends now go in small concurrent batches
// with a pause between them, and a recipient the mail service turns away
// for rate or transient reasons is retried with backoff instead of being
// recorded as failed on the first attempt.
//
// Plain JS with injected dependencies (sendOne, sleep) so the Jest suite
// can exercise the exact code the edge function runs.

export const SEND_BATCH_SIZE = 8
export const SEND_BATCH_PAUSE_MS = 300
export const SEND_MAX_ATTEMPTS = 3
const BACKOFF_MS = [1000, 2000, 4000]
const MAX_PAUSE_MS = 2000
const MAX_RETRY_AFTER_MS = 10000

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * The `role` claim of a Supabase JWT, or '' when the token is missing or
 * malformed. Signature verification is the platform's job (verify_jwt
 * rejects forged tokens before the handler runs); this only reads the
 * claim so the handler can refuse callers that are not the service role.
 * The public anon key carries role=anon and user sessions role=
 * authenticated -- both must be refused by a function that sends mail.
 */
export function callerRoleFromJwt(authorizationHeader) {
  try {
    const bearer = String(authorizationHeader || '').replace(/^Bearer\s+/i, '')
    const payload = bearer.split('.')[1]
    if (!payload) return ''
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const json = typeof atob === 'function'
      ? atob(b64)
      : Buffer.from(b64, 'base64').toString('utf8')
    return JSON.parse(json)?.role || ''
  } catch {
    return ''
  }
}

export function isServiceRoleCaller(authorizationHeader) {
  return callerRoleFromJwt(authorizationHeader) === 'service_role'
}

/** Rate limits and server errors are worth another attempt; a 4xx that
 * says the address or payload is wrong will say it again. */
export function isRetryable(result) {
  if (!result || result.ok) return false
  if (result.networkError) return true
  return result.status === 429 || (result.status >= 500 && result.status <= 599)
}

function retryDelayMs(result, attempt) {
  const retryAfter = Number(result?.retryAfterMs)
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(retryAfter, MAX_RETRY_AFTER_MS)
  }
  return BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)]
}

/**
 * Send to every recipient, in batches, retrying transient failures.
 *
 * `sendOne(recipient)` resolves to `{ ok: true }` or
 * `{ ok: false, status?, retryAfterMs?, networkError?, error }` and must
 * not throw (the caller wraps its fetch). Returns one result per
 * recipient, in input order: `{ email, ok, error?, attempts }`.
 */
export async function sendInBatches(recipients, sendOne, opts = {}) {
  const batchSize = opts.batchSize || SEND_BATCH_SIZE
  const sleep = opts.sleep || defaultSleep
  const maxAttempts = opts.maxAttempts || SEND_MAX_ATTEMPTS
  let pauseMs = opts.pauseMs ?? SEND_BATCH_PAUSE_MS

  const results = new Array(recipients.length)
  let queue = recipients.map((recipient, index) => ({ recipient, index, attempts: 0 }))

  while (queue.length) {
    const batch = queue.slice(0, batchSize)
    queue = queue.slice(batchSize)
    const outcomes = await Promise.all(batch.map(async (item) => {
      item.attempts += 1
      let outcome
      try {
        outcome = await sendOne(item.recipient)
      } catch (e) {
        outcome = { ok: false, networkError: true, error: String(e?.message || e) }
      }
      return { item, outcome }
    }))

    let sawRateLimit = false
    const requeue = []
    for (const { item, outcome } of outcomes) {
      if (outcome?.ok) {
        results[item.index] = { email: item.recipient.email, ok: true, attempts: item.attempts }
      } else if (isRetryable(outcome) && item.attempts < maxAttempts) {
        if (outcome.status === 429) sawRateLimit = true
        requeue.push({ item, outcome })
      } else {
        results[item.index] = {
          email: item.recipient.email,
          ok: false,
          error: outcome?.error || 'No result returned',
          attempts: item.attempts,
        }
      }
    }

    // A rate limit means the pause is too short for the mail service's
    // current mood: back the whole sender off, not just the one retry.
    if (sawRateLimit) pauseMs = Math.min(pauseMs * 2, MAX_PAUSE_MS)

    if (requeue.length) {
      // Retries wait out their backoff (or the service's Retry-After)
      // before rejoining the front of the queue, so a throttled batch
      // cannot immediately re-trigger the limit it just hit.
      const wait = Math.max(...requeue.map(({ item, outcome }) => retryDelayMs(outcome, item.attempts)))
      await sleep(wait)
      queue = [...requeue.map(({ item }) => item), ...queue]
    } else if (queue.length) {
      await sleep(pauseMs)
    }
  }

  return results
}
