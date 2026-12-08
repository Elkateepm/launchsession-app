import { AUDIENCES, SESSION_TEMPLATES, audienceOf, formsFor, formFromTemplate, sessionsThatRan, sessionDay, askedBySession, sessionFormLink, recipientsFor } from './sessionFeedback'
import { groupOf } from './formsRules'

const now = new Date('2026-12-02T21:00:00Z')
const live = { status: 'active', visibility: 'public', updated_at: '2026-11-01T10:00:00Z' }

test('every audience has a ready-made form that groups as feedback and comes back to it', () => {
  expect(SESSION_TEMPLATES).toHaveLength(4)
  for (const a of AUDIENCES) {
    const form = formFromTemplate(a.key, { orgId: 'o1', userId: 'u1', now })
    expect(audienceOf(form)).toBe(a.key)
    expect(groupOf(form)).toBe('feedback')
    expect(formsFor(a.key, [form], '2026-12-02')).toEqual([form])
    expect(new Set(form.fields.map(f => f.id)).size).toBe(form.fields.length)
  }
})

test('older forms are read from their name, and other forms are left alone', () => {
  expect(audienceOf({ name: 'Parent Feedback' })).toBe('parents')
  expect(audienceOf({ name: 'Session Reflection' })).toBe('young')
  expect(audienceOf({ name: 'Staff debrief' })).toBe('staff')
  expect(audienceOf({ name: 'Volunteer Application' })).toBe(null)
  expect(audienceOf({ name: 'Incident reflection', creates_record: 'concern' })).toBe(null)
})

test('a form people could not open is never offered', () => {
  const forms = [
    { ...live, id: 'ok', name: 'Parent feedback' },
    { ...live, id: 'draft', name: 'Parent feedback', status: 'draft' },
    { ...live, id: 'private', name: 'Parent feedback', visibility: 'private' },
    { ...live, id: 'closed', name: 'Parent feedback', closing_date: '2026-12-01' },
  ]
  expect(formsFor('parents', forms, '2026-12-02').map(f => f.id)).toEqual(['ok'])
})

test('only sessions that finished count as having run, newest first', () => {
  const s = (id, date, end, extra) => ({ id, session_date: date, start_time: '18:00', end_time: end, ...extra })
  const list = [s('old', '2026-11-25', '20:00'), s('tonight', '2026-12-02', '20:00'), s('still on', '2026-12-02', '22:00'), s('next', '2026-12-09', '20:00'), s('off', '2026-12-01', '20:00', { status: 'cancelled' }), s('draft', '2026-12-01', '20:00', { status: 'draft' })]
  expect(sessionsThatRan(list, now).map(x => x.id)).toEqual(['tonight', 'old'])
  expect(sessionDay(list[1], now)).toBe('Today')
  expect(sessionDay({ session_date: '2026-12-01' }, now)).toBe('Yesterday')
})

test('a form attached while planning is not the same as having asked', () => {
  const sessions = [{ id: 's1', session_date: '2026-12-01' }, { id: 's2', session_date: '2026-11-25' }]
  const forms = [{ id: 'f1', name: 'Parent feedback' }]
  const out = askedBySession({
    sessions, forms,
    sent: [{ session_id: 's1', form_id: 'f1', created_at: '2026-11-20T09:00:00Z' }, { session_id: 's2', form_id: 'f1', created_at: '2026-11-26T09:00:00Z' }],
    submissions: [{ session_id: 's2' }, { session_id: 's2' }, { session_id: null }],
  })
  expect(out.s1).toEqual({ asked: [], replies: 0 })
  expect(out.s2).toEqual({ asked: ['parents'], replies: 2 })
})

test('the link names the session', () => {
  expect(sessionFormLink('https://x.uk', { slug: 'ss' }, { id: 'f' }, { id: 's' })).toBe('https://x.uk/forms/ss/f?s=s')
})

describe('who to email', () => {
  const child = (status, first_name, parent_email, parent_name) => ({ status, children: { first_name, last_name: 'A', parent_email, parent_name } })
  test('parents of children who came, once each', () => {
    const r = recipientsFor('parents', { attendance: [
      child('signed_out', 'Zed', 'Kim@x.org', 'Kim'), child('signed_in', 'Yas', 'kim@x.org ', 'Kim'),
      child('absent', 'Abe', 'abe@x.org'), child('expected', 'Eve', 'eve@x.org'), child('signed_in', 'Mo', null),
    ] })
    expect(r.people.map(p => p.email)).toEqual(['kim@x.org'])
    expect(r.missing).toEqual(["Mo A's parent or carer"])
  })
  test('staff and volunteers are kept apart, and the lead counts as staff', () => {
    const data = {
      session: { lead_staff_id: 'lead' },
      staff: [{ user_id: 'u1', role: 'staff' }, { user_id: 'u2', role: 'volunteer' }, { volunteer_id: 'v1' }, { user_id: 'u3', role: 'staff', attended: false }],
      people: [{ id: 'u1', full_name: 'Ana', email: 'ana@x.org' }, { id: 'u2', full_name: 'Vic', email: 'vic@x.org' }, { id: 'u3', full_name: 'Out', email: 'out@x.org' }, { id: 'lead', full_name: 'Lee', email: 'lee@x.org' }],
      volunteers: [{ id: 'v1', first_name: 'Val', last_name: 'B', email: 'val@x.org' }],
    }
    expect(recipientsFor('staff', data).people.map(p => p.name)).toEqual(['Ana', 'Lee'])
    expect(recipientsFor('volunteers', data).people.map(p => p.name)).toEqual(['Vic', 'Val B'])
  })
})

describe('session feedback forms stay off the library', () => {
  const { isSessionForm, libraryForms, sessionFormFor } = require('./sessionFeedback')
  const made = (id, purpose, extra = {}) => ({ id, name: id, purpose, status: 'active', is_active: true, updated_at: '2026-12-01T10:00:00Z', ...extra })
  test('forms made by Ask how it went or the QR code are session forms; ones people built are not', () => {
    expect(isSessionForm(made('a', 'Parent feedback'))).toBe(true)
    expect(isSessionForm(made('q', 'Quick review'))).toBe(true)
    expect(isSessionForm(made('mine', null, { name: 'Summer feedback survey' }))).toBe(false)
    expect(libraryForms([made('a', 'Team reflection'), made('b', 'register_volunteer')]).map(f => f.id)).toEqual(['b'])
  })
  test('the one in use: live before switched off, then newest', () => {
    const old = made('old', 'Volunteer feedback', { updated_at: '2026-11-01T10:00:00Z' })
    const newer = made('new', 'Volunteer feedback', { updated_at: '2026-12-05T10:00:00Z' })
    const off = made('off', 'Volunteer feedback', { status: 'archived', is_active: false, updated_at: '2026-12-07T10:00:00Z' })
    expect(sessionFormFor('volunteers', [old, off, newer]).id).toBe('new')
    expect(sessionFormFor('volunteers', [off]).id).toBe('off')
    expect(sessionFormFor('parents', [old])).toBe(null)
    expect(sessionFormFor('quick', [made('q', 'Quick review')]).id).toBe('q')
  })
})
