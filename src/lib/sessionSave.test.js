import { supabase } from './supabase'
import { createSessions, loadSessionParts, newSeriesId, partsToCopy, saveSessionChanges } from './sessionSave'
import { emptyForm } from './sessionForm'

jest.mock('./supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }))

let writes, rows, fail
beforeEach(() => {
  writes = []; rows = {}; fail = {}
  supabase.rpc.mockReset()
  supabase.from.mockImplementation(table => {
    let op = 'select'
    const q = { then: (res, rej) => Promise.resolve(fail[`${table}.${op}`] ? { data: null, error: { message: 'refused' } } : { data: op === 'update' ? [{ id: 's1' }] : rows[table] || [], error: null }).then(res, rej) }
    q.select = () => q; q.eq = () => q
    q.in = (column, values) => { if (op === 'delete') writes.push([table, 'delete', column, values]); return q }
    for (const m of ['insert', 'update']) q[m] = value => { op = m; writes.push([table, m, value]); return q }
    q.delete = () => { op = 'delete'; return q }
    return q
  })
})

const org = { id: 'o1' }
const children = [{ id: 'a', group_name: 'Juniors' }, { id: 'b', group_name: 'Juniors' }, { id: 'c', group_name: null }]
const original = { ...emptyForm(), title: 'Football', lead_staff_id: 'u1', bubbles: ['Juniors'], form_ids: ['f1'], volunteer_slots: [{ id: 'v1', role: 'Helper', spaces_required: '2' }] }
const save = (change, extra) => saveSessionChanges({ org, sessionId: 's1', original, form: { ...original, ...change }, children, userId: 'u1', ...extra })

test('changing the name touches nothing else, so feedback replies and volunteers stay linked', async () => {
  await save({ title: 'Five-a-side' })
  expect(writes).toEqual([['sessions', 'update', { title: 'Five-a-side' }]])
})

test('adding a form leaves the ones already there in place', async () => {
  await save({ form_ids: ['f1', 'f2'] })
  // No update to the session either: that would tell the whole team it changed.
  expect(writes).toEqual([['session_forms', 'insert', [{ org_id: 'o1', session_id: 's1', form_id: 'f2' }]]])
})

test('someone who has signed in stays on the register when their group is taken off', async () => {
  rows.attendance = [{ id: 'r1', child_id: 'a', status: 'signed_in' }, { id: 'r2', child_id: 'b', status: 'expected' }, { id: 'r3', child_id: 'c', status: 'expected' }]
  await save({ bubbles: [] })
  expect(writes).toContainEqual(['attendance', 'delete', 'id', ['r2']])
})

test('a new lead goes on the staff list and the old one comes off', async () => {
  rows.session_staff = [{ id: 'm1', user_id: 'u1', role: 'lead' }, { id: 'm2', user_id: 'u9', role: 'volunteer' }]
  await save({ lead_staff_id: 'u2' })
  expect(writes).toContainEqual(['session_staff', 'insert', [{ org_id: 'o1', session_id: 's1', user_id: 'u2', role: 'lead' }]])
  expect(writes).toContainEqual(['session_staff', 'delete', 'id', ['m1']])
})

test('a changed volunteer role keeps its row, and the places already filled', async () => {
  await save({ volunteer_slots: [{ id: 'v1', role: 'Helper', spaces_required: '3' }, { role: '', spaces_required: '1' }] })
  expect(writes).toEqual([
    ['session_volunteer_slots', 'update', { role: 'Helper', spaces_required: 3 }],
    ['session_volunteer_slots', 'insert', [{ org_id: 'o1', session_id: 's1', role: 'Volunteer', spaces_required: 1 }]],
  ])
})

test('a risk assessment chosen while editing is attached', async () => {
  await save({ pending_risk_assessment_id: 'ra1' })
  expect(writes).toContainEqual(['risk_assessment_sessions', 'insert', { org_id: 'o1', session_id: 's1', assessment_id: 'ra1' }])
})

test('says which part was refused, and what did go in', async () => {
  fail['session_forms.insert'] = true
  jest.spyOn(console, 'warn').mockImplementation(() => {})
  const result = await save({ title: 'New', form_ids: ['f1', 'f2'], outcome_areas: ['Skills'] })
  expect(result).toMatchObject({ columns: { title: 'New' }, problems: ['forms'], saved: ['outcome_areas'] })
})

test('a session that cannot be fully read is an error, not an empty one', async () => {
  fail['session_forms.select'] = true
  await expect(loadSessionParts({ id: 's1' }, children)).rejects.toMatchObject({ message: 'refused' })
})

test('copying takes the people and set-up, but not the forms already sent or people who have left', async () => {
  rows.attendance = [{ child_id: 'c' }, { child_id: 'left' }]
  rows.session_forms = [{ form_id: 'f1' }]
  rows.risk_assessment_sessions = [{ assessment_id: 'ra1' }]
  const copied = await partsToCopy({ id: 's1', bubbles: null }, children)
  expect(copied).toMatchObject({ child_ids: ['c'], pending_risk_assessment_id: 'ra1' })
  expect(copied.form_ids).toBeUndefined()
})

describe('creating one session on each of several dates', () => {
  const form = { ...emptyForm('2026-12-03'), title: 'Youth club', session_date: '2026-12-04', end_date: '2026-12-04', start_time: '18:00', end_time: '20:00', lead_staff_id: 'u1', supporting_staff_ids: ['u1', 'u2'], bubbles: ['Juniors'] }
  const weeks = ['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']
  const answer = refuse => (name, args) => Promise.resolve(refuse.includes(args.p_session_date)
    ? { data: null, error: { message: 'COMPLIANCE_EXPIRED: Sam has expired checks.' } }
    : { data: { session: { id: `s-${args.p_session_date}`, session_date: args.p_session_date } }, error: null })
  const calls = () => supabase.rpc.mock.calls

  test('one date is the same call the form always made', async () => {
    supabase.rpc.mockImplementation(answer([]))
    const { made, missed } = await createSessions(form, 'ready', ['2026-12-04'])
    expect(calls().map(c => c[0])).toEqual(['create_session_with_dependencies'])
    expect(calls()[0][1]).not.toHaveProperty('p_series_id')
    expect(calls()[0][1]).toMatchObject({ p_title: 'Youth club', p_session_date: '2026-12-04', p_end_date: '2026-12-04', p_status: 'ready', p_lead_staff_id: 'u1', p_supporting_staff_ids: ['u2'], p_bubbles: ['Juniors'] })
    expect([made.length, missed]).toEqual([1, []])
  })

  test('a weekly repeat sends the same session for each date, in order, with one series id', async () => {
    supabase.rpc.mockImplementation(answer([]))
    const seen = []
    const { made, missed } = await createSessions(form, 'ready', weeks, 'series-1', n => seen.push(n))
    expect(calls().map(c => c[0])).toEqual(Array(4).fill('create_session_in_series'))
    expect(calls().map(c => [c[1].p_session_date, c[1].p_end_date, c[1].p_series_id])).toEqual(weeks.map(d => [d, d, 'series-1']))
    // Apart from the date, every call is the same.
    const undated = ({ p_session_date, p_end_date, ...rest }) => rest
    calls().forEach(c => expect(undated(c[1])).toEqual(undated(calls()[0][1])))
    expect(made.map(s => s.session_date)).toEqual(weeks)
    expect(missed).toEqual([])
    expect(seen).toEqual([1, 2, 3, 4])
  })

  test('a session that runs past midnight ends the next day, every week', async () => {
    supabase.rpc.mockImplementation(answer([]))
    await createSessions({ ...form, start_time: '22:00', end_time: '01:00' }, 'ready', weeks.slice(0, 2), 'series-1')
    expect(calls().map(c => [c[1].p_session_date, c[1].p_end_date])).toEqual([['2026-12-04', '2026-12-05'], ['2026-12-11', '2026-12-12']])
  })

  test('a date that fails is reported with its reason, and the rest still go in', async () => {
    supabase.rpc.mockImplementation(answer(['2026-12-18']))
    const { made, missed } = await createSessions(form, 'ready', weeks, 'series-1')
    expect(calls()).toHaveLength(4)
    expect(made.map(s => s.session_date)).toEqual(['2026-12-04', '2026-12-11', '2026-12-25'])
    expect(missed).toEqual([{ date: '2026-12-18', message: 'COMPLIANCE_EXPIRED: Sam has expired checks.' }])
  })

  test('a call that throws counts as a missed date, not a crash', async () => {
    supabase.rpc.mockImplementationOnce(answer([])).mockImplementationOnce(() => Promise.reject(new Error('Failed to fetch'))).mockImplementation(answer([]))
    const { made, missed } = await createSessions(form, 'ready', weeks.slice(0, 3), 'series-1')
    expect(made).toHaveLength(2)
    expect(missed).toEqual([{ date: '2026-12-11', message: 'Failed to fetch' }])
  })

  test('if the first date is refused, nothing more is tried and every date is reported', async () => {
    supabase.rpc.mockImplementation(answer(weeks))
    const { made, missed } = await createSessions(form, 'ready', weeks, 'series-1')
    expect(calls()).toHaveLength(1)
    expect(made).toEqual([])
    expect(missed.map(m => m.date)).toEqual(weeks)
  })

  test('a series id is a version 4 uuid, with or without crypto.randomUUID', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    expect(newSeriesId()).toMatch(uuid)
    const real = window.crypto
    try {
      Object.defineProperty(window, 'crypto', { value: { getRandomValues: a => a.fill(255) }, configurable: true })
      expect(newSeriesId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
      Object.defineProperty(window, 'crypto', { value: undefined, configurable: true })
      expect(newSeriesId()).toMatch(uuid)
    } finally {
      Object.defineProperty(window, 'crypto', { value: real, configurable: true })
    }
  })
})
