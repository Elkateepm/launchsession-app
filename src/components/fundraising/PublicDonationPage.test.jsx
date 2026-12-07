import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PublicDonationPage from './PublicDonationPage'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn() } }))

const page = {
  slug: 'riverside-winter', suggested_amounts: [10, 25, 50, 100], allow_custom_amount: true,
  campaign_name: 'Winter appeal', campaign_description: 'Warm coats for every young person.',
  target_amount: 1000, raised: 250, end_date: null, restricted_fund_label: null,
  thank_you_message: null, bank_transfer_instructions: 'Sort code 00-00-00',
  org_name: 'Riverside Youth Club', org_logo_url: null, org_primary_color: '#1B9AAA',
  org_contact_email: 'hello@test.invalid', charity_number: '1234567', card_available: true,
}

beforeEach(() => {
  jest.clearAllMocks()
  window.history.replaceState(null, '', '/pay/riverside-winter')
  supabase.rpc.mockImplementation(async (name) => {
    if (name === 'get_public_donation_page') return { data: page, error: null }
    if (name === 'public_donor_prefill') return { data: { known: true, first_name: 'Jane', declaration_on_file: true }, error: null }
    return { data: null, error: null }
  })
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ url: 'https://checkout.stripe.test/cs_1' }) }))
})

test('shows the campaign, progress and live Gift Aid uplift', async () => {
  render(<PublicDonationPage />)
  expect(await screen.findByText('Winter appeal')).toBeInTheDocument()
  expect(screen.getByText(/£250\.00 raised of £1000\.00/)).toBeInTheDocument()
  fireEvent.click(screen.getByText(/Add Gift Aid/))
  expect(screen.getByText(/your £25\.00 becomes £31\.25/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Past 4 years too' })).toBeInTheDocument()
})

test('returning donor gets one-tap saved Gift Aid', async () => {
  render(<PublicDonationPage />)
  await screen.findByText('Winter appeal')
  fireEvent.change(screen.getByPlaceholderText('you@example.org'), { target: { value: 'jane@test.invalid' } })
  fireEvent.blur(screen.getByPlaceholderText('you@example.org'))
  expect(await screen.findByText(/Welcome back, Jane/)).toBeInTheDocument()
  expect(screen.getByText('Use my saved Gift Aid details')).toBeInTheDocument()
})

test('donate posts the checkout and redirects to Stripe', async () => {
  render(<PublicDonationPage />)
  await screen.findByText('Winter appeal')
  fireEvent.change(screen.getByPlaceholderText('Full name'), { target: { value: 'Jane Smith' } })
  fireEvent.click(screen.getByRole('button', { name: /Donate £25\.00 by card/ }))
  await waitFor(() => expect(global.fetch).toHaveBeenCalled())
  const body = JSON.parse(global.fetch.mock.calls[0][1].body)
  expect(body.action).toBe('donation_checkout')
  expect(body.amount).toBe(25)
  expect(body.donor.name).toBe('Jane Smith')
})

test('card unavailable falls back to bank-transfer giving', async () => {
  supabase.rpc.mockImplementation(async (name) => {
    if (name === 'get_public_donation_page') return { data: { ...page, card_available: false }, error: null }
    return { data: null, error: null }
  })
  render(<PublicDonationPage />)
  expect(await screen.findByText('Give by bank transfer')).toBeInTheDocument()
  expect(screen.getByText(/Sort code 00-00-00/)).toBeInTheDocument()
})
