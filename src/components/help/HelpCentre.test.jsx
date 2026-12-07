import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import HelpCentre from './HelpCentre'
import { getTerms } from '../../lib/terminology'

const mockTerms = getTerms(null)
jest.mock('../../context/OrgContext', () => ({ useTerms: () => mockTerms, useOrg: () => undefined }))
jest.mock('../../lib/supabase', () => ({ supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 't' } } }) } } }))

const access = { hasModule: () => true, isAdmin: true, isManager: true, moduleLevel: () => 'edit', hiddenItems: [] }
const open = (props = {}) => render(<HelpCentre access={access} email="sam@example.org" fromPage="Registers" onNavigate={jest.fn()} {...props} />)
const search = text => fireEvent.change(screen.getByRole('searchbox', { name: 'Search help' }), { target: { value: text } })

beforeEach(() => window.history.replaceState(null, '', '/dashboard?tab=help'))

test('searching opens an article, whose button goes to the screen', () => {
  const onNavigate = jest.fn()
  open({ onNavigate })
  search('add venue')
  fireEvent.click(screen.getByRole('button', { name: /Add your venues/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Add your venues' })).toHaveFocus()
  expect(window.location.search).toContain('article=venues')
  fireEvent.click(screen.getByRole('button', { name: /Open Venues/ }))
  expect(onNavigate).toHaveBeenCalledWith('settings', { section: 'sessions' })
  fireEvent.click(screen.getByRole('button', { name: /Search results/ }))
  expect(screen.getByRole('searchbox')).toHaveValue('add venue')
})

test('a link to an article opens it', () => {
  window.history.replaceState(null, '', '/dashboard?tab=help&article=take-register')
  open()
  expect(screen.getByRole('heading', { level: 1, name: 'Take a register' })).toBeInTheDocument()
})

test('a message is sent, and stays put when sending fails', async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: false, json: () => Promise.resolve({ error: 'Try again in a minute.' }) })
    .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ success: true }) })
  open()
  fireEvent.click(screen.getByRole('button', { name: /Report a problem/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
  expect(global.fetch).not.toHaveBeenCalled()
  fireEvent.change(screen.getByRole('textbox', { name: /What went wrong/ }), { target: { value: 'The register froze' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
  expect(await screen.findByText('Try again in a minute.')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: /What went wrong/ })).toHaveValue('The register froze')
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Message sent' })).toBeInTheDocument())
  expect(JSON.parse(global.fetch.mock.calls[1][1].body)).toMatchObject({ type: 'support_message', kind: 'problem', message: 'The register froze', page: 'Registers' })
})
