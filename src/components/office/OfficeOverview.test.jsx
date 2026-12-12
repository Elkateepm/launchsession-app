import React from 'react'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import OfficeOverview from './OfficeOverview'
import { supabase } from '../../lib/supabase'
import { OFFICE_TABS } from '../dashboard/sidebar/navConfig'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../context/ModuleAccessContext', () => ({ useModuleAccess: () => ({ levels: {}, loading: false }) }))

const org = { id: 'org-a', name: 'Community Club', branding_enabled: true }
const values = { org_forms: 2, newsletters: 1, payment_transactions: 0, resource_bookings: 3, templates: 4 }
// The hub's detail queries read rows as well as counts.
const rows = {
  newsletters: [{ id: 'n1', status: 'draft', subject: 'December news' }],
  payment_charge_balances: [{ id: 'c1', computed_status: 'unpaid', remaining: 20, due_date: '2020-01-01' }],
  resource_bookings: [{ id: 'b1', status: 'pending', start_time: '2099-01-01T10:00:00Z' }],
}

function countsFrom(results) {
  supabase.from.mockImplementation(table => {
    const query = {
      select: jest.fn(() => query), eq: jest.fn(() => query),
      gte: jest.fn(() => query), neq: jest.fn(() => query),
      in: jest.fn(() => query), is: jest.fn(() => query), order: jest.fn(() => query), limit: jest.fn(() => query),
      then: (resolve, reject) => Promise.resolve(results[table]).then(resolve, reject),
    }
    return query
  })
}

beforeEach(() => countsFrom(Object.fromEntries(Object.keys({ ...values, ...rows }).map(key => [key, { count: values[key], data: rows[key] || [] }]))))
afterEach(() => jest.clearAllMocks())

test('Needs you lists real jobs from each tool, urgent first, and opens the tool', async () => {
  const onSelect = jest.fn()
  render(<OfficeOverview org={org} tabs={OFFICE_TABS} onSelect={onSelect} newResponses={2} />)
  const needs = screen.getByRole('region', { name: 'Needs you' })
  fireEvent.click(within(needs).getByRole('button', { name: /2 new form replies/i }))
  expect(onSelect).toHaveBeenLastCalledWith('forms')
  fireEvent.click(await within(needs).findByRole('button', { name: /£20 overdue/i }))
  expect(onSelect).toHaveBeenLastCalledWith('payments')
  expect(within(needs).getByRole('button', { name: /1 booking to approve/i })).toBeInTheDocument()
  fireEvent.click(within(needs).getByRole('button', { name: /1 newsletter draft. Continue writing/i }))
  expect(onSelect).toHaveBeenLastCalledWith('newsletter')
  const order = within(needs).getAllByRole('button').map(b => b.getAttribute('aria-label'))
  expect(order[0]).toMatch(/form replies/)
  expect(order[order.length - 1]).toMatch(/newsletter draft/)
  fireEvent.click(screen.getByRole('button', { name: /Parent Portal/i }))
  expect(onSelect).toHaveBeenLastCalledWith('parent_portal')
})

test('hidden modules are neither queried nor offered as shortcuts', async () => {
  render(<OfficeOverview org={org} tabs={OFFICE_TABS.filter(t => t.tab === 'templates')} onSelect={() => {}} userRole="admin" newResponses={5} />)
  await screen.findByText('4 ready to use')
  expect(supabase.from).toHaveBeenCalledTimes(1)
  expect(supabase.from).toHaveBeenCalledWith('templates')
  expect(screen.queryByRole('button', { name: /Forms|replies|Newsletter|HR|Parent Portal/i })).not.toBeInTheDocument()
})

test('replaces counts when permitted tabs change without changing their number', async () => {
  const { rerender } = render(<OfficeOverview org={org} tabs={OFFICE_TABS.filter(t => t.tab === 'templates')} onSelect={() => {}} />)
  await screen.findByText('4 ready to use')
  rerender(<OfficeOverview org={org} tabs={OFFICE_TABS.filter(t => t.tab === 'newsletter')} onSelect={() => {}} />)
  await screen.findByText('1 draft')
  expect(screen.queryByText('4 ready to use')).not.toBeInTheDocument()
})

test('clears previous org counts immediately and ignores late responses', async () => {
  let finishOld
  const pending = new Promise(resolve => { finishOld = resolve })
  countsFrom({ newsletters: pending })
  const tabs = OFFICE_TABS.filter(t => t.tab === 'newsletter')
  const { rerender } = render(<OfficeOverview org={org} tabs={tabs} onSelect={() => {}} />)
  countsFrom({ newsletters: { count: 0 } })
  rerender(<OfficeOverview org={{ ...org, id: 'org-b' }} tabs={tabs} onSelect={() => {}} />)
  await screen.findByText('Nothing in draft')
  await act(async () => { finishOld({ count: 17 }) })
  expect(screen.queryByText('17 drafts')).not.toBeInTheDocument()
  expect(screen.queryByText(/17 newsletter drafts/)).not.toBeInTheDocument()
})

