import {
  sortRecipientsProblemsFirst, recipientStatusLabel, recipientProblemReason,
  maskEmail, maskPhone, contactLine, buildRecipientsCsv, buildLogCsv, htmlToText,
  birthdayContents, toLogEntries, filterEntries, summariseEntries, deliverySummary,
  buildRecipientSearchIndex, buildRecipientFactsById, countsEquation, entryChip,
  recipientCounts, filterRecipients, resendTargets, dominantFailure, isProblemStatus,
} from './messagesLogShared'

const RECIPIENTS = [
  { display_name: 'Zara Sent', email: 'zara@example.org', status: 'sent', sent_at: '2026-12-10T20:34:00Z' },
  { display_name: 'Anna Failed', email: 'anna@example.org', status: 'failed', error: '429 Too Many Requests' },
  { display_name: 'Mia NoEmail', parent_phone: '07700900123', status: 'skipped_no_email' },
  { display_name: 'Ollie OptedOut', email: 'ollie@example.org', status: 'skipped_opted_out' },
  { display_name: 'Pete Pending', email: 'pete@example.org', status: 'pending' },
]

describe('sortRecipientsProblemsFirst', () => {
  it('puts failed, then no-email, then opted-out, then pending, then sent', () => {
    const sorted = sortRecipientsProblemsFirst(RECIPIENTS)
    expect(sorted.map(r => r.display_name)).toEqual([
      'Anna Failed', 'Mia NoEmail', 'Ollie OptedOut', 'Pete Pending', 'Zara Sent',
    ])
  })

  it('sorts by name inside a band and tolerates empty input', () => {
    const sorted = sortRecipientsProblemsFirst([
      { display_name: 'Beth', status: 'sent' },
      { display_name: 'Adam', status: 'sent' },
    ])
    expect(sorted.map(r => r.display_name)).toEqual(['Adam', 'Beth'])
    expect(sortRecipientsProblemsFirst(null)).toEqual([])
  })
})

describe('recipientStatusLabel', () => {
  it('never calls a WhatsApp share delivered', () => {
    expect(recipientStatusLabel({ status: 'shared' }, 'whatsapp')).toBe('Shared on WhatsApp')
    expect(recipientStatusLabel({ status: 'shared' }, 'copy')).toBe('Copied')
    expect(recipientStatusLabel({ status: 'sent' }, 'email')).toBe('Delivered')
    expect(recipientStatusLabel({ status: 'skipped_no_email' }, 'email')).toBe('No email on file')
  })
})

describe('recipientProblemReason', () => {
  it('explains failures in plain English', () => {
    expect(recipientProblemReason(RECIPIENTS[1])).toMatch(/mail service was busy/i)
    expect(recipientProblemReason(RECIPIENTS[2])).toMatch(/phone number is recorded/i)
    expect(recipientProblemReason(RECIPIENTS[0])).toBe('')
  })
})

describe('masking', () => {
  it('masks email local parts and phone numbers', () => {
    expect(maskEmail('jane.doe@example.org')).toBe('j•••@example.org')
    expect(maskEmail('')).toBe('')
    expect(maskPhone('07700 900123')).toBe('•••123')
    expect(maskPhone('')).toBe('')
  })

  it('contactLine respects the viewer permission', () => {
    const r = { email: 'jane@example.org', parent_phone: '07700900123' }
    expect(contactLine(r, true)).toBe('jane@example.org · 07700900123')
    expect(contactLine(r, false)).toBe('j•••@example.org · •••123')
  })
})

describe('buildRecipientsCsv', () => {
  it('exports problems first with masked contacts when not permitted', () => {
    const csv = buildRecipientsCsv(RECIPIENTS, {
      channel: 'email', canSeeContacts: false,
      orgName: 'Riverside Youth Club', message: 'Reminder', session: 'Tuesday Youth Club', sentAt: '2026-12-10T20:33:00Z',
    })
    const lines = csv.split('\n')
    expect(lines[0]).toBe('Organisation,Message,Session,Sent,Recipient,Channel,Status,Reason,Time,Contact')
    expect(lines[1]).toContain('Anna Failed')
    expect(lines[1]).toContain('a•••@example.org')
    expect(csv).not.toContain('anna@example.org')
    expect(lines[5]).toContain('Zara Sent')
  })

  it('quotes cells containing commas', () => {
    const csv = buildRecipientsCsv([{ display_name: 'Smith, Jo', status: 'sent' }], { channel: 'email', canSeeContacts: true })
    expect(csv).toContain('"Smith, Jo"')
  })
})

