// The throttled sender the send-volunteer-broadcast edge function runs.
// Tested here against a mock mail service with Resend's real limit
// (10 requests per second): the 10 Dec 2026 Riverside broadcast lost 52
// of 62 emails to HTTP 429 because every send fired at once.

import { sendInBatches, isRetryable, callerRoleFromJwt, isServiceRoleCaller } from '../../supabase/functions/send-volunteer-broadcast/sendLogic.js'

const recipients = n => Array.from({ length: n }, (_, i) => ({ email: `parent-${i + 1}@riverside-demo.example` }))
const noSleep = () => Promise.resolve()

// Unsigned test JWTs: the edge platform verifies signatures before the
// handler runs; callerRoleFromJwt only reads the role claim.
const jwtWithRole = role => {
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
  return `Bearer ${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, aud: 'authenticated' })}.signature`
}

test('callerRoleFromJwt: reads the role claim, refuses anything malformed', () => {
  expect(callerRoleFromJwt(jwtWithRole('service_role'))).toBe('service_role')
  expect(callerRoleFromJwt(jwtWithRole('anon'))).toBe('anon')
  expect(callerRoleFromJwt(jwtWithRole('authenticated'))).toBe('authenticated')
  expect(callerRoleFromJwt('')).toBe('')
  expect(callerRoleFromJwt(null)).toBe('')
  expect(callerRoleFromJwt('Bearer not-a-jwt')).toBe('')
  expect(callerRoleFromJwt('Bearer a.!!!.c')).toBe('')
})

test('isServiceRoleCaller: only the service role may invoke the mail function', () => {
  expect(isServiceRoleCaller(jwtWithRole('service_role'))).toBe(true)
  // The public anon key and ordinary user sessions are refused: before
  // this gate, the anon key alone could send arbitrary mail from
  // hello@launchsession.co.uk (security quick-check H1, 10 Dec 2026).
  expect(isServiceRoleCaller(jwtWithRole('anon'))).toBe(false)
  expect(isServiceRoleCaller(jwtWithRole('authenticated'))).toBe(false)
  expect(isServiceRoleCaller(undefined)).toBe(false)
})

test('isRetryable: rate limits, server errors and network failures retry; bad addresses do not', () => {
  expect(isRetryable({ ok: false, status: 429 })).toBe(true)
  expect(isRetryable({ ok: false, status: 503 })).toBe(true)
  expect(isRetryable({ ok: false, networkError: true })).toBe(true)
  expect(isRetryable({ ok: false, status: 422 })).toBe(false)
  expect(isRetryable({ ok: false, status: 400 })).toBe(false)
  expect(isRetryable({ ok: true })).toBe(false)
})

test('62 recipients under a 10-per-second limit: every one is eventually sent', async () => {
  // A sliding one-second window over request starts, like Resend's.
  let now = 0
  const starts = []
  const sleep = ms => { now += ms; return Promise.resolve() }
  const sendOne = async () => {
    const inWindow = starts.filter(t => now - t < 1000).length
    starts.push(now)
    if (inWindow >= 10) return { ok: false, status: 429, error: '429: Too many requests' }
    return { ok: true }
  }
  const results = await sendInBatches(recipients(62), sendOne, { sleep })
  expect(results).toHaveLength(62)
  expect(results.every(r => r.ok)).toBe(true)
  // Order is preserved for the caller's per-recipient bookkeeping.
  expect(results[0].email).toBe('parent-1@riverside-demo.example')
  expect(results[61].email).toBe('parent-62@riverside-demo.example')
})

test('concurrency never exceeds the batch size', async () => {
  let inFlight = 0
  let peak = 0
  const sendOne = async () => {
    inFlight += 1
    peak = Math.max(peak, inFlight)
    await Promise.resolve()
    inFlight -= 1
    return { ok: true }
  }
  await sendInBatches(recipients(30), sendOne, { sleep: noSleep, batchSize: 5 })
  expect(peak).toBeLessThanOrEqual(5)
})

test('a 429 with Retry-After is honoured before the retry', async () => {
  const sleeps = []
  const sleep = ms => { sleeps.push(ms); return Promise.resolve() }
  let calls = 0
  const sendOne = async () => {
    calls += 1
    if (calls === 1) return { ok: false, status: 429, retryAfterMs: 2500, error: '429: slow down' }
    return { ok: true }
  }
  const results = await sendInBatches(recipients(1), sendOne, { sleep })
  expect(results[0]).toMatchObject({ ok: true, attempts: 2 })
  expect(sleeps).toContain(2500)
})

test('transient 5xx retries with backoff, then succeeds', async () => {
  const sleeps = []
  const sleep = ms => { sleeps.push(ms); return Promise.resolve() }
  let calls = 0
  const sendOne = async () => {
    calls += 1
    if (calls < 3) return { ok: false, status: 502, error: '502: bad gateway' }
    return { ok: true }
  }
  const results = await sendInBatches(recipients(1), sendOne, { sleep })
  expect(results[0]).toMatchObject({ ok: true, attempts: 3 })
  expect(sleeps).toEqual([1000, 2000])
})

test('permanent failures are recorded with their reason and not retried forever', async () => {
  const sendOne = async (r) => (r.email.includes('parent-2@')
    ? { ok: false, status: 422, error: '422: invalid email address' }
    : r.email.includes('parent-3@')
      ? { ok: false, status: 429, error: '429: Too many requests' }
      : { ok: true })
  const results = await sendInBatches(recipients(3), sendOne, { sleep: noSleep })
  expect(results[0]).toMatchObject({ ok: true, attempts: 1 })
  // A bad address fails once, with the reason kept for the delivery log.
  expect(results[1]).toMatchObject({ ok: false, attempts: 1, error: '422: invalid email address' })
  // A recipient the service keeps throttling stops after 3 attempts.
  expect(results[2]).toMatchObject({ ok: false, attempts: 3, error: '429: Too many requests' })
})

test('a throwing sender is treated as a retryable network failure', async () => {
  let calls = 0
  const sendOne = async () => {
    calls += 1
    if (calls === 1) throw new Error('socket hang up')
    return { ok: true }
  }
  const results = await sendInBatches(recipients(1), sendOne, { sleep: noSleep })
  expect(results[0]).toMatchObject({ ok: true, attempts: 2 })
})