test('unavailable counts do not invent zero activity or hide known replies', async () => {
  countsFrom({ org_forms: { error: { message: 'Unavailable' } }, newsletters: { error: { message: 'Unavailable' } } })
  render(<OfficeOverview org={org} tabs={OFFICE_TABS.filter(t => ['forms', 'newsletter'].includes(t.tab))} onSelect={() => {}} newResponses={1} />)
  expect(screen.getByRole('button', { name: /1 new form reply/i })).toBeInTheDocument()
  await waitFor(() => expect(supabase.from).toHaveBeenCalled())
  expect(screen.queryByText('Nothing in draft')).not.toBeInTheDocument()
  expect(screen.queryByText('No live forms')).not.toBeInTheDocument()
})

test('the tool directory and shortcuts still open the dashboard destinations', async () => {
  const onSelect = jest.fn()
  render(<OfficeOverview org={org} tabs={OFFICE_TABS} onSelect={onSelect} />)
  const directory = within(screen.getByRole('region', { name: 'Your tools' }))
  await directory.findByText('4 ready to use')
  expect(directory.getAllByRole('button')).toHaveLength(OFFICE_TABS.length)
  for (const t of OFFICE_TABS) {
    fireEvent.click(directory.getByRole('button', { name: new RegExp('^' + t.label) }))
    expect(onSelect).toHaveBeenLastCalledWith(t.tab)
  }
  const shortcuts = within(screen.getByRole('navigation', { name: 'Office shortcuts' }))
  for (const [name, tab] of [['Write a newsletter', 'newsletter'], ['Forms', 'forms'], ['Payments', 'payments']]) {
    fireEvent.click(shortcuts.getByRole('button', { name }))
    expect(onSelect).toHaveBeenLastCalledWith(tab)
  }
  expect(directory.getByText('Coming soon')).toBeInTheDocument()
})

test('each monthly total and recent activity row opens its own tool', async () => {
  const onSelect = jest.fn()
  const now = new Date().toISOString()
  countsFrom({
    org_forms: { data: [], count: 1 },
    form_submissions: { data: [{ created_at: now, submitted_name: 'Sam', org_forms: { name: 'Feedback' } }], count: 1 },
    newsletters: { data: [{ status: 'sent', sent_at: now, subject: 'Update', sent_count: 18 }], count: 0 },
    payment_transactions: { data: [{ created_at: now, amount: 78.25 }], count: 1 },
    resource_bookings: { data: [{ created_at: now, start_time: now, resource_id: 'r1' }], count: 1 },
    resources: { data: [{ id: 'r1', name: 'Minibus' }] },
  })
  render(<OfficeOverview org={org} tabs={OFFICE_TABS} onSelect={onSelect} />)
  const monthly = within(screen.getByRole('region', { name: 'This month' }))
  const recent = within(await screen.findByRole('region', { name: 'Recent activity' }))
  for (const [tab, number, activity] of [
    ['forms', /Form replies/, /Sam replied to Feedback/],
    ['newsletter', /18 emails delivered/, /Update/],
    ['payments', /£78.25/, /payment recorded/],
    ['resource_booking', /Bookings this week/, /Minibus booked/],
  ]) {
    fireEvent.click(monthly.getByRole('button', { name: number }))
    expect(onSelect).toHaveBeenLastCalledWith(tab)
    fireEvent.click(recent.getByRole('button', { name: activity }))
    expect(onSelect).toHaveBeenLastCalledWith(tab)
  }
})

test('failed queries do not show a false all-clear or prevent navigation', async () => {
  const onSelect = jest.fn()
  countsFrom({ newsletters: { error: { message: 'Unavailable' } } })
  render(<OfficeOverview org={org} tabs={OFFICE_TABS.filter(t => t.tab === 'newsletter')} onSelect={onSelect} />)
  await screen.findByText('Some tools couldn’t be checked.')
  expect(screen.queryByText('Nothing waiting on you.')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Write a newsletter' }))
  expect(onSelect).toHaveBeenCalledWith('newsletter')
})

test('HR tasks cannot linger when the active organisation changes', async () => {
  const tabs = OFFICE_TABS.filter(t => t.tab === 'hr')
  countsFrom({ hr_needs_attention: { count: 42, data: [] } })
  const { rerender } = render(<OfficeOverview org={org} tabs={tabs} onSelect={() => {}} userRole="admin" />)
  await screen.findByText('42 HR tasks')
  countsFrom({ hr_needs_attention: { count: 0, data: [] } })
  rerender(<OfficeOverview org={{ ...org, id: 'other' }} tabs={tabs} onSelect={() => {}} userRole="admin" />)
  expect(screen.queryByText('42 HR tasks')).not.toBeInTheDocument()
  await screen.findByText('Nothing waiting on you.')
})
