import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import RecordDonationDrawer from './RecordDonationDrawer'
import { LS } from '../fundraisingShared'
import { supabase } from '../../../lib/supabase'

jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }))
jest.mock('../../../lib/fundraisingClient', () => ({ sendDonorEmail: jest.fn().mockResolvedValue({}) }))

const org = { id: 'org-1', name: 'Riverside Youth Club' }
const campaigns = [{ id: 'camp-1', name: 'Winter appeal' }]

beforeEach(() => {
  jest.clearAllMocks()
  supabase.rpc.mockResolvedValue({ data: { donation_id: 'don-1', gift_aid_ready: true }, error: null })
})

test('records a Gift Aid donation with a declaration payload', async () => {
  render(<RecordDonationDrawer org={org} session={{}} campaigns={campaigns} onClose={() => {}} onSaved={() => {}} />)
  fireEvent.change(screen.getByPlaceholderText('25.00'), { target: { value: '20' } })
  fireEvent.change(screen.getByPlaceholderText('Full name'), { target: { value: 'Jane Smith' } })
  fireEvent.click(screen.getByText(/Gift Aid this donation/))
  expect(screen.getByText(/£20\.00 becomes £25\.00 with Gift Aid/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('The donor confirmed this'))
  fireEvent.change(screen.getByPlaceholderText('1 High Street'), { target: { value: '1 High Street' } })
  fireEvent.change(screen.getByPlaceholderText('SW1A 1AA'), { target: { value: 'SW1A 1AA' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record donation' }))
  await waitFor(() => expect(supabase.rpc).toHaveBeenCalled())
  const payload = supabase.rpc.mock.calls[0][1].p
  expect(payload.amount).toBe(20)
  expect(payload.gift_aid).toBe(true)
  expect(payload.declaration.tax_confirmed).toBe(true)
  expect(payload.declaration.scope).toBe('present_future')
  expect(payload.address_line1).toBe('1 High Street')
  expect(await screen.findByText(/ready to claim/)).toBeInTheDocument()
})

test('Gift Aid without tax confirmation is blocked with a plain message', async () => {
  render(<RecordDonationDrawer org={org} session={{}} campaigns={campaigns} onClose={() => {}} onSaved={() => {}} />)
  fireEvent.change(screen.getByPlaceholderText('25.00'), { target: { value: '20' } })
  fireEvent.change(screen.getByPlaceholderText('Full name'), { target: { value: 'Jane Smith' } })
  fireEvent.click(screen.getByText(/Gift Aid this donation/))
  fireEvent.click(screen.getByRole('button', { name: 'Record donation' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/confirm they pay UK tax/)
  expect(supabase.rpc).not.toHaveBeenCalled()
})

test('staff mode shows no donor fields and records anonymous cash', async () => {
  render(<RecordDonationDrawer org={org} session={{}} campaigns={campaigns} staffMode onClose={() => {}} onSaved={() => {}} />)
  expect(screen.queryByPlaceholderText('Full name')).not.toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText('25.00'), { target: { value: '15' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record donation' }))
  await waitFor(() => expect(supabase.rpc).toHaveBeenCalled())
  const payload = supabase.rpc.mock.calls[0][1].p
  expect(payload.supporter_mode).toBe('anonymous')
  expect(payload.payment_method).toBe('cash')
})

test('primary action button uses the defined LS.primary fill', () => {
  render(<RecordDonationDrawer org={org} session={{}} campaigns={campaigns} onClose={() => {}} onSaved={() => {}} />)
  const button = screen.getByRole('button', { name: 'Record donation' })
  expect(LS.primary).toBeTruthy()
  expect(button.style.background).toBe('rgb(91, 61, 240)')
  expect(button.style.color).toBe('rgb(255, 255, 255)')
})
