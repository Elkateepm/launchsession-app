import React from 'react'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import Today from './Today'
import useTodayData from './useTodayData'
import { supabase } from '../../lib/supabase'

jest.mock('./useTodayData')
jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn(), auth: { getUser: jest.fn() } } }))
jest.mock('../../context/OrgContext', () => ({ useTerms: () => ({ people: 'players', People: 'Players', session: 'training session', sessions: 'training sessions', Session: 'Training Session', Sessions: 'Training' }), useOrg: () => ({ org: { show_orbit: true } }) }))

const org = { id: 'org-1', name: 'Community Club', branding_enabled: true, logo_url: '/club-logo.png', primary_color: '#FFE300' }
const access = { schedule: true, planner: true, plannerEdit: true, registers: true, registerEdit: true, calendar: true, broadcasts: true, broadcastsSend: true, office: true }
const baseData = { day: '2026-10-09', sessions: [], attendance: [], staff: [], staffNames: {}, broadcasts: [], errors: [] }
const refresh = jest.fn()
const saturday = { id: 'next', session_date: '2026-10-10', title: 'Saturday sport', start_time: '10:00', end_time: '11:30', location: 'Community Hall', status: 'published', session_type: 'activity' }

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-10-09T13:00:00Z'))
  useTodayData.mockReturnValue({ data: baseData, loading: false, refreshing: false, checkedAt: new Date(), refresh })
})
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks() })

test('a quiet today puts the week ahead front and centre', () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...saturday, lead_staff_id: 'me' }], staff: [{ id: 't1', session_id: 'next', user_id: 'me' }], staffNames: { me: 'Mohammed' } }, loading: false, refreshing: false, refresh })
  const onNavigate = jest.fn()
  render(<Today org={org} userProfile={{ id: 'me', full_name: 'Mohammed Elkateep', role: 'admin' }} access={access} onNavigate={onNavigate} />)
  expect(screen.getByRole('heading', { name: 'Your next 7 days, front & centre.' })).toBeInTheDocument()
  const week = screen.getByRole('region', { name: 'Next seven days' })
  expect(within(week).getByText('Saturday sport')).toBeInTheDocument()
  expect(within(week).getByText('★ You\'re on this one')).toBeInTheDocument()
  // The detail opens on the next session, not the quiet day.
  expect(screen.getByRole('tab', { name: 'Prep checks', selected: true })).toBeInTheDocument()
  // Mohammed is already on the team, so that step ticks itself.
  expect(screen.getByText('1 of 4 ready')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Plan a training session' }))
  expect(onNavigate).toHaveBeenCalledWith('planner', { autoOpenWizard: true })
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(refresh).toHaveBeenCalled()
})

test('office material is deliberately absent: no HR totals, no zero stats', () => {
  render(<Today org={org} access={access} />)
  expect(screen.queryByText(/HR follow-ups|Delivery checks|Team on site/)).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Team and admin follow-ups' })).not.toBeInTheDocument()
  expect(screen.getByText(/Office work stays in Office/)).toBeInTheDocument()
})

test('tapping a quiet day offers honest options, never invented jobs', () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Friday 9 October/ }))
  expect(screen.getByRole('heading', { name: 'Useful, if you want it' })).toBeInTheDocument()
  expect(screen.getByText(/no invented jobs/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Get Saturday ready/ }))
  expect(screen.getByRole('tab', { name: 'Prep checks', selected: true })).toBeInTheDocument()
})

test('the family message is written from the session and can be copied', async () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('tab', { name: /Message families/ }))
  const box = screen.getByLabelText('Your message')
  expect(box.value).toContain('Saturday sport is tomorrow (Saturday) at 10am at Community Hall')
  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
  expect(await screen.findByRole('button', { name: /Copied/ })).toBeInTheDocument()
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('Saturday sport'))
})

test('a manual kit tick saves to the session and is read back', async () => {
  const update = jest.fn(() => updateQuery)
  const updateQuery = { eq: jest.fn(() => updateQuery), is: jest.fn(() => updateQuery), select: jest.fn(() => Promise.resolve({ data: [{ id: 'next', prep_ticks: { kit: true } }], error: null })) }
  supabase.from.mockReturnValue({ update })
  const patchSession = jest.fn()
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, patchSession, refresh })
  const { rerender } = render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Kit & space ready/ }))
  expect(screen.getByText('0 of 4 ready')).toBeInTheDocument()
  await waitFor(() => expect(patchSession).toHaveBeenCalledWith(saturday.id, { prep_ticks: { kit: true } }))
  expect(updateQuery.eq).toHaveBeenCalledWith('org_id', org.id)
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...saturday, ...patchSession.mock.calls[0][1] }] }, patchSession, refresh })
  rerender(<Today org={org} access={access} />)
  expect(screen.getByText('1 of 4 ready')).toBeInTheDocument()
  expect(supabase.from).toHaveBeenCalledWith('sessions')
  expect(update).toHaveBeenCalledWith({ prep_ticks: { kit: true } })
})

