import React from 'react'
import fs from 'fs'
import path from 'path'
import { render, screen, waitFor } from '@testing-library/react'
import WebsiteHub from './WebsiteHub'

let mockState = null
const mockQuery = () => {
  const q = {
    select: () => q, eq: () => q, in: () => q, is: () => q, gte: () => q, lt: () => q,
    order: () => q, limit: () => q,
    then: (res) => Promise.resolve({ data: [], error: null }).then(res),
  }
  return q
}
jest.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: (name) => Promise.resolve({ data: name === 'my_website_state' ? mockState : null, error: null }),
    from: () => mockQuery(),
  },
}))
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
  expect(await screen.findByText(/Request the Website add-on/)).toBeInTheDocument()
  expect(screen.getByText('£20')).toBeInTheDocument()
})

test('switched on: managers get Enquiries, Timetable and Site notice', async () => {
  mockState = { enabled: true, can_manage: true, public_timetable: false, website: 'example.org' }
  render(<WebsiteHub org={org} userRole="manager" userId="u1" />)
  for (const tab of ['Enquiries', 'Timetable', 'Site notice']) {
    expect(await screen.findByRole('tab', { name: new RegExp(tab) })).toBeInTheDocument()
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
