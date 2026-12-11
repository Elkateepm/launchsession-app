import {
  audienceCounts, broadcastBodyHtml, broadcastCountsLine, broadcastLastActivity, buildShareMessage,
  canSendBroadcast, findDuplicateBroadcast, isIncluded, normaliseUkPhone,
  pickerRows, plainFailureReason, recipientName, sessionFacts, templatePrefill,
  validateBroadcast, whatsappPersonLink, whatsappShareLink,
} from './sessionBroadcast'

const session = {
  id: 's1', title: 'Swimming Session', session_date: '2026-12-10',
  start_time: '16:30:00', end_time: '17:30:00', location: 'Watford Leisure Centre',
}

const parent = (id, over = {}) => ({
  person_key: `child:${id}`, email: `${id}@example.org`, first_name: 'Pat',
  display_name: `Child ${id}`, source: 'parent', child_id: id,
  child_name: `Child ${id}`, parent_name: 'Pat Parent', parent_phone: '07700 900123',
  register_status: 'expected', has_email: true, suppressed: false, included: true, ...over,
})
const team = (id, source = 'staff', over = {}) => ({
  person_key: `staff:${id}`, email: `${id}@example.org`, first_name: 'Sam',
  display_name: `Team ${id}`, source, child_id: null, child_name: null,
  parent_name: null, parent_phone: null, register_status: 'team',
  has_email: true, suppressed: false, included: true, ...over,
})

const people = [
  parent('c1'),
  parent('c2', { register_status: 'signed_in' }),
  parent('c3', { email: null, has_email: false }),
  parent('c4', { email: 'c1@example.org' }), // sibling sharing an inbox
  parent('c5', { suppressed: true }),
  parent('c6', { register_status: 'absent' }),
  team('t1'),
  team('t2', 'volunteer'),
]

test('canSendBroadcast: sender roles only, messaging module at edit level', () => {
  for (const role of ['owner', 'admin', 'manager', 'staff']) {
    expect(canSendBroadcast({ role, hasMessagingModule: true, messagingLevel: 'edit' })).toBe(true)
  }
  expect(canSendBroadcast({ role: 'volunteer', hasMessagingModule: true, messagingLevel: 'edit' })).toBe(false)
  expect(canSendBroadcast({ role: 'staff', hasMessagingModule: false, messagingLevel: 'edit' })).toBe(false)
  expect(canSendBroadcast({ role: 'staff', hasMessagingModule: true, messagingLevel: 'view' })).toBe(false)
  expect(canSendBroadcast({ role: 'staff', hasMessagingModule: true })).toBe(true)
})

test('sessionFacts formats date and time from the parts', () => {
  expect(sessionFacts(session)).toEqual({
    title: 'Swimming Session', date: 'Thursday, 10 December 2026',
    time: '16:30–17:30', venue: 'Watford Leisure Centre',
  })
})

test('templates prefill subject and body with the session facts', () => {
  const cancelled = templatePrefill('cancelled', session)
  expect(cancelled.subject).toContain('Swimming Session cancelled')
  expect(cancelled.body).toContain('Thursday, 10 December 2026')
  expect(cancelled.body).toContain('16:30–17:30')
  const reminder = templatePrefill('reminder', session)
  expect(reminder.body).toContain('Watford Leisure Centre')
  expect(templatePrefill('custom', session)).toEqual({ subject: '', body: '' })
})

test('isIncluded mirrors the audience rules, added people always in', () => {
  expect(isIncluded(parent('x'), 'expected')).toBe(true)
  expect(isIncluded(parent('x'), 'staff')).toBe(false)
  expect(isIncluded(parent('x', { register_status: 'signed_in' }), 'signed_in')).toBe(true)
  expect(isIncluded(parent('x'), 'signed_in')).toBe(false)
  expect(isIncluded(team('x'), 'staff')).toBe(true)
  expect(isIncluded(team('x'), 'expected')).toBe(false)
  expect(isIncluded(parent('x'), 'staff', ['child:x'])).toBe(true)
})

test('audienceCounts deduplicates inboxes and separates skips', () => {
  const c = audienceCounts(people, 'everyone')
  expect(c.familyCount).toBe(6)
  expect(c.staffCount).toBe(1)
  expect(c.volunteerCount).toBe(1)
  // c1 + c2 + c6 + t1 + t2 (c4 shares c1's inbox, c5 opted out, c3 no email)
  expect(c.willReceive).toBe(5)
  expect(c.optedOutCount).toBe(1)
  expect(c.noEmailCount).toBe(1)
  expect(c.noEmail[0].child_id).toBe('c3')
})

