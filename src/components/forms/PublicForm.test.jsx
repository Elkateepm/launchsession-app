import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import PublicForm, { minutesFor } from './PublicForm'
import { supabase } from '../../lib/supabase'
import { quickReviewRow } from './reviewRules'
import { REPORT_FORMS } from '../incidents/reportForms'

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }))

const concern = REPORT_FORMS.find(f => f.creates_record === 'concern')
const injury = REPORT_FORMS.find(f => f.creates_record === 'injury')

function openForm(form) {
  window.history.pushState({}, '', '/forms/riverside/f1')
  supabase.rpc.mockResolvedValue({ data: [{ id: 'f1', ...form, org_name: 'Riverside Youth Club', org_primary_color: '#0E7C86', org_secondary_color: '#F6B44B', multi_step: false }], error: null })
  render(<PublicForm />)
}

test('a safeguarding form says to call 999 before the first question', async () => {
  openForm(concern)
  expect(await screen.findByRole('heading', { name: 'Raise a safeguarding concern' })).toBeInTheDocument()
  expect(screen.getByRole('note')).toHaveTextContent('If a child is in immediate danger, call 999 now.')
  expect(screen.getByRole('link', { name: 'Call 999' })).toHaveAttribute('href', 'tel:999')
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  expect(await screen.findByRole('note')).toHaveTextContent('call 999 now')
})

test('an injury form has no 999 note, and gives an honest time', async () => {
  openForm(injury)
  expect(await screen.findByRole('heading', { name: 'Report an injury' })).toBeInTheDocument()
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  expect(screen.getByText('About 5 minutes')).toBeInTheDocument()
})

test('long written answers count for more than a tick box', () => {
  expect(minutesFor(injury.fields)).toBe(5)
  expect(minutesFor(concern.fields)).toBe(4)
  expect(minutesFor([{ type: 'checkbox' }])).toBe(1)
})

