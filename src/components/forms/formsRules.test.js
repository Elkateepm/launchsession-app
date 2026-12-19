import {
  groupOf, groupLabel, nameKey, findLookalikes, lookalikeNote, replyStats, replierName,
  buildFormsNeeds, visibleForms, statusCounts, statusOf,
} from './formsRules'
import { CHILD_TAG } from './FormBuilder'
import { getTerms } from '../../lib/terminology'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }))

const NOW = new Date('2026-11-30T17:00:00Z')
const TODAY = '2026-11-30'
const form = (id, name, extra = {}) => ({ id, name, status: 'active', is_active: true, tag: 'Other', fields: [], updated_at: '2026-11-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z', ...extra })

// The Solidarity Sports forms from the screenshot that prompted this.
const expense = form('exp', 'Expense Claim', { tag: 'Registration' })
const volLive = form('vol1', 'Volunteer Application', { purpose: 'register_volunteer', updated_at: '2026-10-16T10:00:00Z' })
const volDraft = form('vol2', 'Volunteer Application', { purpose: 'register_volunteer', status: 'draft', is_active: false, updated_at: '2026-10-16T11:00:00Z' })
const injury = form('inj', 'Report an injury', { tag: 'Safety', creates_record: 'injury' })
const concern = form('sg', 'Raise a safeguarding concern', { tag: 'Safety', creates_record: 'concern' })
const SS = [expense, volLive, volDraft, injury, concern]

describe('what a form is for', () => {
  it('files forms by what they do, not by the tag their create route happened to write', () => {
    // A template always wrote 'Registration' and a blank form 'Other'.
    expect(groupOf(expense)).toBe('requests')
    expect(groupOf(volLive)).toBe('people')
    expect(groupOf(injury)).toBe('safety')
    expect(groupOf(concern)).toBe('safety')
  })

  it('puts forms that keep the record up to date first, whatever they are called', () => {
    expect(groupOf(form('c', 'Expense claim', { tag: CHILD_TAG }))).toBe('records')
    expect(groupOf(form('c', 'Anything', { updates_child: true }))).toBe('records')
  })

  it('trusts a purpose someone chose over a guess from the name', () => {
    expect(groupOf(form('p', 'Trip form', { purpose: 'Consent' }))).toBe('consent')
    expect(groupOf(form('p', 'Spring sign-up', { purpose: 'Medical Information' }))).toBe('safety')
  })

  it('reads the name, first rule first', () => {
    expect(groupOf(form('a', 'Trip Consent Form'))).toBe('consent')
    expect(groupOf(form('a', 'Annual Leave Request'))).toBe('requests')
    expect(groupOf(form('a', 'Session Reflection'))).toBe('feedback')
    expect(groupOf(form('a', 'Holiday Club Registration'))).toBe('registration')
    // "Visitor" is not a visit.
    expect(groupOf(form('a', 'Visitor Sign-in'))).toBe('general')
  })

  it('falls back to a meaningful tag, then to General rather than "Other"', () => {
    expect(groupOf(form('a', 'Packing list', { tag: 'Survey' }))).toBe('feedback')
    expect(groupOf(form('a', 'Attendance Check-in', { tag: 'Registration' }))).toBe('registration')
    expect(groupOf(form('a', 'Packing Checklist'))).toBe('general')
    expect(groupLabel('general', getTerms(null))).toBe('General')
  })

  it("names sections in the organisation's own words", () => {
    expect(groupLabel('records', getTerms(null))).toBe('Young Person details')
    expect(groupLabel('records', getTerms('sports_club'))).toBe('Player details')
    expect(groupLabel('trips', getTerms('sports_club'))).toBe('Training & trips')
  })
})

