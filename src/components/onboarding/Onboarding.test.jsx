import React from 'react'
import { render, screen, fireEvent, act } from '@testing-library/react'
import Onboarding from './Onboarding'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))

beforeEach(() => {
  // jsdom has no matchMedia; the layout asks it about reduced motion.
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  supabase.from.mockImplementation(() => {
    const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve({ data: { full_name: 'Olivia Hughes' }, error: null }) }
    return query
  })
})

const session = { user: { id: 'u1', email: 'olivia@riversideyouth.org' } }

test('the type chosen at sign-up is not asked again', async () => {
  await act(async () => { render(<Onboarding session={session} org={{ id: 'o1', name: 'Riverside Youth Club', type: 'sports_club' }} onComplete={() => {}} />) })
  fireEvent.click(screen.getByRole('button', { name: /Let's go/ }))
  expect(screen.getByText('Step 2 of 7')).toBeInTheDocument()
  // A sports club's own word for the people it serves.
  expect(screen.getByText(/how many players do you support/i)).toBeInTheDocument()
  expect(screen.queryByText(/What type of organisation/)).toBeNull()
  // Nothing on this screen promises an invite step that isn't next.
  expect(screen.queryByText(/in the next step/)).toBeNull()
})

test('a workspace with no type yet still gets the question', async () => {
  await act(async () => { render(<Onboarding session={session} org={{ id: 'o1', name: 'Riverside Youth Club' }} onComplete={() => {}} />) })
  fireEvent.click(screen.getByRole('button', { name: /Let's go/ }))
  expect(screen.getByText('Step 2 of 8')).toBeInTheDocument()
  expect(screen.getByText(/What type of organisation is Riverside Youth Club/)).toBeInTheDocument()
})

test('the safeguarding policy step can be skipped, and uploads straight into the library', async () => {
  const upload = jest.fn(() => Promise.resolve({ error: null }))
  const inserted = []
  supabase.storage = { from: jest.fn(() => ({ upload, remove: jest.fn(() => Promise.resolve({})) })) }
  supabase.from.mockImplementation(table => {
    const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve({ data: { full_name: 'Olivia Hughes' }, error: null }),
      insert: row => { inserted.push({ table, row }); return query }, single: () => Promise.resolve({ data: { id: 'p1' }, error: null }) }
    return query
  })
  await act(async () => { render(<Onboarding session={session} org={{ id: 'o1', name: 'Riverside Youth Club', type: 'sports_club' }} onComplete={() => {}} />) })
  fireEvent.click(screen.getByRole('button', { name: /Let's go/ }))
  // size, location, focus, groups need answers or a click each
  fireEvent.click(await screen.findByText('26–50')); fireEvent.click(screen.getByText('Just me'))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.change(await screen.findByPlaceholderText('e.g. London'), { target: { value: 'Leeds' } })
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  fireEvent.click(await screen.findByText('Sports & Physical Activity'))
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  await screen.findByRole('heading', { name: 'Set up your groups' })
  fireEvent.click(screen.getByRole('button', { name: /Continue/ }))
  expect(await screen.findByRole('heading', { name: 'Upload your safeguarding policy' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Skip for now/ })).toBeInTheDocument()

  const file = new File(['policy'], 'Riverside_Safeguarding_Policy.pdf', { type: 'application/pdf' })
  await act(async () => { fireEvent.change(screen.getByLabelText('Choose your safeguarding policy'), { target: { files: [file] } }) })
  expect(supabase.storage.from).toHaveBeenCalledWith('org-policies')
  expect(upload.mock.calls[0][0]).toMatch(/^o1\//)
  expect(inserted[0]).toMatchObject({ table: 'org_policies', row: { org_id: 'o1', title: 'Riverside Safeguarding Policy', is_safeguarding_policy: true, audience: 'everyone', category: 'safeguarding' } })
  expect(await screen.findByText('Riverside_Safeguarding_Policy.pdf')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Continue/ })).toBeInTheDocument()
})
