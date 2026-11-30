import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom'
import { TwoStepCodeScreen, TwoStepSetup, TwoStepSetupScreen } from './TwoStep'
import { supabase } from '../../lib/supabase'
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      mfa: { listFactors: jest.fn(), enroll: jest.fn(), unenroll: jest.fn(), challengeAndVerify: jest.fn() },
    },
  },
}))

const verified = { id: 'f1', factor_type: 'totp', status: 'verified' }

beforeEach(() => {
  jest.clearAllMocks()
  supabase.auth.mfa.listFactors.mockResolvedValue({ data: { all: [verified], totp: [verified] }, error: null })
})

test('after the password: a wrong code says so, the right one lets them in', async () => {
  const onDone = jest.fn()
  supabase.auth.mfa.challengeAndVerify
    .mockResolvedValueOnce({ error: { code: 'mfa_verification_failed', message: 'Invalid TOTP code entered' } })
    .mockResolvedValueOnce({ error: null })
  render(<TwoStepCodeScreen onDone={onDone} onSignOut={jest.fn()} />)
  expect(screen.getByRole('heading', { name: 'Enter your code' })).toBeInTheDocument()
  await waitFor(() => expect(supabase.auth.mfa.listFactors).toHaveBeenCalled())

  // Sends itself on the sixth digit.
  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '111111' } })
  expect(await screen.findByRole('alert')).toHaveTextContent("didn't work")
  expect(onDone).not.toHaveBeenCalled()

  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123 456' } })
  await waitFor(() => expect(onDone).toHaveBeenCalled())
  expect(supabase.auth.mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: 'f1', code: '123456' })
})

test('after the password: too short is caught before asking Supabase', async () => {
  render(<TwoStepCodeScreen onDone={jest.fn()} onSignOut={jest.fn()} />)
  fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Type all 6 digits')
  expect(supabase.auth.mfa.challengeAndVerify).not.toHaveBeenCalled()
})

test('setting it up: an old half-finished setup is cleared, then QR, key and code', async () => {
  supabase.auth.mfa.listFactors.mockResolvedValue({ data: { all: [{ id: 'old', factor_type: 'totp', status: 'unverified' }], totp: [] }, error: null })
  supabase.auth.mfa.unenroll.mockResolvedValue({ error: null })
  supabase.auth.mfa.enroll.mockResolvedValue({ data: { id: 'new', totp: { qr_code: '<svg></svg>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } }, error: null })
  supabase.auth.mfa.challengeAndVerify.mockResolvedValue({ error: null })
  const onDone = jest.fn()
  render(<TwoStepSetup onDone={onDone} />)

  fireEvent.click(screen.getByRole('button', { name: 'Set up two-step sign-in' }))
  expect(await screen.findByAltText(/QR code/)).toBeInTheDocument()
  expect(supabase.auth.mfa.unenroll).toHaveBeenCalledWith({ factorId: 'old' })
  expect(supabase.auth.mfa.enroll).toHaveBeenCalledWith(expect.objectContaining({ factorType: 'totp', issuer: 'LaunchSession' }))
  expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Add to my authenticator app/ })).toHaveAttribute('href', 'otpauth://totp/x')

  fireEvent.change(screen.getByLabelText('Then type the 6-digit code it shows'), { target: { value: '654321' } })
  expect(await screen.findByRole('heading', { name: 'Two-step sign-in is on' })).toBeInTheDocument()
  expect(supabase.auth.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: 'new', code: '654321' })
  expect(onDone).toHaveBeenCalled()
})

test('admins before the date can say Not now; after it they cannot', () => {
  const state = { required: true, enforced: false, requiredFrom: '2026-12-07T00:00:00+00:00' }
  const onLater = jest.fn()
  const { rerender } = render(<TwoStepSetupScreen state={state} onLater={onLater} onDone={jest.fn()} onSignOut={jest.fn()} />)
  expect(screen.getByText(/Needed from Monday 7 December/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
  expect(onLater).toHaveBeenCalled()

  rerender(<TwoStepSetupScreen state={{ ...state, enforced: true }} onLater={null} onDone={jest.fn()} onSignOut={jest.fn()} />)
  expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument()
  expect(screen.getByText('Owners and admins need it to open LaunchSession.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument()
})