describe('look-alikes', () => {
  it('treats copies and numbered copies as the same name, but not different numbers', () => {
    expect(nameKey('Volunteer Application (Copy)')).toBe(nameKey('volunteer application'))
    expect(nameKey('Copy of Volunteer Application')).toBe(nameKey('Volunteer  Application!'))
    expect(nameKey('Volunteer Application (2)')).toBe(nameKey('Volunteer Application'))
    expect(nameKey('Under 12s')).not.toBe(nameKey('Under 14s'))
  })

  it('finds the live form and its draft twin, and counts each', () => {
    const groups = findLookalikes(SS)
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ name: 'Volunteer Application', live: 1, drafts: 1 })
    expect(groups[0].forms.map(f => f.id).sort()).toEqual(['vol1', 'vol2'])
  })

  it('ignores archived forms: archiving one is how you settle it', () => {
    expect(findLookalikes([volLive, { ...volDraft, status: 'archived' }])).toEqual([])
  })

  it('tells each form what it is next to', () => {
    const [g] = findLookalikes(SS)
    expect(lookalikeNote(volLive, g)).toBe('There is also a draft with this name.')
    expect(lookalikeNote(volDraft, g)).toBe('A live form already has this name.')
    const twoLive = findLookalikes([volLive, { ...volDraft, status: 'active' }])[0]
    expect(lookalikeNote(volLive, twoLive)).toMatch(/people may fill in the wrong one/)
    expect(lookalikeNote(expense, undefined)).toBeNull()
  })
})

describe('replies', () => {
  const subs = [
    { id: 's1', form_id: 'exp', created_at: '2026-11-30T15:00:00Z', viewed_at: null, review_status: 'new', submitted_name: 'Moe' },
    { id: 's2', form_id: 'exp', created_at: '2026-11-20T10:00:00Z', viewed_at: '2026-11-21T10:00:00Z', review_status: 'reviewed' },
    { id: 's3', form_id: 'inj', created_at: '2026-11-29T10:00:00Z', viewed_at: null, review_status: 'needs_review', data: { 'Your name': 'Sam' } },
  ]

  it('counts unopened replies the way the sidebar badge does (viewed_at), not by review status', () => {
    const st = replyStats(subs)
    expect(st.exp).toEqual({ total: 2, unread: 1, review: 0, last: '2026-11-30T15:00:00Z' })
    expect(st.inj).toMatchObject({ total: 1, unread: 1, review: 1 })
  })

  it('names the person who replied from whatever question asked their name', () => {
    expect(replierName(subs[0])).toBe('Moe')
    expect(replierName(subs[2])).toBe('Sam')
    expect(replierName({ data: { 'Date': '2026-11-01' } })).toBe('Anonymous')
  })

  it('leads with new replies, but only on forms this person may read', () => {
    const needs = buildFormsNeeds({ forms: SS, submissions: subs, isAdmin: true, today: TODAY, now: NOW })
    expect(needs[0]).toMatchObject({ key: 'unread', title: '2 new replies', go: { section: 'replies', filter: 'new' } })
    expect(needs[0].detail).toBe('Expense Claim and Report an injury. Newest 2 hours ago.')
    expect(needs[1]).toMatchObject({ key: 'review', title: '1 reply needs checking' })

    const onlyExpense = buildFormsNeeds({ forms: SS, submissions: subs, canView: f => f.id === 'exp', today: TODAY, now: NOW })
    expect(onlyExpense.map(n => n.key)).toEqual(['unread'])
    expect(onlyExpense[0].title).toBe('1 new reply')
  })
})

