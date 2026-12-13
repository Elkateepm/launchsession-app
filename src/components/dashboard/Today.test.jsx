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
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday], staff: [{ id: 't1', session_id: 'next', user_id: 'me' }], staffNames: { me: 'Mohammed' } }, loading: false, refreshing: false, refresh })
  const onNavigate = jest.fn()
  render(<Today org={org} userProfile={{ id: 'me', full_name: 'Mohammed Elkateep', role: 'admin' }} access={access} onNavigate={onNavigate} />)
  expect(screen.getByRole('heading', { name: 'Your next 7 days, front & centre.' })).toBeInTheDocument()
  const week = screen.getByRole('region', { name: 'Next seven days' })
  expect(within(week).getByText('Saturday sport')).toBeInTheDocument()
  expect(within(week).getByText('★ You\'re on this one')).toBeInTheDocument()
  // The detail opens on the next session, not the quiet day.
  expect(screen.getByRole('heading', { name: 'Get ready, gently' })).toBeInTheDocument()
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
  expect(screen.getByRole('heading', { name: 'Get ready, gently' })).toBeInTheDocument()
})

test('the family message is written from the session and can be copied', async () => {
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue() } })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('tab', { name: /Message families/ }))
  const box = screen.getByLabelText('Your message')
  expect(box.value).toContain('Saturday sport is tomorrow (Saturday) at 10am at Community Hall')
  fireEvent.click(screen.getByRole('button', { name: 'Copy message' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /Copied/ })).toBeInTheDocument())
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('Saturday sport'))
})

test('a manual kit tick saves to the session and is read back', async () => {
  const update = jest.fn(() => updateQuery)
  const updateQuery = { eq: jest.fn(() => updateQuery), select: jest.fn(() => Promise.resolve({ data: [{ id: 'next', prep_ticks: { kit: true } }], error: null })) }
  supabase.from.mockReturnValue({ update })
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Kit & space ready/ }))
  await waitFor(() => expect(screen.getByText('1 of 4 ready')).toBeInTheDocument())
  expect(supabase.from).toHaveBeenCalledWith('sessions')
  expect(update).toHaveBeenCalledWith({ prep_ticks: { kit: true } })
})

test('a refused tick reverts and says so', async () => {
  const updateQuery = { eq: jest.fn(() => updateQuery), select: jest.fn(() => Promise.resolve({ data: null, error: { message: 'denied' } })) }
  supabase.from.mockReturnValue({ update: jest.fn(() => updateQuery) })
  useTodayData.mockReturnValue({ data: { ...baseData, sessions: [saturday] }, loading: false, refreshing: false, refresh })
  render(<Today org={org} access={access} />)
  fireEvent.click(screen.getByRole('button', { name: /Kit & space ready/ }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('did not save'))
  expect(screen.getByText('0 of 4 ready')).toBeInTheDocument()
})

test('saved org assets do not appear without the branding entitlement', () => {
  const { container } = render(<Today org={{ ...org, branding_enabled: false }} access={access} />)
  expect(screen.getByText('LaunchSession')).toBeInTheDocument()
  expect(screen.queryByText('Community Club')).not.toBeInTheDocument()
  expect(container.querySelector('img')).toHaveAttribute('src', '/logo.png')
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
