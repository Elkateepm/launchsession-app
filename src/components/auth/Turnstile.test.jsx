import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import Login from './Login'
import CreatePassword from './CreatePassword'
import VolunteerPortal from '../volunteers/VolunteerPortal'
import StepUpConfirm from '../fundraising/StepUpConfirm'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: {
    signInWithPassword: jest.fn(), signUp: jest.fn(), getSession: jest.fn(),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  from: jest.fn(), rpc: jest.fn(),
} }))
jest.mock('../../hooks/useIsMobile', () => ({ useBreakpoint: () => ({ isDesktop: false }) }))
jest.mock('../../lib/icons', () => () => null)
jest.mock('../registers/LiveRegister', () => () => null)

const org = { id: 'one', name: 'Example Club', slug: 'example' }
const email = 'test@example.org'
const password = 'test-password'
const session = { access_token: 'fixture', user: { id: 'one', email } }
const credentials = captchaToken => ({ email, password, options: { captchaToken } })
const originalKey = process.env.REACT_APP_TURNSTILE_SITE_KEY
const selector = 'script[src^="https://challenges.cloudflare.com/turnstile/"]'

beforeEach(() => {
  process.env.REACT_APP_TURNSTILE_SITE_KEY = 'fixture'
  window.turnstile = { render: jest.fn(() => 'widget-id'), remove: jest.fn() }
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  supabase.auth.signInWithPassword.mockResolvedValue({ data: { session, user: session.user }, error: null })
  supabase.auth.getSession.mockResolvedValue({ data: { session: null } })
  supabase.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) })
})

afterEach(() => {
  if (originalKey === undefined) delete process.env.REACT_APP_TURNSTILE_SITE_KEY
  else process.env.REACT_APP_TURNSTILE_SITE_KEY = originalKey
  delete window.turnstile
  document.querySelector(selector)?.remove()
})

async function challenge(index = 0) {
  await waitFor(() => expect(window.turnstile.render).toHaveBeenCalledTimes(index + 1))
  return window.turnstile.render.mock.calls[index][1]
}

async function signIn(view = <Login org={org} />) {
  const result = render(view)
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
  expect(window.turnstile?.render.mock.calls.length || 0).toBe(0)
  fireEvent.click(screen.getByRole('button', { name: /^Sign in/ }))
  return result
}

test('staff need a fresh challenge after a token rejection and keep the password for retry', async () => {
  supabase.auth.signInWithPassword.mockResolvedValueOnce({ error: { code: 'captcha_failed' } })
  await signIn()
  const first = await challenge()
  expect(first).toMatchObject({ sitekey: 'fixture', action: 'staff_login', appearance: 'interaction-only' })
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
  first.callback('first')
  expect(await screen.findByText(/security check could not finish/i)).toBeInTheDocument()
  expect(screen.getByLabelText('Password')).toHaveValue(password)
  expect(window.turnstile.remove).toHaveBeenCalledWith('widget-id')
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  const second = await challenge(1)
  second.callback('next')
  await waitFor(() => expect(supabase.auth.signInWithPassword).toHaveBeenNthCalledWith(2, credentials('next')))
  expect(supabase.auth.signInWithPassword).toHaveBeenNthCalledWith(1, credentials('first'))
})

test('a blocked script stops sign-in and the next attempt loads it again', async () => {
  delete window.turnstile
  await signIn()
  const script = document.querySelector(selector)
  fireEvent.error(script)
  expect(await screen.findByText(/security check could not finish/i)).toBeInTheDocument()
  expect(script).not.toBeInTheDocument()
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  window.turnstile = { render: jest.fn(() => 'widget'), remove: jest.fn() }
  fireEvent.load(document.querySelector(selector))
  const next = await challenge()
  next.callback('restored')
  await waitFor(() => expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith(credentials('restored')))
})

test('leaving the page invalidates pending checks', async () => {
  const { unmount } = await signIn()
  const first = await challenge()
  unmount()
  first.callback('too-late')
  await waitFor(() => expect(window.turnstile.remove).toHaveBeenCalledTimes(1))
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
})

test('volunteer sign-in also sends its own token', async () => {
  supabase.from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'o1', slug: 'riverside', name: 'Riverside' } }) }) }) })
  await signIn(<VolunteerPortal />)
  const first = await challenge()
  expect(first.action).toBe('volunteer_login')
  first.callback('volunteer')
  await waitFor(() => expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith(credentials('volunteer')))
})

test('a timed out password confirmation cannot authorise a payment action', async () => {
  supabase.auth.getSession.mockResolvedValue({ data: { session } })
  const confirm = jest.fn()
  const { container } = render(<StepUpConfirm title="Export" onConfirm={confirm} onClose={jest.fn()} />)
  fireEvent.change(container.querySelector('input'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
  const first = await challenge()
  first['timeout-callback']()
  expect(await screen.findByRole('alert')).toHaveTextContent(/security check/i)
  expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

test.each([true, false])('staff invite uses one token per Auth call (session returned: %s)', async hasSession => {
  window.history.replaceState(null, '', '/create-password?token=invite')
  supabase.rpc.mockResolvedValueOnce({ data: [{ email, role: 'staff', full_name: 'Jamie Test', org_name: org.name }] })
    .mockResolvedValue({ error: null })
  supabase.auth.signUp.mockResolvedValue({ data: { session: hasSession ? session : null }, error: null })
  const { container } = render(<CreatePassword />)
  await waitFor(() => expect(container.querySelector('#cp-password')).toBeInTheDocument())
  for (const id of ['#cp-password', '#cp-confirm']) fireEvent.change(container.querySelector(id), { target: { value: password } })
  fireEvent.submit(container.querySelector('form'))
  const first = await challenge()
  first.callback('invite')
  if (!hasSession) {
    const second = await challenge(1)
    second.callback('login')
  }
  await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('claim_invite_profile', { p_token: 'invite' }))
  expect(supabase.auth.signUp).toHaveBeenCalledWith(credentials('invite'))
  expect(supabase.auth.signInWithPassword).toHaveBeenCalledTimes(hasSession ? 0 : 1)
  if (!hasSession) expect(supabase.auth.signInWithPassword).toHaveBeenCalledWith(credentials('login'))
})
