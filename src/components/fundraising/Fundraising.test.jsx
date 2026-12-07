import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import Fundraising from './Fundraising'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: jest.fn() }))
// Child panels have their own suites; stub them so this one stays about
// the hub chrome — header actions and the tab bars.
jest.mock('./FundingMarketplace', () => () => <div>Marketplace stub</div>)
jest.mock('./FundraisingCalendar', () => () => <div>Calendar stub</div>)
jest.mock('./DocumentVault', () => () => <div>Documents stub</div>)
jest.mock('./ApplicationTracker', () => () => <div>Applications stub</div>)
jest.mock('./donations/DonationsLedger', () => () => <div>Ledger stub</div>)
jest.mock('./donations/SupportersPanel', () => () => <div>Supporters stub</div>)
jest.mock('./donations/GiftAidPanel', () => () => <div>Gift Aid stub</div>)
jest.mock('./donations/OnlineGivingPanel', () => () => <div>Online giving stub</div>)
jest.mock('./donations/ImportPanel', () => () => <div>Import stub</div>)
jest.mock('./donations/ReportsPanel', () => () => <div>Reports stub</div>)
jest.mock('./donations/RecordDonationDrawer', () => () => <div>Record drawer stub</div>)
jest.mock('../orbit/OrbitIcon', () => () => null)

const ADMIN_CAPS = {
  aggregates: true, donor_details: true, record_donations: true,
  manage_campaigns: true, grants_read: true, manage_grants: true,
  export_gift_aid: true, payments_refunds: true, online_giving_plan: false,
}

// Chainable query stand-in: every builder method returns the chain, and
// the chain itself resolves like the real query does.
function chain(data = []) {
  const c = {}
  for (const m of ['select', 'eq', 'neq', 'is', 'order', 'limit']) c[m] = () => c
  c.then = (resolve) => resolve({ data, error: null })
  return c
}

const org = { id: 'org-1', name: 'Riverside Youth Club' }

beforeEach(() => {
  jest.clearAllMocks()
  Element.prototype.scrollTo = jest.fn()
  window.matchMedia = (query) => ({
    matches: false, media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  })
  supabase.rpc.mockImplementation((name) => Promise.resolve(
    name === 'fundraising_capabilities' ? { data: ADMIN_CAPS, error: null } : { data: null, error: null }))
  supabase.from.mockImplementation(() => chain([]))
})

test('mobile: tab bar is sticky and swipeable, switching tabs scrolls the active tab into view', async () => {
  useIsMobile.mockReturnValue(true)
  render(<Fundraising org={org} session={{}} isAdmin />)
  const tablist = await screen.findByRole('tablist')
  expect(tablist.style.overflowX).toBe('auto')
  expect(tablist.style.flexWrap).toBe('nowrap')
  expect(tablist.parentElement.style.position).toBe('sticky')
  // The page root must not size to its min-content (the nowrap rows'
  // full width) or WebKit pushes the page wider than the phone.
  const root = screen.getByRole('heading', { name: 'Fundraising' }).closest('div').parentElement.parentElement
  expect(root.style.width).toBe('100%')
  expect(root.style.minWidth).toBe('0')
  // The edge fade is an overlay, never a mask on the scroller.
  expect(tablist.getAttribute('style')).not.toMatch(/mask/i)
  expect(tablist.style.minWidth).toBe('0')

  Element.prototype.scrollTo.mockClear()
  fireEvent.click(screen.getByRole('tab', { name: 'Grants Pipeline' }))
  expect(screen.getByRole('tab', { name: 'Grants Pipeline' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'false')
  expect(screen.getByText('Marketplace stub')).toBeInTheDocument()
  expect(Element.prototype.scrollTo).toHaveBeenCalled()
})

test('mobile: grants sub-tabs sit in one swipeable row and still switch', async () => {
  useIsMobile.mockReturnValue(true)
  render(<Fundraising org={org} session={{}} isAdmin />)
  fireEvent.click(await screen.findByRole('tab', { name: 'Grants Pipeline' }))
  const applications = screen.getByRole('button', { name: 'Applications' })
  expect(applications.parentElement.style.overflowX).toBe('auto')
  expect(applications.parentElement.style.flexWrap).toBe('nowrap')
  fireEvent.click(applications)
  expect(screen.getByText('Applications stub')).toBeInTheDocument()
  expect(applications).toHaveAttribute('aria-pressed', 'true')
})

test('mobile: header actions get their own row, Record donation wide, and open the drawer', async () => {
  useIsMobile.mockReturnValue(true)
  render(<Fundraising org={org} session={{}} isAdmin />)
  const record = await screen.findByRole('button', { name: 'Record donation' })
  expect(record.style.minHeight).toBe('48px')
  expect(record.style.flexGrow).toBe('1')
  expect(screen.getByRole('button', { name: 'New campaign' }).style.minHeight).toBe('48px')
  fireEvent.click(record)
  expect(screen.getByText('Record drawer stub')).toBeInTheDocument()
})

test('mobile: without record permission the lone New campaign button stretches instead', async () => {
  useIsMobile.mockReturnValue(true)
  supabase.rpc.mockImplementation((name) => Promise.resolve(
    name === 'fundraising_capabilities'
      ? { data: { ...ADMIN_CAPS, donor_details: false, record_donations: false }, error: null }
      : { data: null, error: null }))
  render(<Fundraising org={org} session={{}} isAdmin={false} />)
  const create = await screen.findByRole('button', { name: 'New campaign' })
  expect(screen.queryByRole('button', { name: 'Record donation' })).not.toBeInTheDocument()
  expect(create.style.flexGrow).toBe('1')
})

test('desktop: tab bar wraps in flow exactly as before, header buttons keep their size', async () => {
  useIsMobile.mockReturnValue(false)
  render(<Fundraising org={org} session={{}} isAdmin />)
  const tablist = await screen.findByRole('tablist')
  expect(tablist.style.flexWrap).toBe('wrap')
  expect(tablist.style.overflowX).toBe('')
  expect(tablist.parentElement.style.position).toBe('')
  const record = screen.getByRole('button', { name: 'Record donation' })
  expect(record.style.minHeight).toBe('44px')
  expect(record.style.flexGrow).toBe('')
  fireEvent.click(screen.getByRole('tab', { name: 'Supporters' }))
  expect(screen.getByText('Supporters stub')).toBeInTheDocument()
})
