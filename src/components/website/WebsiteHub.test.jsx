import React from 'react'
import fs from 'fs'
import path from 'path'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import WebsiteHub from './WebsiteHub'

let mockState = null
let mockRows = {}
let mockCalls = []
const mockQuery = (table) => {
  const q = {
    select: () => q, eq: () => q, in: () => q, is: () => q, gte: () => q, lt: () => q,
    order: () => q, limit: () => q,
    insert: (row) => { mockCalls.push(['insert', table, row]); return q },
    update: (row) => { mockCalls.push(['update', table, row]); return q },
    delete: () => { mockCalls.push(['delete', table]); return q },
    then: (res) => Promise.resolve({ data: mockRows[table] || [], error: null }).then(res),
  }
  return q
}
jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (name, args) => {
      mockCalls.push(['rpc', name, args])
      return Promise.resolve({ data: name === 'my_website_state' ? mockState : null, error: null })
    },
    from: (table) => mockQuery(table),
  },
}))
beforeEach(() => { mockRows = {}; mockCalls = [] })
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => false }))
jest.mock('../shared/OrgPageHero', () => ({
  __esModule: true,
  default: ({ title, detail }) => <header><h1>{title}</h1><span>{detail}</span></header>,
  orgBrand: () => ({}),
  heroButtons: () => ({ main: {} }),
}))

const org = { id: 'o1', name: 'Test Org' }

test('switched off: admins see the add-on and its price', async () => {
  mockState = { enabled: false, can_manage: false, can_request: true, request: null }
  render(<WebsiteHub org={org} userRole="admin" userId="u1" />)
  expect(await screen.findByText(/Request LaunchSession Connect · £29.99\/month/)).toBeInTheDocument()
  expect(screen.getByText('£29.99')).toBeInTheDocument()
  expect(screen.getByText(/designed, connected and hosted by us/)).toBeInTheDocument()
})

test('switched on: managers get Enquiries, Timetable, Custom timetable and Site notice', async () => {
  mockState = { enabled: true, can_manage: true, public_timetable: false, website: 'example.org' }
  render(<WebsiteHub org={org} userRole="manager" userId="u1" />)
  for (const tab of ['Enquiries', 'Timetable', 'Custom timetable', 'Site notice']) {
    expect(await screen.findByRole('tab', { name: new RegExp(`^\\s*${tab}\\s*$`) })).toBeInTheDocument()
  }
  await waitFor(() => expect(screen.getByText('Nothing waiting')).toBeInTheDocument())
})

// The page once sat inside Dashboard's Office block, which only draws Office
// tabs, so ?tab=website rendered nothing (15 Dec 2026).
test('Dashboard renders the Website page outside the Office block', () => {
  const src = fs.readFileSync(path.join(__dirname, '../dashboard/Dashboard.jsx'), 'utf8')
  const at = src.indexOf("effectiveTab === 'website' && <WebsiteHub")
  const officeOpen = src.indexOf('<Office\n')
  const officeClose = src.indexOf('</Office>')
  expect(at).toBeGreaterThan(-1)
  expect(officeOpen).toBeGreaterThan(-1)
  expect(at > officeOpen && at < officeClose).toBe(false)
})

test('Mailing list: who joined on the website, where each stands, and the way into Newsletter', async () => {
  mockState = { enabled: true, can_manage: true, website: 'example.org' }
  mockRows = {
    newsletter_subscribers: [
      { id: 's1', first_name: 'Wendy', email: 'wendy@example.org', confirmed_at: '2026-12-18T10:00:00Z', created_at: '2026-12-18T09:00:00Z' },
      { id: 's2', first_name: 'Pat', email: 'pat@example.org', confirmed_at: null, created_at: '2026-12-19T09:00:00Z' },
      { id: 's3', first_name: '', email: 'gone@example.org', confirmed_at: '2026-12-17T10:00:00Z', created_at: '2026-12-17T09:00:00Z' },
    ],
    newsletter_unsubscribes: [{ email: 'GONE@example.org' }],
  }
  const onNavigate = jest.fn()
  render(<WebsiteHub org={org} userRole="admin" userId="u1" onNavigate={onNavigate} />)
  fireEvent.click(await screen.findByRole('tab', { name: /Mailing list/ }))
  const list = await screen.findByRole('list', { name: 'Latest sign-ups from your website' })
  expect(within(list).getByText('Wendy').closest('li')).toHaveTextContent('On the list')
  expect(within(list).getByText('Pat').closest('li')).toHaveTextContent('Waiting to confirm')
  // An unsubscribe is matched whatever the case of the address.
  expect(within(list).getByText('gone@example.org').closest('li')).toHaveTextContent('Unsubscribed')
  expect(within(list).getByText('gone@example.org').closest('li')).toHaveTextContent('No name given')
  expect(mockCalls).toContainEqual(['rpc', 'resolve_newsletter_audience', expect.objectContaining({ p_org_id: 'o1', p_roles: ['subscriber'] })])
  fireEvent.click(screen.getByRole('button', { name: 'See your mailing list' }))
  expect(onNavigate).toHaveBeenCalledWith('newsletter', { view: 'list' })
  fireEvent.click(screen.getByRole('button', { name: 'Write a newsletter' }))
  expect(onNavigate).toHaveBeenLastCalledWith('newsletter')
})

