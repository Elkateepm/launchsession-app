import { reviewApplication, ageOn, appliedAgo, sessionSlot, sessionsTheyCouldFill, newestFirst, readSeen, markSeen } from './applicationReview'

const today = '2026-12-18' // a Friday
const now = new Date('2026-12-18T12:00:00Z')
const app = (extra = {}) => ({
  id: 'a1', first_name: 'Rosa', last_name: 'Diaz', email: 'rosa@example.org', dob: '1995-03-02',
  submitted_at: '2026-12-18T10:00:00Z', availability: [], skills: [], ...extra,
})
const ctx = (extra = {}) => ({ today, now, scheme: 'DBS', ...extra })

describe('reviewApplication', () => {
  test('a certificate on file and nothing else to sort is ready to approve', () => {
    const r = reviewApplication(app({ dbs_certificate_path: 'o1/a1.jpg', skills: ['First Aid'] }), ctx())
    expect(r.verdict).toBe('ready')
    expect(r.headline).toBe('Ready to approve')
    expect(r.points.map(p => p.key)).toEqual(['vetting', 'skills'])
    expect(r.ago).toBe('2 hours ago')
  })

  test('no DBS: fine to approve, with a check to follow, in the org\'s scheme', () => {
    const r = reviewApplication(app({ dbs_status: 'no' }), ctx({ scheme: 'PVG' }))
    expect(r.verdict).toBe('check')
    expect(r.headline).toBe('Fine to approve, with a PVG check to follow')
    expect(r.points.find(p => p.key === 'vetting').text).toMatch(/No PVG check yet/)
  })

  test('says yes but shows nothing is a follow-up, not ready', () => {
    expect(reviewApplication(app({ dbs_status: 'yes' }), ctx()).points.find(p => p.key === 'vetting')).toMatchObject({ tone: 'warn' })
  })

  test('an expired certificate holds it', () => {
    const r = reviewApplication(app({ dbs_number: '0012', dbs_expiry: '2026-01-01' }), ctx())
    expect(r.verdict).toBe('hold')
    expect(r.headline).toMatch(/DBS expired/)
    expect(reviewApplication(app({ dbs_status: 'yes', dbs_expiry_year: 2025 }), ctx()).verdict).toBe('hold')
  })

  test('someone already on the team is flagged as a possible second application', () => {
    const r = reviewApplication(app({ dbs_number: '1', email: 'Priya@Example.org ' }), ctx({ teamEmails: new Set(['priya@example.org']) }))
    expect(r.verdict).toBe('hold')
    expect(r.headline).toMatch(/already be on your team/)
  })

  test('no email means no invite: says to ring them', () => {
    const r = reviewApplication(app({ email: '', phone: '07700 900123', dbs_number: '1' }), ctx())
    expect(r.verdict).toBe('hold')
    expect(r.points[0].text).toMatch(/ring 07700 900123/)
  })

  test('juniors and unconfirmed emails are follow-ups', () => {
    const r = reviewApplication(app({ dob: '2009-06-01', email_verified: false, dbs_number: '1' }), ctx())
    expect(r.verdict).toBe('check')
    expect(r.points.find(p => p.key === 'junior').text).toMatch(/^Aged 17/)
    expect(r.points.find(p => p.key === 'unverified')).toBeTruthy()
    expect(r.headline).toBe('Fine to approve, with 2 things to sort')
    // Applied at 17, 18 now: no longer a junior.
    expect(reviewApplication(app({ dob: '2008-05-02', junior_volunteer: true, dbs_number: '1' }), ctx()).points.find(p => p.key === 'junior')).toBeUndefined()
  })

  test('matches their free time to sessions short of volunteers', () => {
    const sessions = [
      { id: 's1', title: 'Saturday multi-sports', session_date: '2026-12-19', start_time: '10:00:00', volunteer_limit: 3 },
      { id: 's2', title: 'Junior football', session_date: '2026-12-21', start_time: '16:00:00', volunteer_limit: 2 },
      { id: 's3', title: 'Far off', session_date: '2027-01-30', start_time: '10:00:00', volunteer_limit: 3 },
    ]
    const r = reviewApplication(app({ dbs_number: '1', availability: ['Weekends'] }), ctx({ sessions, sessionStaff: [] }))
    expect(r.verdict).toBe('ready')
    expect(r.headline).toBe('Ready to approve, and could help at Saturday multi-sports')
    expect(r.points.find(p => p.key === 'fills').text).toBe('Free weekends: Saturday multi-sports tomorrow is 3 short.')
  })

  test('a long wait is called out without changing the verdict', () => {
    const r = reviewApplication(app({ dbs_number: '1', submitted_at: '2026-12-13T10:00:00Z' }), ctx())
    expect(r.verdict).toBe('ready')
    expect(r.points.find(p => p.key === 'waiting').text).toMatch(/Waiting 5 days/)
  })
})

test('helpers', () => {
  expect(ageOn('2009-12-19', today)).toBe(16)
  expect(ageOn('2009-12-18', today)).toBe(17)
  expect(appliedAgo('2026-12-18T11:59:30Z', now)).toBe('just now')
  expect(appliedAgo('2026-12-17T08:00:00Z', now)).toBe('yesterday')
  expect(sessionSlot({ session_date: '2026-12-21', start_time: '18:30:00' })).toBe('Weekday evenings')
  expect(sessionSlot({ session_date: '2026-12-20', start_time: '09:00:00' })).toBe('Weekends')
  expect(sessionsTheyCouldFill({ availability: [] }, { today })).toEqual([])
  expect(newestFirst([{ id: 'o', submitted_at: '2026-12-01' }, { id: 'n', submitted_at: '2026-12-17' }]).map(a => a.id)).toEqual(['n', 'o'])
})

test('seen applications are remembered per organisation', () => {
  const store = {}
  const storage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v } }
  expect(readSeen('o1', storage).size).toBe(0)
  markSeen('o1', ['a1'], storage)
  expect(readSeen('o1', storage).has('a1')).toBe(true)
  expect(readSeen('o2', storage).has('a1')).toBe(false)
})
