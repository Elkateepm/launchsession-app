import { supabase } from './supabase'
import { loadSessionParts, partsToCopy, saveSessionChanges } from './sessionSave'
import { emptyForm } from './sessionForm'

jest.mock('./supabase', () => ({ supabase: { from: jest.fn() } }))

let writes, rows, fail
beforeEach(() => {
  writes = []; rows = {}; fail = {}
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
