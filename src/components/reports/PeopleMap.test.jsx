import React from 'react'
import { render, screen, fireEvent, within } from '@testing-library/react'
import PeopleMap from './PeopleMap'
import { geocodePostcodes, loadMapPeople, loadMapSessions, loadMapVisits } from '../../lib/peopleMapService'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))
jest.mock('../../lib/peopleMapService', () => ({
  loadMapPeople: jest.fn(),
  loadMapVisits: jest.fn(),
  loadMapSessions: jest.fn(),
  geocodePostcodes: jest.fn(),
}))
// Leaflet needs a real layout engine; the map surface is checked in the
// browser. Here it reports what it was given.
jest.mock('./MapCanvas', () => function MapCanvas({ mode, areas, dots, places }) {
  return <div data-testid="map">{mode}:{mode === 'dots' ? dots.length : areas.map(a => `${a.label}=${a.count}`).join(',')}|places={places.filter(p => p.geo).length}</div>
})

const terms = { person: 'young person', people: 'young people', Person: 'Young Person', People: 'Young People', session: 'session', sessions: 'sessions', Session: 'Session', Sessions: 'Sessions', group: 'group', Group: 'Group', Groups: 'Groups' }
const range = { from: '2026-09-01', to: '2026-11-30', label: 'Last 90 days', valid: true }

const kid = (id, extra) => ({ id, first_name: `Name${id}`, postcode: 'EH16 4ND', gender: 'Male', ethnicity: 'African', date_of_birth: '2013-03-01', active: true, created_at: '2025-01-01T10:00:00Z', ...extra })

beforeEach(() => {
  jest.clearAllMocks()
  loadMapPeople.mockResolvedValue([
    kid('1', { gender: 'Female' }),
    kid('2', { gender: 'Female', postcode: 'EH7 5AA' }),
    kid('3'),
    kid('4', { postcode: '' }),
    kid('5', { created_at: '2026-10-02T10:00:00Z' }), // new, never came
  ])
  loadMapVisits.mockResolvedValue(new Map([['1', new Set(['s1', 's2'])], ['2', new Set(['s1'])], ['3', new Set(['s2'])], ['4', new Set(['s1'])]]))
  loadMapSessions.mockResolvedValue({ sessions: [{ id: 's1', location: 'Hub, Edinburgh EH16 4ND' }, { id: 's2', location: 'Hub' }], venues: [], locations: [] })
  geocodePostcodes.mockResolvedValue(new Map([
    ['EH16 4ND', { lat: 55.93, lng: -3.13, ward: 'Portobello/Craigmillar', council: 'City of Edinburgh' }],
    ['EH7 5AA', { lat: 55.96, lng: -3.17, ward: 'Leith Walk', council: 'City of Edinburgh' }],
  ]))
})

test('maps who came by ward, with filters that count, and never a name', async () => {
  render(<PeopleMap org={{ id: 'org-1', name: 'Club' }} terms={terms} isMobile={false} range={range} />)
  expect(await screen.findByText('Portobello/Craigmillar=2', { exact: false })).toBeInTheDocument()
  expect(screen.getByTestId('map').textContent).toBe('areas:Portobello/Craigmillar=2,Leith Walk=1|places=1')
  // Four came; one of them has no postcode.
  expect(screen.getByText('1 not on the map')).toBeInTheDocument()
  const who = screen.getByRole('radiogroup', { name: 'Which young people to show' })
  expect(within(who).getByRole('radio', { name: /Came in this period\s*4/ })).toBeChecked()
  expect(within(who).getByRole('radio', { name: /New in this period\s*1/ })).toBeInTheDocument()
  expect(within(who).getByRole('radio', { name: /Everyone on record\s*5/ })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Female\s*2/ }))
  expect(screen.getByTestId('map').textContent).toBe('areas:Leith Walk=1,Portobello/Craigmillar=1|places=1') // a tie goes by name

  fireEvent.click(screen.getByRole('radio', { name: 'Dots' }))
  expect(screen.getByTestId('map').textContent).toBe('dots:2|places=1')

  expect(document.body.textContent).not.toMatch(/Name\d/)
  // Only postcodes go to the lookup.
  geocodePostcodes.mock.calls.forEach(([codes]) => codes.forEach(c => expect(c === '' || /^[A-Z0-9 ]+$/.test(c)).toBe(true)))
})

test('says so when nobody came, and offers everyone instead', async () => {
  loadMapVisits.mockResolvedValue(new Map())
  render(<PeopleMap org={{ id: 'org-1', name: 'Club' }} terms={terms} isMobile={false} range={range} />)
  expect(await screen.findByText('Nobody was signed in on a register in last 90 days')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show everyone on record' }))
  expect(await screen.findByText('Portobello/Craigmillar=3', { exact: false })).toBeInTheDocument()
})