describe('htmlToText', () => {
  it('strips tags and decodes entities', () => {
    expect(htmlToText('<p>Hi Tom &amp; Jo,</p><p>Line<br />two</p>')).toBe('Hi Tom & Jo,\nLine\ntwo')
  })
})

describe('birthdayContents', () => {
  const child = { first_name: 'Emmanuel', date_of_birth: '2013-12-12', parent_name: 'Grace Ade' }
  it('rebuilds the parent email as sent on the send day', () => {
    const out = birthdayContents({
      row: { channel: 'email', recipient: 'parent', sent_at: '2026-12-10T10:00:00Z', sent_by_name: 'Moe' },
      child, orgName: 'Riverside Youth Club',
    })
    expect(out.subject).toBe('Happy birthday, Emmanuel! 🎂')
    expect(out.body).toContain('Hi Grace,')
    expect(out.body).toContain('Emmanuel turns 13 on Saturday 12 December')
  })

  it('rebuilds the WhatsApp wording', () => {
    const out = birthdayContents({
      row: { channel: 'whatsapp', recipient: 'parent', sent_at: '2026-12-10T10:00:00Z' },
      child, orgName: 'Riverside Youth Club',
    })
    expect(out.body).toContain('Emmanuel turns 13 on Saturday')
  })

  it('rebuilds direct-to-young-person wording', () => {
    const out = birthdayContents({
      row: { channel: 'whatsapp', recipient: 'young_person', sent_at: '2026-12-12T10:00:00Z' },
      child, orgName: 'Riverside Youth Club',
    })
    expect(out.body).toContain('Hi Emmanuel! 🎂 Happy 13th birthday from all of us at Riverside Youth Club')
  })
})

describe('toLogEntries + filterEntries + summariseEntries', () => {
  const entries = toLogEntries({
    broadcasts: [{
      id: 'b1', session_id: 's1', sender_id: 'u1', subject: 'Reminder: Tuesday Youth Club',
      body: 'See you there.', channel: 'email', audience: 'everyone', status: 'sent',
      recipient_count: 74, emailed_count: 62, failed_count: 0, skipped_count: 12,
      created_at: '2026-12-10T20:33:00Z', last_sent_at: '2026-12-10T22:21:00Z',
    }],
    birthdays: [{
      id: 'bd1', child_id: 'c1', channel: 'whatsapp', recipient: 'parent', status: 'shared',
      sent_at: '2026-12-11T01:23:00Z', sent_by_name: 'Moe', created_at: '2026-12-11T01:23:00Z',
    }],
    sessionsById: { s1: { title: 'Tuesday Youth Club', session_date: '2026-12-08' } },
    childrenById: { c1: { first_name: 'Emmanuel', last_name: 'Ade', date_of_birth: '2013-12-12', parent_name: 'Grace Ade' } },
    senderNames: { u1: 'Moe Elkateep' },
    orgName: 'Riverside Youth Club',
  })

  it('merges newest first with delivery counts', () => {
    expect(entries.map(e => e.id)).toEqual(['birthday:bd1', 'broadcast:b1'])
    expect(deliverySummary(entries[1])).toBe('62 delivered · 12 skipped')
    expect(deliverySummary(entries[0])).toBe('1 shared on WhatsApp')
  })

  it('filters by kind, status and search', () => {
    expect(filterEntries(entries, { kind: 'broadcast' })).toHaveLength(1)
    // Skipped is not a problem: 12 skipped and 0 failed needs no action.
    expect(filterEntries(entries, { status: 'needs_action' })).toHaveLength(0)
    expect(filterEntries(entries, { status: 'problems' })).toHaveLength(0)
    expect(filterEntries(entries, { status: 'skipped' })).toHaveLength(1)
    expect(filterEntries(entries, { status: 'shared' })).toHaveLength(1)
    expect(filterEntries(entries, { status: 'delivered' })).toHaveLength(1)
    expect(filterEntries(entries, { channel: 'whatsapp' })).toHaveLength(1)
    expect(filterEntries(entries, { search: 'emmanuel' })).toHaveLength(1)
    expect(filterEntries(entries, { search: 'tuesday' })).toHaveLength(1)
    expect(filterEntries(entries, { search: 'nobody' })).toHaveLength(0)
  })

  it('finds broadcasts by recipient name via resolved ids', () => {
    const out = filterEntries(entries, { search: 'grace', recipientMatchIds: new Set(['b1']) })
    expect(out.map(e => e.id)).toContain('broadcast:b1')
  })

  it('summarises with reconciling buckets; skipped is never a problem', () => {
    const stats = summariseEntries(entries)
    expect(stats.messages).toBe(2)
    expect(stats.recipients).toBe(75)
    expect(stats.delivered).toBe(62)
    expect(stats.failed).toBe(0)
    expect(stats.skipped).toBe(12)
    expect(stats.shared).toBe(1)
    expect(stats.problems).toBe(0)
    expect(stats.delivered + stats.failed + stats.skipped + stats.shared + stats.pending).toBe(stats.recipients)
    expect(countsEquation(stats)).toBe('75 recipients = 62 delivered + 0 failed + 12 skipped + 1 shared')
  })
})

