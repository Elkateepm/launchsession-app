import {
  detailsCheckUrl, tokenFromPath, canEmailCheck, isAdult, checkState, isCheckDue, checkLine,
  changeRows, valueWords, detailsCheckEmail, CHECK_FIELDS, YEAR_MS,
} from './detailsCheck'

const NOW = Date.parse('2026-12-10T12:00:00Z')

test('the link carries only the token, and reads it back', () => {
  const token = 'a'.repeat(43)
  const url = detailsCheckUrl(token)
  expect(url).toBe(`https://app.launchsession.co.uk/update-details/${token}`)
  expect(tokenFromPath(new URL(url).pathname)).toBe(token)
  expect(tokenFromPath('/update-details/short')).toBe('')
  expect(tokenFromPath('/update-details/' + 'b'.repeat(43) + '/extra')).toBe('b'.repeat(43))
  expect(tokenFromPath('/register-child/x')).toBe('')
})

test('only a real email address can be sent a check', () => {
  expect(canEmailCheck({ parent_email: 'sam@example.org' })).toBe(true)
  expect(canEmailCheck({ parent_email: ' sam@example.org ' })).toBe(true)
  expect(canEmailCheck({ parent_email: 'sam' })).toBe(false)
  expect(canEmailCheck({ parent_email: null })).toBe(false)
  expect(canEmailCheck(null)).toBe(false)
})

test('18 or over is counted to the day, and a self sign-up is always an adult', () => {
  expect(isAdult({ date_of_birth: '2008-12-10' }, '2026-12-10')).toBe(true)
  expect(isAdult({ date_of_birth: '2008-12-11' }, '2026-12-10')).toBe(false)
  expect(isAdult({ date_of_birth: null }, '2026-12-10')).toBe(false)
  expect(isAdult({ self_registered: true }, '2026-12-10')).toBe(true)
})

test('last checked comes from confirmed and accepted checks only', () => {
  const rows = [
    { status: 'confirmed', created_at: '2025-01-01', submitted_at: '2025-01-03T10:00:00Z' },
    { status: 'applied', created_at: '2026-03-01', submitted_at: '2026-03-02T10:00:00Z', reviewed_at: '2026-03-04T10:00:00Z' },
    { status: 'dismissed', created_at: '2026-06-01', submitted_at: '2026-06-02T10:00:00Z' },
    { status: 'failed', created_at: '2026-07-01' },
  ]
  const s = checkState(rows, NOW)
  expect(s.lastChecked).toBe('2026-03-04T10:00:00Z')
  expect(s.open).toBe(null)
  expect(s.waiting).toBe(null)
})

test('an unexpired link is open; an expired one is not', () => {
  const open = { status: 'sent', created_at: '2026-12-01', sent_at: '2026-12-01T09:00:00Z', expires_at: '2026-12-31T00:00:00Z' }
  expect(checkState([open], NOW).open).toBe(open)
  expect(checkState([{ ...open, expires_at: '2026-12-09T00:00:00Z' }], NOW).open).toBe(null)
  const waiting = { status: 'submitted', created_at: '2026-11-01', submitted_at: '2026-11-02T09:00:00Z', changed_count: 2 }
  expect(checkState([waiting], NOW).waiting).toBe(waiting)
})

test('a record is due a year after its last check, or a year after it was made', () => {
  const recent = { lastChecked: new Date(NOW - YEAR_MS + 86400000).toISOString() }
  expect(isCheckDue(recent, '2020-01-01', NOW)).toBe(false)
  expect(isCheckDue({ lastChecked: new Date(NOW - YEAR_MS).toISOString() }, null, NOW)).toBe(true)
  expect(isCheckDue({ lastChecked: null }, '2026-06-01T00:00:00Z', NOW)).toBe(false)
  expect(isCheckDue({ lastChecked: null }, '2025-06-01T00:00:00Z', NOW)).toBe(true)
})

test('the record line says what is happening, waiting changes first', () => {
  expect(checkLine({ waiting: {}, open: {} }, NOW).tone).toBe('warn')
  expect(checkLine({ lastChecked: null }, NOW).text).toBe('Never checked by the family')
  expect(checkLine({ lastChecked: '2026-03-04T10:00:00Z' }, NOW)).toEqual({ tone: 'ok', text: 'Checked 4 Mar 2026' })
  expect(checkLine({ lastChecked: '2025-03-04T10:00:00Z' }, NOW).text).toMatch(/due again/)
  expect(checkLine({ open: { sent_at: '2026-12-01T09:00:00Z' } }, NOW).text).toBe('Link sent 1 Dec 2026: not answered yet')
})

test('changes read as words, in form order', () => {
  const rows = changeRows({
    'consent:photo_public': { from: false, to: true },
    allergies: { from: null, to: 'Peanuts' },
    first_name: { from: 'Sam', to: 'Samuel' },
    date_of_birth: { from: '2014-03-02', to: '2014-03-12' },
    free_school_meals: { from: 'no', to: 'yes' },
  })
  expect(rows.map(r => r.key)).toEqual(['first_name', 'date_of_birth', 'free_school_meals', 'allergies', 'consent:photo_public'])
  expect(rows[1]).toMatchObject({ from: '2 Mar 2014', to: '12 Mar 2014' })
  expect(rows[2]).toMatchObject({ from: 'No', to: 'Yes' })
  expect(rows[3]).toMatchObject({ label: 'Allergies', from: '(blank)', to: 'Peanuts' })
  expect(rows[4]).toMatchObject({ label: 'Photos — public use (website, social media)', from: 'No', to: 'Yes' })
  expect(valueWords('has_asthma', null)).toBe('No')
})

test('every field a family may change is one the database compares', () => {
  // Mirrors public.details_check_field_kinds() in 20261211090000_details_check.sql.
  const db = ['first_name', 'last_name', 'date_of_birth', 'school', 'year_group', 'gender', 'pronouns', 'ethnicity',
    'first_language', 'religion', 'address', 'postcode', 'disability', 'free_school_meals', 'young_carer', 'looked_after',
    'parent_name', 'parent_phone', 'parent_email', 'emergency_contact_name', 'emergency_contact_phone', 'allergies',
    'medical_notes', 'has_asthma', 'has_diabetes', 'has_epipen', 'takes_medication', 'medication_details', 'sen',
    'has_behaviour_plan', 'behaviour_plan_notes', 'travel_consent']
  expect(CHECK_FIELDS.filter(f => f.kind !== 'consent').map(f => f.key).sort()).toEqual([...db].sort())
})

test('the email escapes names, carries the link, and speaks to an adult directly', () => {
  const url = detailsCheckUrl('t'.repeat(43))
  const kid = detailsCheckEmail({ child: { first_name: '<b>Ada</b>', parent_name: 'Sam Jones' }, orgName: 'Riverside', url, senderName: 'Jo' })
  expect(kid.subject).toBe("Please check <b>Ada</b>'s details for Riverside")
  expect(kid.html).not.toContain('<b>Ada</b>')
  expect(kid.html).toContain('&lt;b&gt;Ada&lt;/b&gt;')
  expect(kid.html).toContain(url)
  expect(kid.html).toContain('Hi Sam,')
  expect(kid.html).toContain('Jo at Riverside')
  const adult = detailsCheckEmail({ child: { first_name: 'Lee' }, orgName: 'Riverside', url, adult: true, yearly: true })
  expect(adult.subject).toBe('Your yearly details check for Riverside')
  expect(adult.html).toContain('Are your details still right?')
})