test('audienceCounts: signed-in only and staff only narrow correctly', () => {
  expect(audienceCounts(people, 'signed_in').willReceive).toBe(1)
  expect(audienceCounts(people, 'staff').willReceive).toBe(2)
  const withAdded = audienceCounts(people, 'staff', ['child:c3'])
  expect(withAdded.noEmailCount).toBe(1)
  expect(withAdded.addedCount).toBe(1)
})

test('pickerRows marks already-included people instead of double-counting', () => {
  const rows = pickerRows(people, 'everyone', ['child:c3'])
  expect(rows.find(r => r.person_key === 'child:c1').alreadyIncluded).toBe(true)
  expect(rows.find(r => r.person_key === 'child:c3').added).toBe(true)
  expect(rows.find(r => r.person_key === 'child:c3').alreadyIncluded).toBe(false)
})

test('WhatsApp links: share link encodes, person link normalises UK numbers', () => {
  expect(whatsappShareLink('Hello world & co')).toBe('https://wa.me/?text=Hello%20world%20%26%20co')
  expect(normaliseUkPhone('07700 900123')).toBe('447700900123')
  expect(normaliseUkPhone('+44 7700 900123')).toBe('447700900123')
  expect(normaliseUkPhone('00447700900123')).toBe('447700900123')
  expect(normaliseUkPhone('12345')).toBeNull()
  expect(normaliseUkPhone('')).toBeNull()
  expect(whatsappPersonLink('07700 900123', 'Hi')).toBe('https://wa.me/447700900123?text=Hi')
  expect(whatsappPersonLink('not a number', 'Hi')).toBeNull()
})

test('buildShareMessage joins subject and body, omits blanks', () => {
  expect(buildShareMessage({ subject: 'Hi', body: 'There' })).toBe('Hi\n\nThere')
  expect(buildShareMessage({ subject: '', body: 'There' })).toBe('There')
})

test('validateBroadcast guards the send', () => {
  const counts = audienceCounts(people, 'everyone')
  expect(validateBroadcast({ channel: 'email', subject: 'S', body: 'B', counts })).toBeNull()
  expect(validateBroadcast({ channel: 'email', subject: '', body: 'B', counts })).toMatch(/subject/)
  expect(validateBroadcast({ channel: 'email', subject: 'S', body: ' ', counts })).toMatch(/message/)
  expect(validateBroadcast({ channel: 'whatsapp', subject: '', body: 'B', counts })).toBeNull()
  const none = audienceCounts([parent('c3', { email: null, has_email: false })], 'everyone')
  expect(validateBroadcast({ channel: 'email', subject: 'S', body: 'B', counts: none })).toMatch(/email address/)
})

test('broadcastBodyHtml escapes markup and keeps paragraphs', () => {
  const html = broadcastBodyHtml('Hello <script>x</script>\n\n**Bold** line\nsecond line')
  expect(html).not.toContain('<script>')
  expect(html).toContain('&lt;script&gt;')
  expect(html).toContain('<strong>Bold</strong>')
  expect(html).toContain('<br />')
})

test('plainFailureReason turns mail-service errors into actions', () => {
  expect(plainFailureReason('429: {"message":"Too many requests. You can only make 10 requests per second."}')).toMatch(/mail service was busy/)
  expect(plainFailureReason('503: service unavailable')).toMatch(/mail service had a problem/)
  expect(plainFailureReason('422: invalid email address')).toMatch(/looks invalid/)
  expect(plainFailureReason('No result returned')).toMatch(/did not confirm/)
  expect(plainFailureReason('')).toMatch(/could not be delivered/)
})

