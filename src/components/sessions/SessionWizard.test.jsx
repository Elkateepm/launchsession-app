import React from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import SessionWizard from './SessionWizard'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getSession: jest.fn(), getUser: jest.fn(), onAuthStateChange: jest.fn() }, from: jest.fn(), storage: { from: jest.fn() }, rpc: jest.fn(),
} }))

const org = { id: 'o1', name: 'Example' }
const session = { user: { id: 'u1' } }
const old = { id: 's1', org_id: 'o1', title: 'Friday Youth Night', session_date: '2099-12-04', end_date: '2099-12-04', start_time: '17:30:00', end_time: '19:30:00', status: 'scheduled', max_capacity: null, lead_staff_id: null, bubbles: null }
let updates
beforeEach(() => {
  localStorage.clear(); updates = []
  supabase.rpc.mockImplementation((name, args) => Promise.resolve(name === 'session_assignable_staff'
    ? { data: [{ user_id: 'u1', full_name: 'Sam Taylor', is_active: true }], error: null }
    : { data: { session: { id: 'new', title: args.p_title, session_date: args.p_session_date } }, error: null }))
  supabase.from.mockImplementation(table => {
    const result = { data: table === 'sessions' ? [{ ...old, location: 'Fulham Hub' }] : [], error: null }
    const q = { then: (a, b) => Promise.resolve(result).then(a, b) }
    for (const m of ['select', 'eq', 'in', 'gte', 'order', 'limit', 'insert', 'delete', 'maybeSingle']) q[m] = () => q
    q.update = v => { updates.push([table, v]); return q }
    return q
  })
})
const created = () => supabase.rpc.mock.calls.filter(c => c[0] === 'create_session_with_dependencies').pop()?.[1]

test('an existing session with no capacity and no lead can be changed and saved at once', async () => {
  const onCancel = jest.fn(), onPublished = jest.fn()
  render(<SessionWizard org={org} session={session} editSession={old} onCancel={onCancel} onPublished={onPublished} />)
  expect(await screen.findByRole('heading', { name: 'Edit Friday Youth Night' })).toBeInTheDocument()
  // Opening it does not quietly make you its lead.
  await screen.findByRole('option', { name: 'Sam Taylor' })
  expect(screen.getByLabelText('Led by')).toHaveValue('')
  expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '18:00' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(onCancel).toHaveBeenCalled())
  expect(updates).toEqual([['sessions', { start_time: '18:00', end_time: '20:00' }]])
  expect(onPublished.mock.calls[0][1]).toMatch('is saved')
})

test('closing with changes asks before losing them', async () => {
  const onCancel = jest.fn()
  render(<SessionWizard org={org} session={session} editSession={old} onCancel={onCancel} />)
  fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Youth Night' } })
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onCancel).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Leave' }))
  expect(onCancel).toHaveBeenCalled()
  expect(updates).toEqual([])
})

test('a new session needs only a name: the button is never greyed out, and says what is missing', async () => {
  render(<SessionWizard org={org} session={session} onCancel={() => {}} />)
  await screen.findByRole('option', { name: 'Sam Taylor' })
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
  expect(await screen.findByText('This needs a name.')).toBeInTheDocument()
  expect(created()).toBeUndefined()
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Football' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
  expect(await screen.findByRole('heading', { name: 'Football' })).toBeInTheDocument()
  expect(created()).toMatchObject({ p_title: 'Football', p_status: 'ready', p_lead_staff_id: 'u1', p_max_capacity: null, p_sign_out_required: true })
})

test('an earlier session fills in the rest, and can be undone', async () => {
  render(<SessionWizard org={org} session={session} onCancel={() => {}} />)
  fireEvent.click(within(await screen.findByRole('group', { name: /Same as before/ })).getByRole('button', { name: /Friday Youth Night/ }))
  expect(screen.getByLabelText('Name')).toHaveValue('Friday Youth Night')
  expect(screen.getByLabelText('Starts')).toHaveValue('17:30')
  expect(screen.getByLabelText('Where')).toHaveValue('Fulham Hub')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(screen.getByLabelText('Name')).toHaveValue('')
})

test('a link that names the old risk step opens Safety', async () => {
  render(<SessionWizard org={org} session={session} editSession={{ ...old, risk_assessment_required: true }} initialStep="risk" onCancel={() => {}} />)
  await waitFor(() => expect(screen.getByRole('button', { name: /^Safety/ })).toHaveAttribute('aria-expanded', 'true'))
  expect(await screen.findByRole('button', { name: 'Start a new one' })).toBeInTheDocument()
})
