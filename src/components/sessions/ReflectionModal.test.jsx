import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import ReflectionModal from './ReflectionModal'

jest.mock('../../lib/supabase', () => ({
  supabase: { auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: jest.fn() },
}))

beforeAll(() => { global.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} } })
beforeEach(() => localStorage.clear())

const org = { id: 'o1', name: 'Example organisation' }
const session = { id: 's1', title: 'Multi-sport', session_date: '2026-12-09' }
const open = () => render(<ReflectionModal session={session} org={org} existing={null} onClose={() => {}} onSaved={() => {}} />)

// Livity, 9 Dec 2026: five unpicked stars looked like a 5/5 rating, so people
// filled everything else in and could not tell why Save did nothing.
test('unpicked stars are grey, and saving without a rating says what is missing', () => {
  open()
  const stars = screen.getAllByRole('radio')
  expect(stars[0].querySelector('span').style.filter).toBe('grayscale(1)')
  expect(screen.getByText('Not rated yet')).toBeInTheDocument()
  const save = screen.getByRole('button', { name: 'Rate the session to save' })
  expect(save).not.toBeDisabled()
  fireEvent.click(save)
  expect(screen.getByRole('alert')).toHaveTextContent('Tap a star to say how the session went')
  fireEvent.click(stars[3])
  expect(stars[3].querySelector('span').style.filter).toBe('none')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: 'Save reflection' })).toBeInTheDocument()
})

test('the full version says why it will not go on, then goes on once rated', () => {
  open()
  fireEvent.click(screen.getByRole('button', { name: 'Full version →' }))
  fireEvent.click(screen.getByRole('button', { name: 'Rate the session to go on' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Tap a star')
  fireEvent.click(screen.getByRole('button', { name: '4 out of 5' }))
  expect(screen.getByRole('button', { name: 'Next →' })).toBeInTheDocument()
})
