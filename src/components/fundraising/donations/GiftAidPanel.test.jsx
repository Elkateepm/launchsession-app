import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import GiftAidPanel from './GiftAidPanel'
import { supabase } from '../../../lib/supabase'

jest.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: jest.fn(),
    from: jest.fn(),
    auth: { getSession: jest.fn().mockResolvedValue({ data: { session: { user: { email: 'admin@test.invalid' } } } }), signInWithPassword: jest.fn().mockResolvedValue({ error: null }) },
  },
}))
jest.mock('../../../lib/fundraisingClient', () => ({ sendDonorEmail: jest.fn().mockResolvedValue({}) }))

const org = { id: 'org-1', name: 'Riverside Youth Club', hmrc_recognised: true, charity_number: '1234567' }
const caps = { donor_details: true }
const declaration = { id: 'decl-1', supporter_id: 'sup-1', tax_statement_confirmed: true, postcode: 'SW1A 1AA', country: 'United Kingdom', cancelled_at: null, declaration_date: '2026-12-01', scope: 'present_future' }
const readyDonation = {
  id: 'don-1', supporter_id: 'sup-1', donor_name: 'Jane Smith', amount: 100, refunded_amount: 0,
  status: 'recorded', gift_aid: true, gift_aid_declaration_id: 'decl-1', gift_aid_claim_status: 'not_claimed', donation_date: '2026-12-01',
}
const missingDonation = { ...readyDonation, id: 'don-2', gift_aid_declaration_id: null, amount: 40 }

beforeEach(() => {
  jest.clearAllMocks()
  supabase.rpc.mockResolvedValue({ data: { batch_id: 'batch-1', status: 'ready', errors: [] }, error: null })
})

test('shows the reclaim total and creates a batch in one click', async () => {
  render(<GiftAidPanel org={org} session={{}} donations={[readyDonation]} declarationsById={{ 'decl-1': declaration }} supportersById={{}} batches={[]} caps={caps} onChanged={() => {}} />)
  expect(screen.getByText(/£25\.00 ready to reclaim/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Create claim batch' }))
  await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('create_gift_aid_batch', { p_donation_ids: null }))
})

test('missing declarations can be fixed inline and requested by email', async () => {
  render(<GiftAidPanel org={org} session={{}} donations={[missingDonation]} declarationsById={{}} supportersById={{ 'sup-1': { id: 'sup-1', email: 'jane@test.invalid', first_name: 'Jane', last_name: 'Smith' } }} batches={[]} caps={caps} onChanged={() => {}} />)
  expect(screen.getByText('Missing declarations')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Request declaration' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Add declaration' }))
  expect(screen.getByText('The donor confirmed this')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Past 4 years too' })).toBeInTheDocument()
})

test('HMRC blocker is explained with a Settings fix', () => {
  render(<GiftAidPanel org={{ ...org, hmrc_recognised: false }} session={{}} donations={[]} declarationsById={{}} supportersById={{}} batches={[]} caps={caps} onChanged={() => {}} goSettings={() => {}} />)
  expect(screen.getByText(/Claims cannot be submitted yet/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Fix it in Settings' })).toBeInTheDocument()
})

test('batch states drive the right actions', () => {
  const batches = [
    { id: 'b1', status: 'draft', donation_count: 2, total_amount: 100, gift_aid_amount: 25, validation_errors: [], schedule_snapshot: [] },
    { id: 'b2', status: 'ready', donation_count: 1, total_amount: 40, gift_aid_amount: 10, validation_errors: [], schedule_snapshot: [] },
    { id: 'b3', status: 'submitted', donation_count: 1, total_amount: 80, gift_aid_amount: 20, validation_errors: [], schedule_snapshot: [] },
  ]
  render(<GiftAidPanel org={org} session={{}} donations={[]} declarationsById={{}} supportersById={{}} batches={batches} caps={caps} onChanged={() => {}} />)
  expect(screen.getByRole('button', { name: 'Validate' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Submit claim' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Record payment' })).toBeInTheDocument()
  expect(screen.getByText(/Expected/)).toBeInTheDocument()
})