const SESSION = '11111111-2222-4333-8444-555555555555'
test('a session link says which session, and the reply still arrives on a database without the column', async () => {
  window.history.pushState({}, '', `/forms/riverside/f1?s=${SESSION}`)
  const calls = []
  supabase.rpc.mockImplementation((fn, args) => {
    calls.push([fn, args])
    if (fn === 'get_public_form') return Promise.resolve({ data: [{ id: 'f1', name: 'How was it?', fields: [], org_name: 'Riverside' }], error: null })
    if (fn === 'get_public_form_session') return Promise.resolve({ data: [{ title: 'Football Fridays', session_date: '2026-11-27' }], error: null })
    return Promise.resolve(args.p_session_id ? { error: { code: 'PGRST202' } } : { error: null })
  })
  render(<PublicForm />)
  expect(await screen.findByText('Football Fridays')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect(await screen.findByText('Thank you')).toBeInTheDocument()
  const sends = calls.filter(([fn]) => fn === 'submit_public_form').map(([, a]) => a.p_session_id)
  expect(sends).toEqual([SESSION, undefined])
})

test('a preview says so on every screen and never sends a reply', async () => {
  window.history.pushState({}, '', `/forms/riverside/f1?s=${SESSION}&preview=1`)
  const calls = []
  supabase.rpc.mockImplementation((fn, args) => {
    calls.push(fn)
    if (fn === 'get_public_form') return Promise.resolve({ data: [{ id: 'f1', name: 'How was it?', fields: [], org_name: 'Riverside' }], error: null })
    if (fn === 'get_public_form_session') return Promise.resolve({ data: [{ title: 'Football Fridays', session_date: '2026-11-27' }], error: null })
    return Promise.resolve({ error: null })
  })
  render(<PublicForm />)
  expect(await screen.findByText('Preview — nothing you enter here is sent')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect(await screen.findByText('Thank you')).toBeInTheDocument()
  expect(screen.getByText(/Nothing was sent/)).toBeInTheDocument()
  expect(calls).not.toContain('submit_public_form')
})

describe('fieldHint', () => {
  const { fieldHint, EMERGENCY_CONTACT_HINT } = require('./PublicForm')
  test('explains the emergency contact even on forms saved without a hint', () => {
    expect(fieldHint({ label: 'Emergency contact name', type: 'text' })).toBe(EMERGENCY_CONTACT_HINT)
    expect(fieldHint({ label: 'Who to call', mapsTo: 'emergency_contact_name' })).toBe(EMERGENCY_CONTACT_HINT)
    expect(fieldHint({ label: 'First emergency contact — name' })).toBe(EMERGENCY_CONTACT_HINT)
  })
  test("a form's own hint wins, and other questions get none", () => {
    expect(fieldHint({ label: 'Emergency contact name', help: 'Not a parent.' })).toBe('Not a parent.')
    expect(fieldHint({ label: 'Emergency contact phone' })).toBeNull()
    expect(fieldHint({ label: 'Allergies' })).toBeNull()
  })
})

test('the emergency contact question says what it is for', async () => {
  openForm({ name: 'Join the club', title: 'Join the club', fields: [
    { label: 'Parent / carer name', type: 'text', required: true },
    { label: 'Emergency contact name', type: 'text', required: true },
    { label: 'Emergency contact phone', type: 'phone', required: true },
  ] })
  expect(await screen.findByRole('heading', { name: 'Join the club' })).toBeInTheDocument()
  const start = screen.queryByRole('button', { name: 'Start' })
  if (start) fireEvent.click(start)
  const input = await screen.findByLabelText(/Emergency contact name/)
  expect(input).toHaveAccessibleDescription(EMERGENCY_HINT_TEXT)
})
const EMERGENCY_HINT_TEXT = "If something happens at a session and we can't reach you, this is who we'll call next. Please choose someone other than you."

function openQuickReview() {
  window.history.pushState({}, '', `/forms/riverside/qr?s=${SESSION}`)
  supabase.rpc.mockClear()
  supabase.rpc.mockImplementation(async fn => {
    if (fn === 'get_public_form') return { data: [{ ...quickReviewRow({ orgId: 'o' }), id: 'qr', org_name: 'Riverside' }] }
    if (fn === 'get_public_form_session') return { data: [{ title: 'Multi-sport', session_date: '2026-12-09' }] }
    return { data: 'reply', error: null }
  })
  render(<PublicForm />)
}

test('the QR opens directly and saves the chosen name, rating, outcomes and suggestions against the session', async () => {
  openQuickReview()
  await screen.findByText('Multi-sport')
  const name = screen.getByLabelText(/Your first name/)
  expect(name).toHaveAccessibleDescription(/team can see your name/)
  fireEvent.change(name, { target: { value: '  Jo  ' } })
  for (const choice of ['Liked it', 'Sometimes', 'Make friends', 'Maybe']) {
    const button = screen.getByRole('button', { name: choice })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  fireEvent.change(screen.getByLabelText('What was the best part?'), { target: { value: 'The relay' } })
  fireEvent.change(screen.getByLabelText(/What should we change/), { target: { value: 'Try basketball' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }))
  await screen.findByText('Thank you')
  expect(supabase.rpc).toHaveBeenCalledWith('submit_public_form', {
    p_form_id: 'qr', p_session_id: SESSION, p_recipient_id: null, p_name: 'Jo',
    p_data: {
      'Your first name or nickname (optional)': 'Jo', 'How was today?': 'Liked it',
      'Did you feel included?': 'Sometimes', 'What did today help you do most?': 'Make friends',
      'Would you come again?': 'Maybe', 'What was the best part?': 'The relay',
      'What should we change or try next time?': 'Try basketball',
    },
  })
})

test('a rating alone is enough and clearing optional answers leaves no name', async () => {
  openQuickReview()
  const send = await screen.findByRole('button', { name: 'Send feedback' })
  fireEvent.click(send)
  expect(screen.getByText(/Please answer.*How was today/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/Your first name/), { target: { value: '   ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Loved it' }))
  const maybe = screen.getByRole('button', { name: 'Maybe' })
  fireEvent.click(maybe)
  fireEvent.click(maybe)
  fireEvent.click(send)
  await screen.findByText('Thank you')
  expect(supabase.rpc).toHaveBeenCalledWith('submit_public_form', expect.objectContaining({
    p_session_id: SESSION, p_name: null, p_data: { 'How was today?': 'Loved it' },
  }))
})