describe('recipient search', () => {
  const recipientRows = [
    { broadcast_id: 'b1', display_name: 'Amara Osei', parent_name: 'Mrs Osei', child_name: 'Amara Osei', first_name: 'Mrs', email: 'amara.osei@example.org' },
    { broadcast_id: 'b1', display_name: 'Tom Reed', parent_name: 'Jo Reed', child_name: 'Tom Reed', first_name: 'Jo', email: 'jo.reed@example.org' },
    { broadcast_id: 'b2', display_name: 'Nia Brown', parent_name: 'Sam Brown', child_name: 'Nia Brown', first_name: 'Sam', email: 'sam.brown@example.org' },
    { display_name: 'No Broadcast', email: 'nobody@example.org' },
  ]
  const indexedEntries = toLogEntries({
    broadcasts: [{
      id: 'b1', session_id: 's1', sender_id: 'u1', subject: 'Reminder: Tuesday Youth Club',
      body: 'See you there.', channel: 'email', audience: 'everyone', status: 'sent',
      recipient_count: 2, emailed_count: 2, failed_count: 0, skipped_count: 0,
      created_at: '2026-12-10T20:33:00Z', last_sent_at: '2026-12-10T22:21:00Z',
    }],
    birthdays: [{
      id: 'bd1', child_id: 'c1', channel: 'email', recipient: 'parent', status: 'sent',
      sent_at: '2026-12-11T01:23:00Z', sent_by_name: 'Moe', created_at: '2026-12-11T01:23:00Z',
    }],
    sessionsById: { s1: { title: 'Tuesday Youth Club', session_date: '2026-12-08' } },
    childrenById: { c1: { first_name: 'Emmanuel', last_name: 'Ade', date_of_birth: '2013-12-12', parent_name: 'Grace Ade', parent_email: 'grace.ade@example.org' } },
    senderNames: { u1: 'Moe Elkateep' },
    orgName: 'Riverside Youth Club',
    recipientSearchById: buildRecipientSearchIndex(recipientRows),
  })

  it('builds a per-broadcast index with names and emails apart', () => {
    const index = buildRecipientSearchIndex(recipientRows)
    expect(index.get('b1').names).toContain('amara osei')
    expect(index.get('b1').names).toContain('mrs osei')
    expect(index.get('b1').emails).toContain('amara.osei@example.org')
    expect(index.get('b1').names).not.toContain('@')
    expect(index.get('b2').names).toContain('nia brown')
    expect(index.size).toBe(2)
    expect(buildRecipientSearchIndex(null).size).toBe(0)
  })

  it('finds a broadcast by recipient name', () => {
    expect(filterEntries(indexedEntries, { search: 'amara' }).map(e => e.id)).toEqual(['broadcast:b1'])
    expect(filterEntries(indexedEntries, { search: 'mrs osei' }).map(e => e.id)).toEqual(['broadcast:b1'])
    expect(filterEntries(indexedEntries, { search: 'reed' }).map(e => e.id)).toEqual(['broadcast:b1'])
    expect(filterEntries(indexedEntries, { search: 'nia' })).toHaveLength(0)
  })

  it('finds a broadcast by recipient email only when contacts are visible', () => {
    expect(filterEntries(indexedEntries, { search: 'amara.osei@', canSeeContacts: true }).map(e => e.id)).toEqual(['broadcast:b1'])
    expect(filterEntries(indexedEntries, { search: 'amara.osei@example.org', canSeeContacts: true })).toHaveLength(1)
    // Masked viewers must not be able to confirm an address by searching it,
    // while name search keeps working for them.
    expect(filterEntries(indexedEntries, { search: 'amara.osei@', canSeeContacts: false })).toHaveLength(0)
    expect(filterEntries(indexedEntries, { search: 'example.org', canSeeContacts: false })).toHaveLength(0)
    expect(filterEntries(indexedEntries, { search: 'amara', canSeeContacts: false })).toHaveLength(1)
  })

  it('finds birthday wishes by young person name, and by parent email only when permitted', () => {
    expect(filterEntries(indexedEntries, { search: 'emmanuel' }).map(e => e.id)).toEqual(['birthday:bd1'])
    expect(filterEntries(indexedEntries, { search: 'grace.ade@', canSeeContacts: true }).map(e => e.id)).toEqual(['birthday:bd1'])
    expect(filterEntries(indexedEntries, { search: 'grace.ade@', canSeeContacts: false })).toHaveLength(0)
  })
})