test('broadcastCountsLine always reconciles to the recipient count', () => {
  // The Riverside test broadcast: 74 recipients, 10 emailed, 52 failed,
  // 12 skipped. The old history line dropped the 52.
  expect(broadcastCountsLine({
    channel: 'email', recipient_count: 74, emailed_count: 10, failed_count: 52, skipped_count: 12,
  })).toBe('10 emailed · 52 failed · 12 skipped')
  expect(broadcastCountsLine({
    channel: 'email', recipient_count: 62, emailed_count: 62, failed_count: 0, skipped_count: 0,
  })).toBe('62 emailed')
  expect(broadcastCountsLine({
    channel: 'email', recipient_count: 74, emailed_count: 60, failed_count: 2, skipped_count: 12,
  })).toBe('60 emailed · 2 failed · 12 skipped')
  expect(broadcastCountsLine({
    channel: 'email', recipient_count: 10, emailed_count: 4, failed_count: 0, skipped_count: 1,
  })).toBe('4 emailed · 1 skipped · 5 still to send')
  expect(broadcastCountsLine({ channel: 'whatsapp', recipient_count: 74 })).toBe('74 people')
})

test('findDuplicateBroadcast spots an identical send inside 10 minutes', () => {
  const now = new Date('2026-12-10T20:35:00Z').getTime()
  const rows = [{
    audience: 'everyone', channel: 'email',
    subject: 'Reminder: Tuesday Youth Club', body: 'See you there.',
    created_at: '2026-12-10T20:33:19Z',
  }]
  const same = { audience: 'everyone', channel: 'email', subject: 'Reminder: Tuesday Youth Club', body: 'See you there.' }
  expect(findDuplicateBroadcast(rows, same, now)).toBe(rows[0])
  expect(findDuplicateBroadcast(rows, { ...same, body: 'Different words.' }, now)).toBeNull()
  expect(findDuplicateBroadcast(rows, { ...same, audience: 'expected' }, now)).toBeNull()
  expect(findDuplicateBroadcast(rows, { ...same, channel: 'whatsapp' }, now)).toBeNull()
  expect(findDuplicateBroadcast(rows, same, now + 11 * 60 * 1000)).toBeNull()
  expect(findDuplicateBroadcast([], same, now)).toBeNull()
})

test('findDuplicateBroadcast: a Retry failed refreshes the window', () => {
  // The live retest gap: sent 20:33, retried 22:20, identical message
  // composed 22:21 showed no warning because the window ran from
  // creation. It must run from the last send activity.
  const rows = [{
    audience: 'everyone', channel: 'email',
    subject: 'Reminder: Tuesday Youth Club', body: 'See you there.',
    created_at: '2026-12-10T20:33:19Z',
    sent_at: '2026-12-10T20:33:22Z',
    last_sent_at: '2026-12-10T22:20:30Z',
  }]
  const same = { audience: 'everyone', channel: 'email', subject: 'Reminder: Tuesday Youth Club', body: 'See you there.' }
  const oneMinuteAfterRetry = new Date('2026-12-10T22:21:30Z').getTime()
  expect(findDuplicateBroadcast(rows, same, oneMinuteAfterRetry)).toBe(rows[0])
  const elevenMinutesAfterRetry = new Date('2026-12-10T22:31:31Z').getTime()
  expect(findDuplicateBroadcast(rows, same, elevenMinutesAfterRetry)).toBeNull()
  // Rows recorded before last_sent_at existed fall back to sent_at.
  const legacy = [{ ...rows[0], last_sent_at: null }]
  expect(findDuplicateBroadcast(legacy, same, new Date('2026-12-10T20:40:00Z').getTime())).toBe(legacy[0])
  expect(broadcastLastActivity(rows[0])).toBe('2026-12-10T22:20:30Z')
  expect(broadcastLastActivity({ sent_at: '2026-12-10T20:33:22Z', created_at: '2026-12-10T20:33:19Z' })).toBe('2026-12-10T20:33:22Z')
  expect(broadcastLastActivity({ created_at: '2026-12-10T20:33:19Z' })).toBe('2026-12-10T20:33:19Z')
  expect(broadcastLastActivity(null)).toBeNull()
})

test('recipientName: people are named, email is the last resort', () => {
  expect(recipientName({ display_name: 'Priya Shah', email: 'priya@example.org' })).toBe('Priya Shah')
  expect(recipientName({ display_name: null, child_name: 'Amara Osei', email: null })).toBe('Amara Osei')
  expect(recipientName({ parent_name: 'Pat Parent', email: 'pat@example.org' })).toBe('Pat Parent')
  expect(recipientName({ first_name: 'Tom', email: 'tom@example.org' })).toBe('Tom')
  expect(recipientName({ email: 'tom@example.org' })).toBe('tom@example.org')
  expect(recipientName({}, 'Family')).toBe('Family')
  expect(recipientName(null)).toBe('Recipient')
})
