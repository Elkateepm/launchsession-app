import React from 'react'
import { render, screen } from '@testing-library/react'
import VolunteerProfileWindow from './VolunteerProfileWindow'

const tables = {
  session_staff: [
    { id: 'r1', session_id: 's1', user_id: 'v1', signed_in_at: '2026-11-10T18:00:00Z', signed_out_at: '2026-11-10T20:30:00Z' },
    { id: 'r2', session_id: 's2', volunteer_id: 'v1' },
  ],
  sessions: [
    { id: 's1', title: 'Youth club', session_date: '2026-11-10', start_time: '18:00:00', end_time: '20:30:00' },
    { id: 's2', title: 'Art night', session_date: '2099-01-15', start_time: '18:00:00', end_time: '20:00:00' },
  ],
}

jest.mock('../../lib/supabase', () => {
  const chain = table => {
    const q = {
      select: () => q, eq: () => q, or: () => q, in: () => q,
      then: (res, rej) => Promise.resolve({ data: tables[table] || [], error: null }).then(res, rej),
    }
    return q
  }
  return { supabase: { from: table => chain(table), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }
})

beforeAll(() => { global.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } })

const org = { id: 'o1', slug: 'livity' }

test('a volunteer with an account shows hours, last volunteered and next booked from the register', async () => {
  render(<VolunteerProfileWindow org={org} kind="profile" onClose={() => {}}
    record={{ id: 'v1', full_name: 'Lee Mackenzie', email: 'lee@example.com', status: 'active', skills: ['Mentoring'], emergency_contact_name: 'Sam', emergency_contact_phone: '0700' }} />)
  expect(screen.getByRole('dialog', { name: 'Lee Mackenzie profile' })).toBeInTheDocument()
  expect(screen.getByText('Signed up', { exact: false })).toBeInTheDocument()
  expect(await screen.findAllByText('Youth club')).not.toHaveLength(0)
  expect(screen.getByText('2.5')).toBeInTheDocument()
  expect(screen.getByText('Art night')).toBeInTheDocument()
  expect(screen.getByText('Sam')).toBeInTheDocument()
})

test('someone not on LaunchSession yet: details and Invite, no hours', () => {
  render(<VolunteerProfileWindow org={org} kind="application" onClose={() => {}} onInvite={() => {}}
    record={{ id: 'a1', status: 'approved', occupation: 'Teacher', referral_source: 'Social media', referral_detail: 'Instagram', first_name: 'Finnan', last_name: 'Grant', email: 'f@example.com', notes: 'PVG: registered', availability: ['Weekends'] }} />)
  expect(screen.getByText('Not invited yet')).toBeInTheDocument()
  expect(screen.getByText('Teacher')).toBeInTheDocument()
  expect(screen.getByText('Social media · Instagram')).toBeInTheDocument()
  expect(screen.getByText('PVG: registered')).toBeInTheDocument()
  expect(screen.getByText('Weekends')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Invite to LaunchSession' })).toBeInTheDocument()
  expect(screen.queryByText('Hours in total')).toBeNull()
})

test('without Personal details access the sensitive cards say ask an admin, never "none"', () => {
  render(<VolunteerProfileWindow org={org} kind="profile" personalLocked onClose={() => {}}
    record={{ id: 'v2', full_name: 'Ariane Willems', status: 'active', occupation: 'Private occupation' }} />)
  expect(screen.getByText('Some of this record is hidden from you')).toBeInTheDocument()
  expect(screen.queryByText('Private occupation')).toBeNull()
  expect(screen.queryByText('None recorded')).toBeNull()
  expect(screen.queryByRole('textbox', { name: 'Notes about this volunteer' })).toBeNull()
})