describe('reconciliation and honest chips (13 Dec redesign)', () => {
  const mk = (over) => toLogEntries({
    broadcasts: [{
      id: 'b1', session_id: 's1', sender_id: 'u1', subject: 'Christmas party',
      body: 'Tickets.', channel: 'email', audience: 'everyone', status: 'sent',
      recipient_count: 62, emailed_count: 8, failed_count: 52, skipped_count: 2,
      created_at: '2026-12-12T09:02:00Z', last_sent_at: '2026-12-12T09:02:00Z',
      ...over,
    }],
    sessionsById: { s1: { title: 'Saturday Club' } },
    senderNames: { u1: 'Moe' },
    orgName: 'Solidarity Sports',
  })[0]

  it('the 62: failures dominate the chip and the equation reconciles', () => {
    const e = mk({})
    expect(e.problems).toBe(52)
    expect(entryChip(e)).toEqual({ label: '52 failed', tone: 'red' })
    expect(deliverySummary(e)).toBe('8 delivered · 52 failed · 2 skipped')
    expect(e.deliveredCount + e.failedCount + e.skippedCount + e.sharedCount + e.pendingCount).toBe(62)
  })

  it("Moe's screenshot recounted: delivered + skipped is calm, not problems", () => {
    const e = mk({ recipient_count: 3, emailed_count: 1, failed_count: 0, skipped_count: 2 })
    expect(e.problems).toBe(0)
    expect(entryChip(e)).toEqual({ label: '2 skipped', tone: 'grey' })
    expect(isProblemStatus('skipped_no_email')).toBe(false)
    expect(isProblemStatus('failed')).toBe(true)
  })

  it('green only when everyone delivered; one failure is amber', () => {
    expect(entryChip(mk({ recipient_count: 6, emailed_count: 6, failed_count: 0, skipped_count: 0 })))
      .toEqual({ label: 'Delivered', tone: 'green' })
    expect(entryChip(mk({ recipient_count: 12, emailed_count: 10, failed_count: 1, skipped_count: 1 })))
      .toEqual({ label: '1 failed', tone: 'amber' })
  })

  it('pending is derived so buckets always sum to recipients', () => {
    const e = mk({ recipient_count: 10, emailed_count: 6, failed_count: 1, skipped_count: 1 })
    expect(e.pendingCount).toBe(2)
    expect(entryChip(e).label).toBe('1 failed')
  })

  it('WhatsApp broadcasts count shared, never delivered', () => {
    const e = mk({ channel: 'whatsapp', recipient_count: 5, emailed_count: 0, failed_count: 0, skipped_count: 1 })
    expect(e.sharedCount).toBe(4)
    expect(e.deliveredCount).toBe(0)
    expect(entryChip(e)).toEqual({ label: '1 skipped', tone: 'grey' })
    expect(deliverySummary(e)).toContain('4 shared on WhatsApp')
  })

  it('recipient rows give exact counts and reasons when loaded', () => {
    const rows = [
      { broadcast_id: 'b1', status: 'sent', email: 'a@example.org' },
      { broadcast_id: 'b1', status: 'failed', email: 'b@example.org', error: '403 domain not verified' },
      { broadcast_id: 'b1', status: 'skipped_no_email' },
      { broadcast_id: 'b1', status: 'skipped_no_email' },
    ]
    const facts = buildRecipientFactsById(rows)
    expect(facts.get('b1').counts).toEqual({ recipients: 4, delivered: 1, failed: 1, skipped: 2, shared: 0, pending: 0 })
    expect(facts.get('b1').skipReason).toBe('no email on file')
    expect(facts.get('b1').failure.domain).toBe(true)
    const e = toLogEntries({
      broadcasts: [{
        id: 'b1', session_id: 's1', subject: 'Reminder', channel: 'email', audience: 'everyone',
        recipient_count: 4, emailed_count: 1, failed_count: 1, skipped_count: 2,
        created_at: '2026-12-12T14:12:00Z',
      }],
      sessionsById: { s1: { title: 'Horse racing' } },
      recipientFactsById: facts,
      orgName: 'Solidarity Sports',
    })[0]
    expect(deliverySummary(e)).toBe('1 delivered · 1 failed · 2 skipped — no email on file')
  })

  it('date filter windows entries', () => {
    const list = toLogEntries({
      broadcasts: [
        { id: 'new', subject: 'New', channel: 'email', recipient_count: 1, emailed_count: 1, failed_count: 0, skipped_count: 0, created_at: '2026-12-12T09:00:00Z' },
        { id: 'old', subject: 'Old', channel: 'email', recipient_count: 1, emailed_count: 1, failed_count: 0, skipped_count: 0, created_at: '2026-11-01T09:00:00Z' },
      ],
      orgName: 'Solidarity Sports',
    })
    const now = new Date('2026-12-13T00:00:00Z')
    expect(filterEntries(list, { days: 30, now })).toHaveLength(1)
    expect(filterEntries(list, { days: null, now })).toHaveLength(2)
  })

  it('log CSV reconciles per row', () => {
    const csv = buildLogCsv([mk({})], { orgName: 'Solidarity Sports' })
    const lines = csv.split('\n')
    expect(lines[0]).toContain('Recipients,Delivered,Failed,Skipped,Shared,Still to send')
    expect(lines[1]).toContain(',62,8,52,2,0,0')
  })
})