test('a refused tick reverts and says so', async () => {
  const updateQuery = { eq: jest.fn(() => updateQuery), is: jest.fn(() => updateQuery), select: jest.fn(() => Promise.resolve({ data: null, error: { message: 'denied' } })) }
  supabase.from.mockReturnValue({ update: jest.fn(() => updateQuery) })
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Kit & space ready/ }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('did not save'))
  expect(screen.getByText('0 of 4 ready')).toBeInTheDocument()
})

test('saved org assets do not appear without the branding entitlement', () => {
  render(<Today org={{ ...org, branding_enabled: false }} access={access} />)
  expect(screen.getByText('LaunchSession')).toBeInTheDocument()
  expect(screen.queryByText('Community Club')).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Your week at a glance' })).getAllByAltText('')[0]).toHaveAttribute('src', '/logo.png')
})

test('unavailable data does not look like an empty week or an all-clear', () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: null, attendance: null, staff: null, broadcasts: null, errors: ['schedule'] }, loading: false, refresh })
  render(<Today org={org} access={access} />)
  expect(screen.getByRole('alert')).toHaveTextContent('couldn’t update schedule')
  expect(screen.getByText('Your schedule is unavailable. Refresh to try again.')).toBeInTheDocument()
  expect(screen.queryByText(/front & centre/)).not.toBeInTheDocument()
  expect(screen.queryByText(/All ready/)).not.toBeInTheDocument()
})

test('denied shortcuts stay hidden', () => {
  render(<Today org={org} access={{ schedule: true, calendar: true }} />)
  expect(screen.queryByRole('button', { name: /Plan a|Open Office/ })).not.toBeInTheDocument()
})

test('Send with Broadcast opens the edited family draft in place and never navigates or sends', async () => {
  const onNavigate = jest.fn()
  supabase.auth.getUser.mockResolvedValue({ data: {} })
  supabase.rpc.mockResolvedValue({ data: [], error: null })
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refresh })
  render(<Today org={org} userProfile={{ role: 'admin' }} access={access} onNavigate={onNavigate} />)
  fireEvent.click(screen.getByRole('tab', { name: /Message families/ }))
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Bring indoor shoes' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send with Broadcast' }))
  const modal = within(screen.getByRole('dialog', { name: 'Broadcast Station' }))
  await modal.findByText(/No eligible email addresses/)
  expect(modal.getByLabelText('Message')).toHaveValue('Bring indoor shoes')
  expect(modal.getByRole('radio', { name: /Expected families/ })).toHaveAttribute('aria-checked', 'true')
  expect(supabase.rpc).toHaveBeenCalledWith('resolve_session_broadcast_audience', expect.objectContaining({ p_session_id: saturday.id }))
  expect(onNavigate).not.toHaveBeenCalled()
  fireEvent.click(modal.getByRole('button', { name: /Close panel/ }))
  expect(screen.getByLabelText('Your message')).toHaveValue('Bring indoor shoes')
})

test('read-only messaging keeps the family draft available without a send action', () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refresh })
  render(<Today org={org} userProfile={{ role: 'admin' }} access={{ ...access, broadcastsSend: false }} />)
  fireEvent.click(screen.getByRole('tab', { name: /Message families/ }))
  expect(screen.queryByRole('button', { name: 'Send with Broadcast' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Copy message' })).toBeTruthy()
})

test('prep actions open the selected session, staffing step, risk link and register', () => {
  const onNavigate = jest.fn()
  const other = { ...saturday, id: 'other', title: 'Workshop', start_time: '10:15', lead_staff_id: 'me', min_staff: 2, risk_assessment_required: true }
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...saturday, lead_staff_id: 'me' }, other], risks: [] }, refresh })
  render(<Today org={org} access={{ ...access, risk: true }} onNavigate={onNavigate} />)
  const card = within(screen.getByRole('region', { name: 'Day detail' }))
  fireEvent.click(card.getByRole('button', { name: /View · Staff clash/ }))
  expect(card.getByRole('heading', { name: 'Workshop' })).toBeInTheDocument()
  fireEvent.click(card.getByRole('button', { name: 'Add staff · Staffing' }))
  expect(onNavigate).toHaveBeenLastCalledWith('planner', { editSessionId: 'other', editStep: 'people' })
  fireEvent.click(card.getByRole('button', { name: 'Link · Risk assessment' }))
  expect(onNavigate).toHaveBeenLastCalledWith('planner', { editSessionId: 'other', editStep: 'risk' })
  fireEvent.click(card.getByRole('button', { name: 'Open register' }))
  expect(onNavigate).toHaveBeenLastCalledWith('registers', { sessionId: 'other', returnTo: 'today' })
  fireEvent.click(card.getByRole('button', { name: 'Draft · Message families' }))
  expect(card.getByLabelText('Your message').value).toContain('Workshop')
})