test('Mailing list without Newsletter access says where the list lives, and reads nothing', async () => {
  mockState = { enabled: true, can_manage: true, website: 'example.org' }
  render(<WebsiteHub org={org} userRole="manager" userId="u1" newsletterAccess={false} />)
  fireEvent.click(await screen.findByRole('tab', { name: /Mailing list/ }))
  expect(await screen.findByText('Your mailing list lives in Newsletter')).toBeInTheDocument()
  expect(mockCalls.some(c => c[0] === 'rpc' && c[1] === 'resolve_newsletter_audience')).toBe(false)
})

test('Dashboard lets the Website page open Newsletter, and tells it who can see the list', () => {
  const src = fs.readFileSync(path.join(__dirname, '../dashboard/Dashboard.jsx'), 'utf8')
  const at = src.indexOf("effectiveTab === 'website' && <WebsiteHub")
  const tag = src.slice(at, src.indexOf('/>', at))
  expect(tag).toContain('onNavigate={handleSetTab}')
  expect(tag).toContain("newsletterAccess={hasModule('messaging') && moduleLevel('messaging') !== 'none'}")
  expect(src).toContain('<NewsletterStudio org={org} session={session} openView={newsletterView} />')
})

const openCustom = async (role, state) => {
  mockState = { enabled: true, can_manage: true, website: 'example.org', ...state }
  render(<WebsiteHub org={org} userRole={role} userId="u1" />)
  fireEvent.click(await screen.findByRole('tab', { name: /Custom timetable/ }))
  return screen.findByRole('region', { name: 'Custom timetable' })
}

