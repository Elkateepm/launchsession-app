import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import SupportBanner from './SupportBanner'

const mockRpc = jest.fn(() => Promise.resolve({ data: null, error: null }))
jest.mock('../../lib/supabase', () => ({ supabase: { rpc: (...a) => mockRpc(...a) } }))

const inHours = h => new Date(Date.now() + h * 3600000).toISOString()
const pending = { id: 'g1', status: 'pending', reason: 'Check the imported sessions', requested_by_name: 'Sam Support', inside: false }
const approved = { id: 'g1', status: 'approved', expires_at: inHours(5), decided_by_name: 'Ada', inside: true }

beforeEach(() => {
  // CRA resets mocks between tests, so the implementation goes back on here.
  mockRpc.mockImplementation(() => Promise.resolve({ data: null, error: null }))
  window.confirm = jest.fn(() => true)
})

test('nothing for an ordinary member', () => {
  const { container } = render(<SupportBanner access={{ inside: null, open: null, can_decide: false }} refresh={() => {}} tab="home" />)
  expect(container).toBeEmptyDOMElement()
})

test('an open grant is not shown to someone who cannot decide', () => {
  const { container } = render(<SupportBanner access={{ inside: null, open: approved, can_decide: false }} refresh={() => {}} tab="home" />)
  expect(container).toBeEmptyDOMElement()
})

test('owners and admins get the approval card on Home and approve it', async () => {
  const refresh = jest.fn()
  render(<SupportBanner access={{ open: pending, can_decide: true }} refresh={refresh} tab="home" />)
  expect(screen.getByText(/asking to open your account/)).toBeInTheDocument()
  expect(screen.getByText(/Check the imported sessions/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('Approve for 24 hours'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('support_decide', { p_grant_id: 'g1', p_approve: true, p_note: null }))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
})

test('decline sends a refusal', async () => {
  render(<SupportBanner access={{ open: pending, can_decide: true }} refresh={() => {}} tab="home" />)
  fireEvent.click(screen.getByText('Decline'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('support_decide', { p_grant_id: 'g1', p_approve: false, p_note: null }))
})

test('away from Home a waiting request is a one-line prompt', () => {
  const onReview = jest.fn()
  render(<SupportBanner access={{ open: pending, can_decide: true }} refresh={() => {}} tab="planner" onReview={onReview} />)
  fireEvent.click(screen.getByText('Review'))
  expect(onReview).toHaveBeenCalled()
  expect(screen.queryByText('Approve for 24 hours')).toBeNull()
})

test('while support is inside, every page shows the banner with End access', async () => {
  const refresh = jest.fn()
  render(<SupportBanner access={{ open: approved, can_decide: true }} refresh={refresh} tab="planner" />)
  expect(screen.getByText('LaunchSession support is in your account')).toBeInTheDocument()
  expect(screen.getByText(/h left|min left/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('End access'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('support_end', { p_grant_id: 'g1' }))
})

test('support sees where they are, logs the page, and can leave', async () => {
  delete window.location
  window.location = { origin: 'https://app.example', replace: jest.fn() }
  const inside = { grant_id: 'g1', org_name: 'Livity', expires_at: inHours(3), home_org_slug: 'home-org' }
  render(<SupportBanner access={{ inside, open: null, can_decide: false }} refresh={() => {}} tab="children" pageName="Young people" />)
  expect(screen.getByText(/in Livity as an admin/)).toBeInTheDocument()
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('support_log_view', { p_page: 'Young people' }))
  fireEvent.click(screen.getByText('Leave'))
  await waitFor(() => expect(mockRpc).toHaveBeenCalledWith('support_leave'))
  await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith('https://app.example/dashboard?org=home-org'))
})

test('when access ends under support, they are sent home', async () => {
  delete window.location
  window.location = { origin: 'https://app.example', replace: jest.fn() }
  const inside = { grant_id: 'g1', org_name: 'Livity', expires_at: inHours(1), home_org_slug: 'home-org' }
  const { rerender } = render(<SupportBanner access={{ inside, open: null, can_decide: false }} refresh={() => {}} tab="home" />)
  rerender(<SupportBanner access={{ inside: null, open: null, can_decide: false }} refresh={() => {}} tab="home" />)
  await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith('https://app.example/dashboard?org=home-org'))
})
