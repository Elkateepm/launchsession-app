import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import NewsletterStudio from './NewsletterStudio'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn(), auth: { getSession: jest.fn() } } }))
jest.mock('../../context/OrgContext', () => ({
  useTerms: () => ({ person: 'player', people: 'players', sessions: 'training sessions', Sessions: 'Training', Groups: 'Squads' }),
}))

const org = { id: 'org-a', name: 'Riverside FC', primary_color: '#0E7C86', secondary_color: '#F6B44B', branding_enabled: true }
const rows = {
  newsletters: [
    { id: 'n1', status: 'draft', subject: 'Half-term news', created_at: '2026-12-01T10:00:00Z', blocks: [], audience_roles: ['parent'] },
    { id: 'n2', status: 'scheduled', subject: 'Christmas fixtures', scheduled_at: '2026-12-20T09:00:00Z', created_at: '2026-12-02T10:00:00Z', blocks: [] },
    { id: 'n3', status: 'sent', subject: 'November round-up', sent_at: '2026-11-30T10:00:00Z', created_at: '2026-11-30T09:00:00Z', recipient_count: 40, sent_count: 38, failed_count: 2 },
  ],
  sessions: [
    { id: 's1', title: 'Under 12s training', session_date: '2099-01-10', start_time: '17:00:00', end_time: '18:00:00', location: 'Park', status: 'scheduled' },
    { id: 's2', title: 'Cancelled one', session_date: '2099-01-11', status: 'cancelled' },
  ],
}

beforeEach(() => {
  supabase.from.mockImplementation(table => {
    const q = {}
    ;['select', 'eq', 'gte', 'lte', 'in', 'order', 'limit', 'update', 'insert', 'delete'].forEach(m => { q[m] = jest.fn(() => q) })
    q.single = jest.fn(() => Promise.resolve({ data: null, error: null }))
    q.then = (resolve, reject) => Promise.resolve({ data: rows[table] || [], error: null }).then(resolve, reject)
    return q
  })
  supabase.rpc.mockImplementation((name) => Promise.resolve({
    data: name === 'resolve_newsletter_audience'
      ? [{ email: 'a@x.test', source: 'parent' }, { email: 'b@x.test', source: 'parent' }, { email: 'c@x.test', source: 'volunteer' }, { email: 'd@x.test', source: 'parent', suppressed: true }]
      : [],
    error: null,
  }))
})
afterEach(() => jest.clearAllMocks())

test('home shows the plan: scheduled, drafts and sent with delivery numbers', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} />)
  expect(await screen.findByText('Christmas fixtures')).toBeInTheDocument()
  expect(screen.getByText('Half-term news')).toBeInTheDocument()
  expect(screen.getByText(/38 delivered · 2 failed/)).toBeInTheDocument()
  expect(screen.getByText('Coming up')).toBeInTheDocument()
  // Org terms in the copy.
  expect(screen.getByText(/add your news and training sessions/)).toBeInTheDocument()
})

test('a template opens the composer with the real next sessions filled in', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} />)
  await screen.findByText('Christmas fixtures')
  fireEvent.click(screen.getByRole('button', { name: /What's on/ }))
  expect(await screen.findByDisplayValue(`What's on over the next few weeks`)).toBeInTheDocument()
  // The dates block picks up the scheduled session and leaves out the cancelled one.
  expect(await screen.findByText(/1 date · Upcoming training sessions/)).toBeInTheDocument()
  // Below desktop width the preview is a tab of its own, with phone and desktop sizes.
  fireEvent.click(screen.getByRole('tab', { name: /Preview/ }))
  expect(screen.getByRole('tab', { name: /Phone/ })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByTitle('Newsletter preview')).toBeInTheDocument()
})

test('who-gets-it shows counts per role and skips the unsubscribed', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} />)
  await screen.findByText('Christmas fixtures')
  fireEvent.click(screen.getByRole('button', { name: /Blank page/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Who gets it/ }))
  const parents = await screen.findByRole('button', { name: /Parents of your players/ })
  expect(within(parents).getByText('2 people')).toBeInTheDocument()
  expect(await screen.findByText(/1 person has unsubscribed/)).toBeInTheDocument()
})

test('the mailing list lets the team record an unsubscribe', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} />)
  await screen.findByText('Christmas fixtures')
  fireEvent.click(screen.getByRole('button', { name: /Mailing list/ }))
  expect(await screen.findByText('Someone asked to stop?')).toBeInTheDocument()
  expect(await screen.findByText('Nobody has unsubscribed.')).toBeInTheDocument()
})

test('skipping straight to Send still counts the audience', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} />)
  await screen.findByText('Christmas fixtures')
  fireEvent.click(screen.getByRole('button', { name: /Monthly update/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Send' }))
  expect(await screen.findByText('3 people will get it')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Send to 3 people' })).toBeEnabled()
})

test('another page can open the mailing list directly', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} openView={{ name: 'list', token: 1 }} />)
  expect(await screen.findByText('Your mailing list')).toBeInTheDocument()
})


test('Broadcast Station can open a blank newsletter addressed only to the mailing list', async () => {
  render(<NewsletterStudio org={org} session={{ user: { id: 'u1' } }} openView={{ name: 'compose_subscribers', token: 2 }} />)
  fireEvent.click(await screen.findByRole('button', { name: /Who gets it/ }))
  await screen.findByRole('button', { name: /Mailing list sign-ups/ })
  const asked = supabase.rpc.mock.calls.filter(c => c[0] === 'resolve_newsletter_audience').map(c => c[1].p_roles)
  expect(asked).toContainEqual(['subscriber'])
  expect(asked).not.toContainEqual(['parent', 'subscriber'])
})