describe('detail recipient filtering and resend targeting', () => {
  it('filters by status pill and search, email only when contacts visible', () => {
    expect(filterRecipients(RECIPIENTS, { status: 'failed' }).map(r => r.display_name)).toEqual(['Anna Failed'])
    expect(filterRecipients(RECIPIENTS, { status: 'skipped' })).toHaveLength(2)
    expect(filterRecipients(RECIPIENTS, { search: 'anna@example', canSeeContacts: true })).toHaveLength(1)
    expect(filterRecipients(RECIPIENTS, { search: 'anna@example', canSeeContacts: false })).toHaveLength(0)
    expect(filterRecipients(RECIPIENTS, { search: 'anna', canSeeContacts: false })).toHaveLength(1)
  })

  it('resend targets failed and pending only — never delivered or skipped', () => {
    expect(resendTargets(RECIPIENTS).map(r => r.display_name).sort()).toEqual(['Anna Failed', 'Pete Pending'])
    expect(recipientCounts(RECIPIENTS)).toEqual({ recipients: 5, delivered: 1, failed: 1, skipped: 2, shared: 0, pending: 1 })
  })

  it('dominant failure names the cause and flags domain rejections', () => {
    const f = dominantFailure([
      { status: 'failed', error: '403 sending domain not verified' },
      { status: 'failed', error: '403 sending domain not verified' },
      { status: 'failed', error: '429 too many requests' },
      { status: 'sent' },
    ])
    expect(f.total).toBe(3)
    expect(f.domain).toBe(true)
    expect(dominantFailure([{ status: 'sent' }])).toBeNull()
  })
})