test('running order is editable inside the card, saves back to the right card and leaves attendance untouched', async () => {
  const patchSession = jest.fn()
  const query = { eq: jest.fn(() => query), select: jest.fn().mockResolvedValue({ data: [{ id: 'next' }] }) }
  const update = jest.fn(() => query)
  supabase.from.mockReturnValue({ update })
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, patchSession, refresh })
  render(<Today org={org} userProfile={{ role: 'admin' }} access={access} />)
  fireEvent.keyDown(screen.getByRole('tab', { name: 'Prep checks' }), { key: 'ArrowRight' })
  expect(screen.getByRole('tab', { name: 'Running order' })).toHaveFocus()
  const panel = within(screen.getByRole('tabpanel'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(panel.getByRole('heading', { name: 'Training Session editor' })).toBeInTheDocument()
  fireEvent.click(panel.getByRole('button', { name: 'Use outline' }))
  expect(panel.getAllByRole('listitem')).toHaveLength(5)
  expect(panel.getByText('Time filled')).toBeVisible()
  expect(update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
  await waitFor(() => expect(patchSession).toHaveBeenCalledWith(saturday.id, { plan: expect.any(Array) }))
  expect(update).toHaveBeenCalledWith({ plan: expect.any(Array) })
  expect(query.eq).toHaveBeenCalledWith('id', saturday.id)
  expect(query.eq).toHaveBeenCalledWith('org_id', org.id)
  expect(supabase.from).not.toHaveBeenCalledWith('attendance')
})

test('briefing copies the running order and kit without attendee or private record details', async () => {
  const plan = [{ id: 'a1', title: 'Warm up', minutes: 10, equipment: ['Bibs'], details: 'Internal instructions' }]
  const session = { ...saturday, plan, lead_staff_id: 'u1', description: 'Private notes' }
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [session], staffNames: { u1: 'Sam' }, attendance: [{ session_id: 'next', child_id: 'excluded-id' }] }, refresh })
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: 'Copy team brief' }))
  await screen.findByText('Team brief copied')
  const brief = navigator.clipboard.writeText.mock.calls[0][0]
  expect(brief).toContain('Sam (lead)')
  expect(brief).toContain('10:00 · Warm up · 10 min')
  expect(brief).toContain('Kit · Bibs')
  expect(brief).not.toMatch(/excluded-id|Private notes|Internal instructions/)
})

test('read-only access does not expose editing or manual checks and risk review targets the linked assessment', () => {
  const onNavigate = jest.fn()
  const risks = [{ session_id: 'next', risk_assessments: { id: 'ra', status: 'draft' } }]
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday], risks }, refresh })
  render(<Today org={org} userProfile={{ role: 'admin' }} access={{ ...access, plannerEdit: false, risk: true }} onNavigate={onNavigate} />)
  expect(screen.queryByRole('button', { name: /Confirm|Manage team|Edit details/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /Review · Risk assessment/ }))
  expect(onNavigate).toHaveBeenCalledWith('risk_assessments', { openAssessmentId: 'ra' })
  fireEvent.click(screen.getByRole('tab', { name: 'Running order' }))
  expect(screen.queryByRole('region', { name: 'Running order editor' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Use outline' })).toBeNull()
})

test('a concurrent kit change cannot be overwritten by a stale venue save', async () => {
  const patchSession = jest.fn()
  const query = { eq: jest.fn(() => query), select: jest.fn().mockResolvedValue({ data: [] }) }
  supabase.from.mockReturnValue({ update: jest.fn(() => query) })
  const session = { ...saturday, prep_ticks: { kit: false }, venue_confirmation_required: true }
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [session] }, patchSession, refresh })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Confirm · Venue confirmed/ }))
  expect(query.eq).toHaveBeenCalledWith('prep_ticks', JSON.stringify({ kit: false }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/did not save/)
  expect(patchSession).not.toHaveBeenCalled()
})


