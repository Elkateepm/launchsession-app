import React from 'react'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import ConnectSection from './ConnectSection'

let mockState = null
let mockCalls = []
jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (name, args) => {
      mockCalls.push([name, args])
      return Promise.resolve({ data: name === 'my_website_state' ? mockState : null, error: null })
    },
    from: () => ({}),
  },
}))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../shared/OrgPageHero', () => ({ __esModule: true, default: () => null, orgBrand: () => ({}), heroButtons: () => ({ main: {} }) }))
beforeEach(() => { mockCalls = [] })

const org = { id: 'o1', name: 'Test Org', website: 'https://test.org' }

test('without Connect, an admin can request it from Settings', async () => {
  mockState = { enabled: false, request: null }
  render(<ConnectSection org={org} />)
  const btn = await screen.findByRole('button', { name: /Request LaunchSession Connect/ })
  expect(screen.getByDisplayValue('https://test.org')).toBeInTheDocument()
  mockState = { enabled: false, request: { status: 'pending', created_at: '2026-12-22T10:00:00Z' } }
  fireEvent.click(btn)
  await waitFor(() => expect(mockCalls.some(([n]) => n === 'request_website_addon')).toBe(true))
  expect(mockCalls.find(([n]) => n === 'request_website_addon')[1]).toEqual({ p_website_url: 'https://test.org', p_message: null })
  expect(await screen.findByText(/Request sent/)).toBeInTheDocument()
  expect(await screen.findByText(/^Requested/)).toBeInTheDocument()
})

test('a pending request shows as requested and can be withdrawn', async () => {
  mockState = { enabled: false, request: { status: 'pending', created_at: '2026-12-22T10:00:00Z' } }
  render(<ConnectSection org={org} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Withdraw request' }))
  await waitFor(() => expect(mockCalls.some(([n]) => n === 'withdraw_website_addon_request')).toBe(true))
})

test('with Connect on, it points to the Website page instead', async () => {
  mockState = { enabled: true }
  const open = jest.fn()
  render(<ConnectSection org={org} onOpenWebsite={open} />)
  expect(await screen.findByText('LaunchSession Connect is on')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Request/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open Website' }))
  expect(open).toHaveBeenCalled()
})