describe('what needs doing', () => {
  it('tells admins about the twin forms, and does not list that draft again as a draft', () => {
    const needs = buildFormsNeeds({ forms: SS, submissions: [], isAdmin: true, today: TODAY, now: NOW })
    expect(needs.map(n => n.key)).toEqual(['same:volunteer application'])
    expect(needs[0]).toMatchObject({ title: '2 forms called "Volunteer Application"', action: 'Compare', go: { lookalike: 'volunteer application' } })
    expect(needs[0].detail).toMatch(/^1 live, 1 draft\./)
  })

  it('says nothing about drafts or twins to someone who cannot change them', () => {
    expect(buildFormsNeeds({ forms: SS, submissions: [], isAdmin: false, today: TODAY, now: NOW })).toEqual([])
  })

  it('points at a lone draft directly, and at several as a list', () => {
    const one = buildFormsNeeds({ forms: [expense, form('d', 'Trip Consent', { status: 'draft' })], isAdmin: true, today: TODAY })
    expect(one[0]).toMatchObject({ key: 'drafts', title: '1 draft not published', go: { edit: 'd' } })
    const two = buildFormsNeeds({ forms: [form('d1', 'A', { status: 'draft' }), form('d2', 'B', { status: 'draft' })], isAdmin: true, today: TODAY })
    expect(two[0]).toMatchObject({ title: '2 drafts not published', go: { status: 'draft' } })
  })

  it('warns a week ahead of a live form closing, by London date', () => {
    const closing = form('cl', 'Spring Trip Consent', { closing_date: '2026-12-01' })
    const needs = buildFormsNeeds({ forms: [closing, form('later', 'Later', { closing_date: '2026-12-20' })], today: TODAY })
    expect(needs).toHaveLength(1)
    expect(needs[0]).toMatchObject({ title: '"Spring Trip Consent" closes tomorrow', go: { share: 'cl' } })
    expect(buildFormsNeeds({ forms: [{ ...closing, status: 'draft' }], today: TODAY })).toEqual([])
  })
})

describe('finding a form', () => {
  it('orders by section, then by the chosen sort', () => {
    // Safety, then staff & volunteers (latest edit first), then requests.
    expect(visibleForms(SS).map(f => f.id)).toEqual(['inj', 'sg', 'vol2', 'vol1', 'exp'])
  })

  it('searches names and descriptions, and filters by status and type', () => {
    expect(visibleForms(SS, { query: 'volunteer' }).map(f => f.id).sort()).toEqual(['vol1', 'vol2'])
    expect(visibleForms(SS, { status: 'draft' }).map(f => f.id)).toEqual(['vol2'])
    expect(visibleForms(SS, { group: 'safety' }).map(f => f.id).sort()).toEqual(['inj', 'sg'])
  })

  it('narrows to one set of twins, ignoring the other filters', () => {
    expect(visibleForms(SS, { lookalike: 'volunteer application', status: 'archived', query: 'zzz' }).map(f => f.id).sort()).toEqual(['vol1', 'vol2'])
  })

  it('sorts by replies when asked', () => {
    const a = form('a', 'Alpha'), b = form('b', 'Beta')
    expect(visibleForms([a, b], { sort: 'replies', stats: { b: { total: 4 } } }).map(f => f.id)).toEqual(['b', 'a'])
    expect(visibleForms([b, a], { sort: 'name' }).map(f => f.id)).toEqual(['a', 'b'])
  })

  it('narrows to forms closing within a week', () => {
    const soon = form('soon', 'Soon', { closing_date: '2026-12-03' })
    const far = form('far', 'Far', { closing_date: '2027-01-03' })
    expect(visibleForms([soon, far, expense], { closing: true, today: TODAY }).map(f => f.id)).toEqual(['soon'])
  })

  it('counts each status, reading old rows that only have is_active', () => {
    expect(statusCounts(SS)).toEqual({ all: 5, active: 4, draft: 1, archived: 0 })
    expect(statusOf({ is_active: false })).toBe('draft')
  })
})

test('the header and the live filter agree about forms that have closed', () => {
  const expired = { ...volLive, closing_date: '2026-12-10' }
  const closesToday = { ...volLive, id: 'today', closing_date: '2026-12-11' }
  const today = '2026-12-11'
  expect(statusCounts([expired, closesToday], today)).toMatchObject({ active: 1, closed: 1 })
  expect(visibleForms([expired, closesToday], { status: 'active', today })).toEqual([closesToday])
  expect(visibleForms([expired, closesToday], { status: 'closed', today })).toEqual([expired])
})
