import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import VolunteersToInvite from './VolunteersToInvite'

const updates = []
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: () => Promise.resolve({ data: { session: { access_token: 't' } } }),
    },
    from: table => ({
      update: patch => ({ eq: (col, val) => { updates.push({ table, patch, col, val }); return Promise.resolve({ error: null }) } }),
    }),
  },
}))

const org = { id: 'o1', slug: 'livity' }
const people = [
  { id: 'a1', first_name: 'Maria', last_name: 'Correia', email: 'maria@example.com', phone: '07700 900001', skills: ['Youth Support'], notes: 'PVG: registered' },
  { id: 'a2', first_name: 'Will', last_name: 'Golding', email: 'will@example.com' },
  { id: 'a3', first_name: 'Sam', last_name: 'Noemail', email: null },
]

beforeAll(() => { global.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } })
beforeEach(() => {
  updates.length = 0
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, user_id: 'u1' }) }))
})

test('shows nothing when everyone is on LaunchSession', () => {
  const { container } = render(<VolunteersToInvite org={org} people={[]} />)
  expect(container).toBeEmptyDOMElement()
})

test('lists each volunteer, and someone with no email cannot be invited', () => {
  render(<VolunteersToInvite org={org} people={people} />)
  expect(screen.getByText('Not on LaunchSession yet')).toBeInTheDocument()
  expect(screen.getByText('Maria Correia')).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: 'Invite' })).toHaveLength(2)
  expect(screen.getByText('Needs an email')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Invite all (2)' })).toBeInTheDocument()
})

test('invite sends a volunteer invite tied to their record, then refreshes', async () => {
  const onChanged = jest.fn()
  render(<VolunteersToInvite org={org} people={people} onChanged={onChanged} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Invite' })[0])
  expect(await screen.findByText('Invite sent to maria@example.com.')).toBeInTheDocument()
  expect(onChanged).toHaveBeenCalled()
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
    email: 'maria@example.com', name: 'Maria Correia', org_id: 'o1', org_slug: 'livity', role: 'volunteer', application_id: 'a1',
  })
})

test('invite all asks first, sends one invite per person with an email, and reports failures', async () => {
  window.confirm = jest.fn(() => true)
  global.fetch = jest.fn((url, opts) => {
    const body = JSON.parse(opts.body)
    return Promise.resolve(body.email === 'will@example.com'
      ? { ok: false, json: () => Promise.resolve({ error: 'This email is already on your team as admin, so it was not changed to volunteer.' }) }
      : { ok: true, json: () => Promise.resolve({ success: true }) })
  })
  const onChanged = jest.fn()
  render(<VolunteersToInvite org={org} people={people} onChanged={onChanged} />)
  fireEvent.click(screen.getByRole('button', { name: 'Invite all (2)' }))
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('2 volunteers'))
  expect(await screen.findByText(/Sent 1 of 2\. Not sent: Will Golding/)).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(2)
  expect(onChanged).toHaveBeenCalled()
})

test('invite all does nothing if they say no', () => {
  window.confirm = jest.fn(() => false)
  render(<VolunteersToInvite org={org} people={people} />)
  fireEvent.click(screen.getByRole('button', { name: 'Invite all (2)' }))
  expect(global.fetch).not.toHaveBeenCalled()
})

test('details show their notes, and taking someone off the list asks first and sends nothing', async () => {
  window.confirm = jest.fn(() => true)
  const onChanged = jest.fn()
  render(<VolunteersToInvite org={org} people={people} onChanged={onChanged} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[0])
  expect(screen.getByText('PVG: registered')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Take off this list' }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  expect(updates).toEqual([{ table: 'volunteer_applications', patch: { status: 'rejected', rejection_reason: 'Taken off the to-invite list' }, col: 'id', val: 'a1' }])
  expect(global.fetch).not.toHaveBeenCalled()
})

test('a server error is shown with the person it was for', async () => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'This email already has a LaunchSession account with another organisation, so it cannot be added here.' }) }))
  render(<VolunteersToInvite org={org} people={people} />)
  fireEvent.click(screen.getAllByRole('button', { name: 'Invite' })[1])
  expect(await screen.findByText(/Will Golding: This email already has a LaunchSession account/)).toBeInTheDocument()
})