test('custom timetable: an entry is written once and saved as a weekly row', async () => {
  const tab = await openCustom('manager', { public_timetable: true, public_timetable_source: 'sessions' })
  expect(await within(tab).findByText(/Nothing here yet/)).toBeInTheDocument()
  // Managers write it; owners and admins choose what the website lists.
  expect(within(tab).getByText('Not on your website yet')).toBeInTheDocument()
  expect(within(tab).getByText(/An owner or admin can switch it to this timetable/)).toBeInTheDocument()
  expect(within(tab).queryByRole('radiogroup', { name: 'What your website lists' })).toBeNull()

  fireEvent.click(within(tab).getByRole('button', { name: 'Add to timetable' }))
  expect(within(tab).getByRole('alert')).toHaveTextContent(/Say what's on/)

  fireEvent.change(within(tab).getByLabelText("What's on"), { target: { value: ' Youth Club ' } })
  fireEvent.change(within(tab).getByLabelText('Day'), { target: { value: '1' } })
  fireEvent.change(within(tab).getByLabelText('Starts'), { target: { value: '17:00' } })
  fireEvent.change(within(tab).getByLabelText(/^Ends/), { target: { value: '19:00' } })
  fireEvent.change(within(tab).getByLabelText(/^Where/), { target: { value: 'Jack Kane Centre' } })
  fireEvent.change(within(tab).getByLabelText(/^Note for visitors/), { target: { value: 'Free, just turn up' } })
  fireEvent.click(within(tab).getByRole('button', { name: 'Add to timetable' }))

  await waitFor(() => expect(mockCalls.some(c => c[0] === 'insert')).toBe(true))
  const [, table, row] = mockCalls.find(c => c[0] === 'insert')
  expect(table).toBe('website_timetable_entries')
  expect(row).toEqual({
    org_id: 'o1', title: 'Youth Club', weekday: 1, on_date: null, starts_on: null, ends_on: null,
    start_time: '17:00', end_time: '19:00', location: 'Jack Kane Centre', age_range: null,
    session_type: 'activity', note: 'Free, just turn up',
  })
  expect(await screen.findByText('Youth Club added: Mondays at 17:00.')).toBeInTheDocument()
})

test('custom timetable: admins choose what the website lists', async () => {
  mockRows.website_timetable_entries = [
    { id: 'e1', title: 'Youth Club', weekday: 1, start_time: '17:00:00', end_time: '19:00:00', session_type: 'activity', hidden: false },
  ]
  const tab = await openCustom('admin', { public_timetable: true, public_timetable_source: 'sessions' })
  expect(await within(tab).findByText('Youth Club')).toBeInTheDocument()
  const choice = within(tab).getByRole('radiogroup', { name: 'What your website lists' })
  expect(within(choice).getByRole('radio', { name: 'Planned sessions' })).toHaveAttribute('aria-checked', 'true')
  fireEvent.click(within(choice).getByRole('radio', { name: 'This timetable' }))
  await waitFor(() => expect(mockCalls).toContainEqual(['rpc', 'set_public_timetable_source', { p_source: 'custom' }]))
  // Already on: choosing doesn't touch the on/off switch.
  expect(mockCalls.some(c => c[1] === 'set_public_timetable')).toBe(false)
})

test('custom timetable: with the timetable off, one button shows it and turns it on', async () => {
  const tab = await openCustom('owner', { public_timetable: false, public_timetable_source: 'sessions' })
  expect(within(tab).getByText('Your website isn\'t showing a timetable')).toBeInTheDocument()
  fireEvent.click(within(tab).getByRole('button', { name: 'Show on your website' }))
  await waitFor(() => expect(mockCalls).toContainEqual(['rpc', 'set_public_timetable', { p_on: true }]))
  const order = mockCalls.filter(c => c[0] === 'rpc' && c[1].startsWith('set_')).map(c => c[1])
  expect(order).toEqual(['set_public_timetable_source', 'set_public_timetable'])
})

test('timetable tab: on the custom timetable, it says so instead of listing sessions', async () => {
  mockState = { enabled: true, can_manage: true, public_timetable: true, public_timetable_source: 'custom', website: 'example.org' }
  render(<WebsiteHub org={org} userRole="admin" userId="u1" />)
  fireEvent.click(await screen.findByRole('tab', { name: /^\s*Timetable\s*$/ }))
  expect(await screen.findByText('Your website shows your custom timetable')).toBeInTheDocument()
  expect(screen.queryByText('Next 7 days')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open the custom timetable' }))
  expect(await screen.findByRole('region', { name: 'Custom timetable' })).toBeInTheDocument()
})

test('custom timetable: Edit fills the form with the entry, and saving changes that entry', async () => {
  mockRows.website_timetable_entries = [
    { id: 'e3', title: 'Term football', weekday: 2, starts_on: '2027-01-06', ends_on: '2027-03-31', start_time: '18:00:00', end_time: '19:30:00',
      location: 'Jack Kane Centre', age_range: '8–14', session_type: 'sports', note: 'Bring trainers', hidden: false },
  ]
  const tab = await openCustom('manager', { public_timetable: true, public_timetable_source: 'custom' })
  fireEvent.click(await within(tab).findByRole('button', { name: 'Edit Term football' }))
  expect(within(tab).getByRole('heading', { name: 'Edit entry' })).toBeInTheDocument()
  expect(within(tab).getByLabelText('Day')).toHaveValue('2')
  expect(within(tab).getByLabelText('Kind of session')).toHaveValue('sports')
  expect(within(tab).getByLabelText(/^From/)).toHaveValue('2027-01-06')
  expect(within(tab).getByLabelText('Starts')).toHaveValue('18:00')
  fireEvent.change(within(tab).getByLabelText('Starts'), { target: { value: '18:15' } })
  fireEvent.click(within(tab).getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(mockCalls.some(c => c[0] === 'update')).toBe(true))
  const [, table, row] = mockCalls.find(c => c[0] === 'update')
  expect(table).toBe('website_timetable_entries')
  expect(row).toMatchObject({ title: 'Term football', weekday: 2, start_time: '18:15', end_time: '19:30', session_type: 'sports', starts_on: '2027-01-06', ends_on: '2027-03-31' })
  expect(row.org_id).toBeUndefined()
})

test('custom timetable: delete asks first', async () => {
  mockRows.website_timetable_entries = [
    { id: 'e5', title: 'Christmas party', on_date: '2099-12-19', start_time: '18:30:00', session_type: 'celebration', hidden: false },
  ]
  const tab = await openCustom('admin', { public_timetable: true, public_timetable_source: 'both' })
  fireEvent.click(await within(tab).findByRole('button', { name: 'Delete Christmas party' }))
  expect(mockCalls.some(c => c[0] === 'delete')).toBe(false)
  fireEvent.click(within(tab).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(mockCalls).toContainEqual(['delete', 'website_timetable_entries']))
  expect(await within(tab).findByText(/Nothing here yet/)).toBeInTheDocument()
})

test('timetable tab: lists the next 7 days, as the website does', async () => {
  mockState = { enabled: true, can_manage: true, public_timetable: true, public_timetable_source: 'sessions', website: 'example.org' }
  render(<WebsiteHub org={org} userRole="admin" userId="u1" />)
  fireEvent.click(await screen.findByRole('tab', { name: /^\s*Timetable\s*$/ }))
  expect(await screen.findByText('Next 7 days')).toBeInTheDocument()
  expect(screen.getByText(/^The next 7 days of activities/)).toBeInTheDocument()
})

test('custom timetable: a one-off further ahead says when it reaches the website', async () => {
  const tab = await openCustom('manager', { public_timetable: true, public_timetable_source: 'custom' })
  fireEvent.click(within(tab).getByRole('radio', { name: 'One date' }))
  fireEvent.change(within(tab).getByLabelText(/^Date/), { target: { value: '2099-06-20' } })
  expect(within(tab).getByText(/Your website lists the next 7 days, so this shows from Sun,? 14 Jun/)).toBeInTheDocument()
})

test('custom timetable: no such hint while the website lists planned sessions', async () => {
  const tab = await openCustom('manager', { public_timetable: true, public_timetable_source: 'sessions' })
  fireEvent.click(within(tab).getByRole('radio', { name: 'One date' }))
  fireEvent.change(within(tab).getByLabelText(/^Date/), { target: { value: '2099-06-20' } })
  expect(within(tab).queryByText(/so this shows from/)).toBeNull()
})
