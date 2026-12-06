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
const inSeries = () => supabase.rpc.mock.calls.filter(c => c[0] === 'create_session_in_series').map(c => c[1])
const repeatCount = () => screen.getByText((_, el) => el?.id === 'sf-repeat-count')
// A Friday youth club, every week from 2 January 2099.
async function planWeekly(until) {
  render(<SessionWizard org={org} session={session} onCancel={() => {}} onPublished={() => {}} />)
  await screen.findByRole('option', { name: 'Sam Taylor' })
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Youth club' } })
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2099-01-02' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Repeat every week' }))
  if (until) fireEvent.change(screen.getByLabelText('Until'), { target: { value: until } })
}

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

test('the limit on numbers is optional, and leaving it blank still creates the session', async () => {
  render(<SessionWizard org={org} session={session} onCancel={() => {}} />)
  await screen.findByRole('option', { name: 'Sam Taylor' })
  fireEvent.click(screen.getByRole('button', { name: /^Notes and limits/ }))
  const limit = await screen.findByLabelText(/Limit on numbers/)
  expect(limit.value).toBe('')
  expect(screen.getByText('(optional)')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Open club' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
  expect(await screen.findByRole('heading', { name: 'Open club' })).toBeInTheDocument()
  expect(created()).toMatchObject({ p_title: 'Open club', p_max_capacity: null })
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

test('a weekly club is planned in one go: one call per date, one series, and the done screen says so', async () => {
  await planWeekly()
  // Ten to start with, and the count follows the end date.
  expect(screen.getByLabelText('Until')).toHaveValue('2099-03-06')
  expect(repeatCount()).toHaveTextContent('10 sessions, every Friday until 6 Mar.')
  fireEvent.change(screen.getByLabelText('Until'), { target: { value: '2099-01-28' } })
  expect(repeatCount()).toHaveTextContent('4 sessions, every Friday until 23 Jan.')
  fireEvent.click(screen.getByRole('button', { name: 'Create 4 sessions' }))
  expect(await screen.findByRole('heading', { name: 'Youth club' })).toBeInTheDocument()
  expect(screen.getByText(/^4 sessions planned, every Friday until 23 Jan\./)).toBeInTheDocument()
  const calls = inSeries()
  expect(calls.map(c => c.p_session_date)).toEqual(['2099-01-02', '2099-01-09', '2099-01-16', '2099-01-23'])
  expect(new Set(calls.map(c => c.p_series_id)).size).toBe(1)
  expect(calls[0].p_series_id).toMatch(/^[0-9a-f-]{36}$/)
  expect(calls.every(c => c.p_title === 'Youth club' && c.p_status === 'ready' && c.p_lead_staff_id === 'u1')).toBe(true)
  expect(created()).toBeUndefined()
  // A series is not followed by "plan the next one".
  expect(screen.queryByRole('button', { name: /Plan the next one/ })).not.toBeInTheDocument()
})

test('turned off again, it is one session as before', async () => {
  await planWeekly('2099-01-28')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Repeat every week' }))
  expect(screen.queryByLabelText('Until')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
  expect(await screen.findByRole('heading', { name: 'Youth club' })).toBeInTheDocument()
  expect(inSeries()).toEqual([])
  expect(created()).toMatchObject({ p_session_date: '2099-01-02' })
  expect(created()).not.toHaveProperty('p_series_id')
})

test('half a year at most, and it says so', async () => {
  await planWeekly('2099-12-31')
  // Good Friday, 10 April 2099, is left out and does not count towards the 26 weeks.
  expect(repeatCount()).toHaveTextContent('25 sessions, every Friday until 26 Jun. That’s the most in one go. Leaves out Fri 10 Apr: a bank holiday in England and Wales.')
  expect(screen.getByRole('button', { name: 'Create 25 sessions' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save 25 drafts' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Keep bank holidays' }))
  expect(repeatCount()).toHaveTextContent('26 sessions, every Friday until 26 Jun. That’s the most in one go. Includes Fri 10 Apr: a bank holiday in England and Wales.')
  expect(screen.getByRole('button', { name: 'Create 26 sessions' })).toBeInTheDocument()
})

test('an end date too soon makes only the first, and says to pick another', async () => {
  await planWeekly('2099-01-05')
  expect(repeatCount()).toHaveTextContent('Only one session fits. Pick a later end date.')
  expect(screen.getByRole('button', { name: 'Create session' })).toBeInTheDocument()
})

test('when some dates fail it says how many were made, and tries only the missed ones again', async () => {
  let refuse = ['2099-01-09']
  supabase.rpc.mockImplementation((name, args) => Promise.resolve(name === 'session_assignable_staff'
    ? { data: [{ user_id: 'u1', full_name: 'Sam Taylor', is_active: true }], error: null }
    : refuse.includes(args.p_session_date) ? { data: null, error: { message: 'Network request failed' } }
    : { data: { session: { id: `s-${args.p_session_date}`, title: args.p_title, session_date: args.p_session_date } }, error: null }))
  await planWeekly('2099-01-23')
  fireEvent.click(screen.getByRole('button', { name: 'Create 4 sessions' }))
  expect(await screen.findByText(/^Created 3 of 4 sessions, every Friday until 23 Jan\./)).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Fri 9 Jan was not saved: Network request failed')
  const series = inSeries()[0].p_series_id
  refuse = []
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(/^4 sessions planned, every Friday until 23 Jan\./)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  const retried = inSeries().slice(4)
  expect(retried.map(c => [c.p_session_date, c.p_series_id])).toEqual([['2099-01-09', series]])
})

test('if the first date is refused, nothing is made and the form says why', async () => {
  supabase.rpc.mockImplementation((name, args) => Promise.resolve(name === 'session_assignable_staff'
    ? { data: [{ user_id: 'u1', full_name: 'Sam Taylor', is_active: true }], error: null }
    : { data: null, error: { message: 'COMPLIANCE_EXPIRED: Sam Taylor has expired checks and cannot lead a published session.' } }))
  await planWeekly('2099-01-23')
  fireEvent.click(screen.getByRole('button', { name: 'Create 4 sessions' }))
  expect(await screen.findByText('Sam Taylor has expired checks and cannot lead a published session.')).toBeInTheDocument()
  expect(inSeries()).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Create 4 sessions' })).toBeInTheDocument()
})

test('changing a session that already exists offers no repeat', async () => {
  render(<SessionWizard org={org} session={session} editSession={old} onCancel={() => {}} />)
  expect(await screen.findByRole('heading', { name: 'Edit Friday Youth Night' })).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Repeat every week' })).not.toBeInTheDocument()
})

const day = name => screen.getByRole('button', { name })

test('several days a week: the start date’s day is on, others add to the count, one call each, one series', async () => {
  await planWeekly('2099-01-16')
  expect(day('Friday')).toHaveAttribute('aria-pressed', 'true')
  expect(day('Monday')).toHaveAttribute('aria-pressed', 'false')
  expect(repeatCount()).toHaveTextContent('3 sessions, every Friday until 16 Jan.')
  fireEvent.click(day('Monday'))
  fireEvent.click(day('Wednesday'))
  expect(repeatCount()).toHaveTextContent('7 sessions: Mon, Wed and Fri until 16 Jan.')
  // Said again beside the button, which carries the count.
  expect(screen.getByText('7 sessions: Mon, Wed and Fri until 16 Jan')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Create 7 sessions' }))
  expect(await screen.findByText(/^7 sessions planned: Mon, Wed and Fri until 16 Jan\./)).toBeInTheDocument()
  const calls = inSeries()
  expect(calls.map(c => c.p_session_date)).toEqual(['2099-01-02', '2099-01-05', '2099-01-07', '2099-01-09', '2099-01-12', '2099-01-14', '2099-01-16'])
  expect(new Set(calls.map(c => c.p_series_id)).size).toBe(1)
  expect(new Set(calls.map(c => `${c.p_start_time}–${c.p_end_time}`))).toEqual(new Set(['09:00–11:00']))
})

test('the last day on stays on', async () => {
  await planWeekly('2099-01-16')
  fireEvent.click(day('Friday'))
  expect(day('Friday')).toHaveAttribute('aria-pressed', 'true')
  expect(repeatCount()).toHaveTextContent('3 sessions, every Friday until 16 Jan.')
})

test('a start date that is not one of the days picked: the first is on the next one that is', async () => {
  await planWeekly('2099-01-16')
  fireEvent.click(day('Wednesday'))
  fireEvent.click(day('Friday'))
  expect(repeatCount()).toHaveTextContent('2 sessions, every Wednesday until 14 Jan. The first is on Wed 7 Jan.')
  fireEvent.click(screen.getByRole('button', { name: 'Create 2 sessions' }))
  expect(await screen.findByText(/^2 sessions planned, every Wednesday until 14 Jan\./)).toBeInTheDocument()
  expect(inSeries().map(c => c.p_session_date)).toEqual(['2099-01-07', '2099-01-14'])
})

test('until days are picked, the day follows the date', async () => {
  await planWeekly('2099-01-16')
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2099-01-06' } })
  expect(day('Tuesday')).toHaveAttribute('aria-pressed', 'true')
  expect(day('Friday')).toHaveAttribute('aria-pressed', 'false')
  expect(repeatCount()).toHaveTextContent('2 sessions, every Tuesday until 13 Jan.')
})

test('when none of the days picked come before the end date, nothing is created and it says why', async () => {
  await planWeekly('2099-01-05')
  fireEvent.click(day('Wednesday'))
  fireEvent.click(day('Friday'))
  expect(repeatCount()).toHaveTextContent('None of those days come before the end date. Pick a later one.')
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }))
  expect(await screen.findByText('None of the days picked come before the end date. Pick a later one.')).toBeInTheDocument()
  expect(inSeries()).toEqual([])
  expect(created()).toBeUndefined()
})

// Christmas Day 2099 and New Year's Day 2100 are both Fridays.
async function overChristmas() {
  await planWeekly()
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2099-12-11' } })
  fireEvent.change(screen.getByLabelText('Until'), { target: { value: '2100-02-12' } })
}

test('bank holidays are left out of a weekly repeat, and the done screen says which', async () => {
  await overChristmas()
  expect(repeatCount()).toHaveTextContent('8 sessions, every Friday until 12 Feb. Leaves out Fri 25 Dec and Fri 1 Jan: bank holidays in England and Wales.')
  expect(screen.getByRole('checkbox', { name: 'Keep bank holidays' })).not.toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Create 8 sessions' }))
  expect(await screen.findByText(/^8 sessions planned, every Friday until 12 Feb\. 09:00–11:00\. Left out for bank holidays: Fri 25 Dec and Fri 1 Jan\.$/)).toBeInTheDocument()
  const dates = inSeries().map(c => c.p_session_date)
  expect(dates).toEqual(['2099-12-11', '2099-12-18', '2100-01-08', '2100-01-15', '2100-01-22', '2100-01-29', '2100-02-05', '2100-02-12'])
})

test('“Keep bank holidays” puts them back', async () => {
  await overChristmas()
  fireEvent.click(screen.getByRole('checkbox', { name: 'Keep bank holidays' }))
  expect(repeatCount()).toHaveTextContent('10 sessions, every Friday until 12 Feb. Includes Fri 25 Dec and Fri 1 Jan: bank holidays in England and Wales.')
  fireEvent.click(screen.getByRole('button', { name: 'Create 10 sessions' }))
  expect(await screen.findByText(/^10 sessions planned, every Friday until 12 Feb\. 09:00–11:00\.$/)).toBeInTheDocument()
  expect(inSeries()).toHaveLength(10)
  expect(inSeries().map(c => c.p_session_date)).toEqual(expect.arrayContaining(['2099-12-25', '2100-01-01']))
})

test('an organisation in Scotland has Scotland’s bank holidays', async () => {
  render(<SessionWizard org={{ ...org, charity_regulator: 'oscr' }} session={session} onCancel={() => {}} onPublished={() => {}} />)
  await screen.findByRole('option', { name: 'Sam Taylor' })
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Monday club' } })
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2099-12-21' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Repeat every week' }))
  fireEvent.change(screen.getByLabelText('Until'), { target: { value: '2100-01-11' } })
  // Boxing Day's substitute, and the 2nd of January's, which only Scotland has.
  expect(repeatCount()).toHaveTextContent('2 sessions, every Monday until 11 Jan. Leaves out Mon 28 Dec and Mon 4 Jan: bank holidays in Scotland.')
})
