import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import FundingMarketplace from './FundingMarketplace'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: jest.fn() }))
jest.mock('../orbit/OrbitIcon', () => () => null)

const GRANTS = [
  {
    id: 'g1', name: 'Youth Opportunity Fund', funder_name: 'Example Trust', category: 'youth',
    scope: 'national', funding_type: 'grant', description: 'Grants for youth work.',
    amount_min: 1000, amount_max: 40000, amount_note: null, deadline_type: 'rolling', deadline_date: null,
    status: 'active', last_verified_at: '2026-12-01', nations: ['England'],
    eligibility: 'Registered charities. Young people aged 8 to 18.', website_url: 'https://example.org/youth',
  },
  {
    id: 'g2', name: 'Grassroots Sport Fund', funder_name: 'Sport Foundation', category: 'sport',
    scope: 'national', funding_type: 'grant', description: 'Kit and coaching for clubs.',
    // Rolling like g1, so sortGrants orders by funder name and the
    // Example Trust card is deterministically first.
    amount_min: 500, amount_max: 5000, amount_note: null, deadline_type: 'rolling', deadline_date: null,
    status: 'active', last_verified_at: '2026-12-01', nations: ['England'],
    eligibility: 'Community sports clubs.', website_url: 'https://example.org/sport',
  },
]

function chain(data = []) {
  const c = {}
  for (const m of ['select', 'eq', 'neq', 'order']) c[m] = () => c
  c.then = (resolve) => resolve({ data, error: null })
  return c
}

const org = { id: 'org-1', name: 'Riverside Youth Club' }

beforeEach(() => {
  jest.clearAllMocks()
  supabase.from.mockImplementation((table) => {
    if (table === 'grants') return chain(GRANTS)
    if (table === 'grant_saves') return {
      ...chain([]),
      insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'save-1' }, error: null }) }) }),
      delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
    }
    if (table === 'grant_applications') return { insert: () => Promise.resolve({ error: null }) }
    return chain([])
  })
})

test('mobile: filter chips sit in one swipeable 44px row and filtering still works', async () => {
  useIsMobile.mockReturnValue(true)
  render(<FundingMarketplace org={org} primary="#123456" onTrack={() => {}} />)
  await screen.findByText('Youth Opportunity Fund')
  const youthChip = screen.getByRole('button', { name: /Youth \(1\)/ })
  expect(youthChip.parentElement.style.overflowX).toBe('auto')
  expect(youthChip.parentElement.style.flexWrap).toBe('nowrap')
  expect(youthChip.style.minHeight).toBe('44px')
  expect(screen.getByRole('button', { name: /Saved only/ }).style.minHeight).toBe('44px')

  fireEvent.click(screen.getByRole('button', { name: /Sport \(1\)/ }))
  await waitFor(() => expect(screen.queryByText('Youth Opportunity Fund')).not.toBeInTheDocument())
  expect(screen.getByText('Grassroots Sport Fund')).toBeInTheDocument()
})

test('mobile: card actions are 44px targets and Track/Visit share the row equally', async () => {
  useIsMobile.mockReturnValue(true)
  render(<FundingMarketplace org={org} primary="#123456" onTrack={() => {}} />)
  await screen.findByText('Youth Opportunity Fund')
  const star = screen.getAllByTitle('Save')[0]
  expect(star.style.width).toBe('44px')
  expect(star.style.height).toBe('44px')
  const share = screen.getAllByTitle('Share')[0]
  expect(share.style.width).toBe('44px')
  expect(share.style.height).toBe('44px')
  const track = screen.getAllByRole('button', { name: 'Track application' })[0]
  expect(track.style.minHeight).toBe('44px')
  expect(track.style.flexGrow).toBe('1')
  const visit = screen.getAllByRole('link', { name: 'Visit site' })[0]
  expect(visit.style.minHeight).toBe('44px')
  expect(visit.style.flexGrow).toBe('1')
})

test('mobile: tracking an application still works', async () => {
  useIsMobile.mockReturnValue(true)
  const onTrack = jest.fn()
  render(<FundingMarketplace org={org} primary="#123456" onTrack={onTrack} />)
  await screen.findByText('Youth Opportunity Fund')
  fireEvent.click(screen.getAllByRole('button', { name: 'Track application' })[0])
  expect(await screen.findByText('Added ✓')).toBeInTheDocument()
  expect(onTrack).toHaveBeenCalled()
})

test('mobile: saving a grant and Saved only still narrow the list', async () => {
  useIsMobile.mockReturnValue(true)
  render(<FundingMarketplace org={org} primary="#123456" onTrack={() => {}} />)
  await screen.findByText('Youth Opportunity Fund')
  fireEvent.click(screen.getAllByTitle('Save')[0])
  expect(await screen.findByTitle('Unsave')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Saved only/ }))
  expect(screen.getByText('Youth Opportunity Fund')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText('Grassroots Sport Fund')).not.toBeInTheDocument())
})

test('desktop: filter row wraps and card actions keep their natural width', async () => {
  useIsMobile.mockReturnValue(false)
  render(<FundingMarketplace org={org} primary="#123456" onTrack={() => {}} />)
  await screen.findByText('Youth Opportunity Fund')
  const youthChip = screen.getByRole('button', { name: /Youth \(1\)/ })
  expect(youthChip.parentElement.style.flexWrap).toBe('wrap')
  expect(youthChip.parentElement.style.overflowX).toBe('')
  expect(youthChip.style.minHeight).toBe('')
  const track = screen.getAllByRole('button', { name: 'Track application' })[0]
  expect(track.style.flexGrow).toBe('')
  expect(track.style.minHeight).toBe('')
})
