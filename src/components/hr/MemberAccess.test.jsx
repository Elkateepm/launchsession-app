import React from 'react'
import { render, screen } from '@testing-library/react'
import MemberAccess from './MemberAccess'

// Rows the drawer loads: no personal settings, no role settings.
jest.mock('../../lib/supabase', () => {
  const rows = () => {
    const b = { select: () => b, eq: () => b, then: (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej) }
    return b
  }
  return { supabase: { from: () => rows(), auth: { getUser: () => Promise.resolve({ data: { user: { id: 'me' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }
})

const org = { id: 'o1', plan: 'trial', trial_expires_at: '2999-01-01T00:00:00Z', modules: [] }
const staff = { id: 'u1', role: 'staff', full_name: 'Sam Example' }

// One select per area, in ACCESS_MODULES order.
const selectFor = key => screen.getAllByRole('combobox')[require('../../lib/moduleAccess').ACCESS_MODULES.findIndex(m => m.key === key)]

test('a manager cannot change sensitive information for a staff member, but can change the rest', async () => {
  render(<MemberAccess member={staff} org={org} viewerRole="manager" />)
  await screen.findByText('Safeguarding Hub')
  expect(selectFor('safeguarding')).toBeDisabled()
  expect(selectFor('medical_alerts')).toBeDisabled()
  expect(selectFor('registers')).not.toBeDisabled()
  expect(screen.getAllByText('Sensitive information: only an admin can change this.').length).toBeGreaterThan(0)
})

test('an admin can change sensitive information', async () => {
  render(<MemberAccess member={staff} org={org} viewerRole="admin" />)
  await screen.findByText('Safeguarding Hub')
  expect(selectFor('safeguarding')).not.toBeDisabled()
  expect(screen.queryByText('Sensitive information: only an admin can change this.')).not.toBeInTheDocument()
})
