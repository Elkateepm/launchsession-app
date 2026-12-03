import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import SessionFeedbackSheet from './SessionFeedbackSheet'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), auth: { getSession: jest.fn() } } }))

const ran = { id: 's1', title: 'Football Fridays', session_date: '2026-11-27', start_time: '18:00', end_time: '20:00' }
const parentForm = { id: 'f1', name: 'Parent feedback', status: 'active', visibility: 'public', fields: [] }
const attendance = [
  { status: 'signed_out', children: { first_name: 'Zed', last_name: 'A', parent_name: 'Kim', parent_email: 'kim@x.org' } },
  { status: 'signed_out', children: { first_name: 'Mo', last_name: 'B', parent_name: 'Ali', parent_email: 'ali@x.org' } },
]
let writes
beforeEach(() => {
  writes = []
  supabase.auth.getSession.mockResolvedValue({ data: { session: { access_token: 't' } } })
  supabase.from.mockImplementation(table => {
    const q = { select: () => q, eq: () => q, in: () => q, single: () => Promise.resolve({ data: q.made, error: null }),
      insert: row => { writes.push([table, row]); q.made = { ...row, id: 'new' }; return q },
      then: (ok, no) => Promise.resolve({ data: table === 'attendance' ? attendance : [], error: q.error || null }).then(ok, no) }
    return q
  })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ sent: 1, failed: [] }) })
})

const open = props => {
  const h = { onClose: jest.fn(), onFormCreated: jest.fn(), onSent: jest.fn(), onReflect: jest.fn() }
  render(<SessionFeedbackSheet org={{ id: 'o1', slug: 'ss' }} userId="u1" isAdmin forms={[parentForm]} sessions={[ran]} asked={{}} sent={[]} {...h} {...props} />)
  return h
}

test('pick a session, pick parents, email only the ones left ticked', async () => {
  const h = open()
  fireEvent.click(screen.getByRole('button', { name: /Football Fridays/ }))
  fireEvent.click(screen.getByRole('button', { name: /Parents and carers/ }))
  fireEvent.click(await screen.findByRole('checkbox', { name: /Ali/ }))
  fireEvent.click(screen.getByRole('button', { name: /Email 1 person/ }))
  expect(await screen.findByText('Sent to 1 person')).toBeInTheDocument()
  expect(writes).toEqual([['session_forms', { org_id: 'o1', session_id: 's1', form_id: 'f1' }]])
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ form_id: 'f1', session_id: 's1', emails: ['kim@x.org'] })
  expect(h.onSent).toHaveBeenCalled()
})

test('a failed send says so and keeps the choices', async () => {
  global.fetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Too many recipients' }) })
  open({ initialSession: ran })
  fireEvent.click(screen.getByRole('button', { name: /Parents and carers/ }))
  fireEvent.click(await screen.findByRole('button', { name: /Email 2 people/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Nothing was sent. Too many recipients')
  expect(screen.getByRole('button', { name: /Email 2 people/ })).toBeEnabled()
})

test('with no form yet, an admin can use the ready-made one', async () => {
  const h = open({ initialSession: ran, forms: [] })
  fireEvent.click(screen.getByRole('button', { name: /^Team/ }))
  expect(within(screen.getByRole('list')).getAllByRole('listitem').length).toBeGreaterThan(3)
  fireEvent.click(screen.getByRole('button', { name: 'Use this form' }))
  await waitFor(() => expect(h.onFormCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'new', purpose: 'Team reflection', status: 'active' })))
  fireEvent.click(screen.getByRole('button', { name: 'Write it now' }))
  expect(h.onReflect).toHaveBeenCalledWith('s1')
})

test('someone who cannot make forms is told who can', async () => {
  open({ initialSession: ran, forms: [], isAdmin: false })
  fireEvent.click(screen.getByRole('button', { name: /^Team/ }))
  expect(await screen.findByText(/Ask an admin/)).toBeInTheDocument()
})

describe('by WhatsApp', () => {
  beforeEach(() => {
    attendance[0].children.parent_phone = '07123 456789'
    attendance[1].children.parent_phone = '020 7946 0000'
  })
  const answer = status => {
    global.fetch.mockImplementation(async (url, { body }) => ({ ok: true, json: async () => (JSON.parse(body).type === 'whatsapp_status' ? status : { sent: 1, failed: [] }) }))
  }
  const choose = () => {
    fireEvent.click(screen.getByRole('button', { name: /Parents and carers/ }))
    fireEvent.click(screen.getByRole('button', { name: /^WhatsApp/ }))
  }

  test('not connected: each person opens in your own WhatsApp', async () => {
    answer({ connected: false, ready: false })
    const onSetUpWhatsapp = jest.fn()
    open({ initialSession: ran, onSetUpWhatsapp })
    choose()
    const link = await screen.findByRole('link', { name: /message Kim/ })
    expect(link.href).toContain('https://wa.me/447123456789?text=')
    expect(decodeURIComponent(link.href)).toContain('/forms/ss/f1?s=s1')
    expect(screen.getByText(/No mobile number for Ali/)).toBeInTheDocument()
    fireEvent.click(link)
    await waitFor(() => expect(writes).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: /Connect WhatsApp/ }))
    expect(onSetUpWhatsapp).toHaveBeenCalled()
  })

  test('connected: one button messages everyone', async () => {
    answer({ connected: true, ready: true, phone: '+44 7000' })
    open({ initialSession: ran })
    choose()
    fireEvent.click(await screen.findByRole('button', { name: /WhatsApp 1 person/ }))
    expect(await screen.findByText('Sent to 1 person')).toBeInTheDocument()
    const sent = global.fetch.mock.calls.map(c => JSON.parse(c[1].body)).find(b => b.type === 'whatsapp_form')
    expect(sent).toEqual({ type: 'whatsapp_form', form_id: 'f1', session_id: 's1', phones: ['447123456789'] })
  })
})

test('Home can open it on a session with the group already picked', async () => {
  open({ initialSession: ran, initialAudience: 'parents' })
  expect(await screen.findByRole('checkbox', { name: /Ali/ })).toBeInTheDocument()
})

test('an unknown group from a link is ignored', () => {
  open({ initialSession: ran, initialAudience: 'nobody' })
  expect(screen.getByRole('button', { name: /Parents and carers/ })).toBeInTheDocument()
})
