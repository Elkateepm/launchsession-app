import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { VolunteerDetailsCard } from './VolunteerDetails'
import { supabase } from '../../lib/supabase'
import { changedDetails } from '../../lib/volunteerDetails'
import { splitPrivate } from '../../lib/memberPrivate'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))

test('only changed answers are saved, including intentional clears, and every answer stays private', () => {
  const row = { address: '1 Street', home_town: 'Leeds', postcode: 'ls1', occupation: 'Chef',
    referral_source: 'Other', referral_detail: 'Local group', volunteer_motivation: 'Help out' }
  expect(changedDetails(row, { ...row, occupation: '', postcode: ' LS1 ' })).toEqual({ occupation: null })
  expect(splitPrivate(row)).toEqual({ profile: {}, privateRow: row })
})

test('a volunteer can edit their own details and retry a failed save', async () => {
  const upsert = jest.fn().mockResolvedValueOnce({ error: true }).mockResolvedValueOnce({})
  supabase.from.mockReturnValue({ upsert })
  const saved = jest.fn()
  render(<VolunteerDetailsCard self editable record={{ id: 'me', occupation: 'Student' }} onSaved={saved} />)
  fireEvent.click(screen.getByText('Edit details'))
  fireEvent.change(screen.getByLabelText('Occupation'), { target: { value: 'Nurse' } })
  fireEvent.click(screen.getByText('Save details'))
  expect(await screen.findByRole('alert')).toHaveTextContent(/Could not save/)
  expect(saved).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Save details'))
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ occupation: 'Nurse' }))
  expect(supabase.from).toHaveBeenCalledWith('member_private_details')
  expect(upsert.mock.calls[0][0]).toEqual({ user_id: 'me', occupation: 'Nurse' })
})

test('edits before invitation target the application in this organisation only', async () => {
  const q = { update: jest.fn(() => q), eq: jest.fn(() => q), in: () => q, select: () => q, single: async () => ({}) }
  supabase.from.mockReturnValue(q)
  const saved = jest.fn()
  render(<VolunteerDetailsCard application editable org={{ id: 'club' }} record={{ id: 'a' }} onSaved={saved} />)
  fireEvent.click(screen.getByText('Edit details'))
  fireEvent.change(screen.getByLabelText('Town or city'), { target: { value: 'York' } })
  fireEvent.click(screen.getByText('Save details'))
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ home_town: 'York' }))
  expect(supabase.from).toHaveBeenCalledWith('volunteer_applications')
  expect(q.eq).toHaveBeenCalledWith('org_id', 'club')
  expect(q.eq).toHaveBeenCalledWith('id', 'a')
})
