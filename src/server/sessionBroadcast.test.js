// Recipient seeding for session broadcasts (src/server/sessionBroadcast.js).
// One row per inbox, skips recorded rather than dropped, and a retry can
// never mail anyone twice because rows are claimed before sending.

import { buildRecipientRows } from './sessionBroadcast'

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
