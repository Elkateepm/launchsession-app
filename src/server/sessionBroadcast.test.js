// Recipient seeding for session broadcasts (src/server/sessionBroadcast.js).
// One row per inbox, skips recorded rather than dropped, and a retry can
// never mail anyone twice because rows are claimed before sending.

import { buildRecipientRows, recentIdenticalSend, selectRetryable, summariseRecipients } from './sessionBroadcast'

const person = (over = {}) => ({
  person_key: 'child:c1', email: 'pat@example.org', first_name: 'Pat',
  source: 'parent', child_id: 'c1', child_name: 'Child One',
  parent_name: 'Pat Parent', parent_phone: '07700 900123',
  has_email: true, suppressed: false, included: true, ...over,
})

test('buildRecipientRows: pending for emailable, skips recorded', () => {
  const rows = buildRecipientRows([
    person(),
    person({ person_key: 'child:c2', child_id: 'c2', email: null, has_email: false }),
    person({ person_key: 'child:c3', child_id: 'c3', email: 'out@example.org', suppressed: true }),
    person({ person_key: 'child:c4', child_id: 'c4', included: false }),
  ], { broadcastId: 'b1', orgId: 'o1', channel: 'email' })
  expect(rows).toHaveLength(3)
  expect(rows[0]).toMatchObject({ status: 'pending', email: 'pat@example.org', broadcast_id: 'b1', org_id: 'o1' })
  expect(rows[1]).toMatchObject({ status: 'skipped_no_email', email: null, child_id: 'c2', parent_phone: '07700 900123' })
  expect(rows[2]).toMatchObject({ status: 'skipped_opted_out', email: 'out@example.org' })
})

test('buildRecipientRows: siblings share one inbox row', () => {
  const rows = buildRecipientRows([
    person(),
    person({ person_key: 'child:c9', child_id: 'c9', child_name: 'Child Nine' }),
  ], { broadcastId: 'b1', orgId: 'o1', channel: 'email' })
  expect(rows).toHaveLength(1)
})

test('buildRecipientRows: WhatsApp and copy record shared, not pending', () => {
  const rows = buildRecipientRows([person()], { broadcastId: 'b1', orgId: 'o1', channel: 'whatsapp' })
  expect(rows[0].status).toBe('shared')
})

test('buildRecipientRows: team members keep their resolved display name', () => {
  const rows = buildRecipientRows([
    person({
      person_key: 'staff:v1', source: 'volunteer', child_id: null, child_name: null,
      parent_name: null, parent_phone: null, first_name: 'Priya',
      display_name: 'Priya Shah', email: 'priya@example.org',
    }),
    person({ person_key: 'staff:s1', source: 'staff', child_id: null, child_name: null, parent_name: null, first_name: null, display_name: null, email: 'sam@example.org' }),
  ], { broadcastId: 'b1', orgId: 'o1', channel: 'email' })
  expect(rows[0]).toMatchObject({ display_name: 'Priya Shah', source: 'volunteer', status: 'pending' })
  // No resolved name anywhere: null, so the log falls back to the email.
  expect(rows[1].display_name).toBeNull()
  const s = summariseRecipients(rows.map(r => ({ ...r, status: 'failed', error: '429: Too many requests' })))
  expect(s.failedRecipients[0]).toMatchObject({ display_name: 'Priya Shah', email: 'priya@example.org' })
})

test('recentIdenticalSend: the guard window runs from last send activity', () => {
  const now = new Date('2026-12-10T22:21:30Z').getTime()
  const retried = {
    id: 'b1', created_at: '2026-12-10T20:33:19Z',
    sent_at: '2026-12-10T20:33:22Z', last_sent_at: '2026-12-10T22:20:30Z',
  }
  expect(recentIdenticalSend([retried], now)).toBe(retried)
  expect(recentIdenticalSend([retried], now + 2 * 60 * 1000)).toBeNull()
  const old = { id: 'b2', created_at: '2026-12-10T20:33:19Z', sent_at: '2026-12-10T20:33:22Z', last_sent_at: null }
  expect(recentIdenticalSend([old], now)).toBeNull()
  expect(recentIdenticalSend([], now)).toBeNull()
})

test('summariseRecipients lists failures with reasons and both skip kinds', () => {
  const s = summariseRecipients([
    { person_key: 'child:c1', status: 'sent', email: 'a@example.org' },
    { person_key: 'child:c2', status: 'failed', email: 'b@example.org', child_name: 'Child Two', error: '429: Too many requests' },
    { person_key: 'child:c3', status: 'skipped_no_email', email: null, child_name: 'Child Three', parent_phone: '07700 900123' },
    { person_key: 'child:c4', status: 'skipped_opted_out', email: 'd@example.org', child_name: 'Child Four' },
    { person_key: 'child:c5', status: 'pending', email: 'e@example.org' },
  ])
  expect(s.failedRecipients).toEqual([expect.objectContaining({ person_key: 'child:c2', error: '429: Too many requests' })])
  expect(s.skippedNoEmail.map(r => r.person_key)).toEqual(['child:c3'])
  expect(s.skippedOptedOut.map(r => r.person_key)).toEqual(['child:c4'])
})

test('selectRetryable: failures and unheld pendings only, never sent or in-flight', () => {
  const now = new Date('2026-12-10T20:40:00Z').getTime()
  const rows = [
    { id: 'sent', status: 'sent', claimed_at: '2026-12-10T20:33:00Z' },
    { id: 'failed', status: 'failed', claimed_at: null },
    { id: 'pending-free', status: 'pending', claimed_at: null },
    { id: 'pending-fresh-claim', status: 'pending', claimed_at: '2026-12-10T20:39:00Z' },
    { id: 'pending-stale-claim', status: 'pending', claimed_at: '2026-12-10T20:20:00Z' },
    { id: 'skipped', status: 'skipped_no_email', claimed_at: null },
    { id: 'opted-out', status: 'skipped_opted_out', claimed_at: null },
  ]
  expect(selectRetryable(rows, now).map(r => r.id)).toEqual(['failed', 'pending-free', 'pending-stale-claim'])
})