test('draft order, timings and activity details stay with their booking across tabs and sessions', () => {
  const other = { ...saturday, id: 'second', title: 'Art club', start_time: '11:00' }
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...saturday, lead_staff_id: 'me', bubbles: ['Red'] }, other], staffNames: { me: 'Sam' } }, refresh })
  render(<Today org={org} userProfile={{ id: 'me', role: 'staff' }} access={access} />)
  const card = within(screen.getByRole('region', { name: 'Day detail' }))
  const click = name => fireEvent.click(card.getByRole('button', { name }))
  const tab = name => fireEvent.click(card.getByRole('tab', { name }))
  const change = (label, value) => fireEvent.change(card.getByLabelText(label), { target: { value } })
  tab('Running order')
  change('Add an activity', 'Dance')
  change('Activity minutes', '30')
  click('Add')
  change('Add an activity', 'Break')
  click('Add')
  click('Reorder')
  click('Move Break up')
  click('Done')
  click('Fit to 90 min')
  expect(card.getByRole('button', { name: 'Break, 30 minutes. Edit' })).toBeVisible()
  click('Undo')
  click('Dance, 30 minutes. Edit')
  change('Who leads it', 'me')
  change('What happens', 'Choose the music')
  change('Add equipment', 'Speaker,')
  click('Location, groups, outcomes & safety')
  click('Red')
  change('Safety notes', 'Keep exits clear')
  click('Done')
  click('Preview')
  expect(card.getByText('Choose the music')).toBeVisible()
  expect(card.getByText(/Led by Sam/)).toHaveTextContent('Red')
  expect(card.getByText('Keep exits clear')).toBeVisible()
  expect(card.getByText(/Speaker/)).toBeVisible()
  tab('Prep checks')
  tab('Running order')
  expect(card.getByRole('button', { name: 'Save plan' })).toBeEnabled()
  click(/11:00 Art club/)
  tab('Running order')
  expect(card.queryByText('Dance')).toBeNull()
  expect(card.queryByRole('button', { name: 'Save plan' })).toBeNull()
  click(/10:00 Saturday sport/)
  tab('Running order')
  const items = within(card.getByRole('list', { name: 'Running order' })).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('Break')
  expect(items[1]).toHaveTextContent('10:15')
  expect(items[1]).toHaveTextContent('Dance')
  expect(supabase.from).not.toHaveBeenCalled()
})

test('save errors retain edits, and a newer polled plan cannot be replaced silently', async () => {
  const first = { ...saturday, plan: [{ id: 'b', title: 'Quiz', minutes: 30 }] }
  const patchSession = jest.fn()
  const query = { eq: () => query, select: jest.fn().mockResolvedValue({ data: [] }) }
  supabase.from.mockReturnValue({ update: jest.fn(() => query) })
  const show = plan => useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...first, plan }] }, patchSession, refresh })
  show(first.plan)
  const page = <Today org={org} userProfile={{ role: 'staff' }} access={access} />
  const { rerender } = render(page)
  fireEvent.click(screen.getByRole('tab', { name: 'Running order' }))
  fireEvent.click(screen.getByRole('button', { name: 'Five minutes more for Quiz' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('did not save')
  expect(patchSession).not.toHaveBeenCalled()
  show([{ ...first.plan[0], title: 'Updated quiz' }])
  rerender(React.cloneElement(page))
  expect(screen.getByText(/saved plan changed/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Quiz, 35 minutes. Edit' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Save plan' })).toBeDisabled()
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
  fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
  confirm.mockRestore()
  expect(screen.getByText('Updated quiz')).toBeVisible()
  expect(screen.queryByText('Unsaved changes')).toBeNull()
})

test('a live plan opens in delivery view with editing in place, while completed plans are read-only', () => {
  const live = { ...saturday, session_date: '2026-10-09', start_time: '13:55', end_time: '14:45', plan: [{ id: 'a', title: 'Welcome', minutes: 10 }] }
  const page = () => <Today org={org} userProfile={{ role: 'admin' }} access={access} />
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [live] }, refresh })
  const { rerender } = render(page())
  fireEvent.click(screen.getByRole('tab', { name: 'Running order' }))
  expect(screen.getByRole('region', { name: 'On now' })).toHaveTextContent('Welcome')
  fireEvent.click(screen.getByRole('button', { name: 'Edit plan' }))
  expect(screen.getByRole('button', { name: 'Welcome, 10 minutes. Edit' })).toBeVisible()
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [{ ...live, closed_at: '2026-10-09T12:59:00Z' }] }, refresh })
  rerender(page())
  expect(screen.queryByRole('region', { name: 'Running order editor' })).toBeNull()
  expect(screen.getByRole('list', { name: 'Activities in order' })).toHaveTextContent('Welcome')
})
