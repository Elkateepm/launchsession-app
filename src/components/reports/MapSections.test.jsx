import React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { WhereTheyLive, WhoTheyAre, mapSectionHint } from './MapSections'
import { buildMapView, toMapPerson } from '../../lib/peopleMap'

// The picture needs a real canvas; here it stands in as a known image.
jest.mock('../../lib/staticMap', () => ({ renderStaticMap: async () => 'data:image/png;base64,AAAA' }))

const terms = { person: 'young person', people: 'young people', People: 'Young People', session: 'session', sessions: 'sessions', Sessions: 'Sessions' }
const palette = { mark: '#1B6F7A', grid: '#eee', axis: '#ddd', text: '#111', muted: '#555', surface: '#fff', track: '#f3f3f3' }
const geo = (ward, lat) => ({ lat, lng: -3.13, ward, council: 'City of Edinburgh' })
const kid = (id, ward, lat, extra = {}) => toMapPerson({ id, first_name: 'Hidden', postcode: 'EH16 4ND', gender: 'Female', ethnicity: 'African', date_of_birth: '2013-01-01', active: true, ...extra }, { onDate: '2026-11-30', visits: 3, geo: geo(ward, lat) })

const view = buildMapView([
  kid('1', 'Portobello/Craigmillar', 55.93), kid('2', 'Portobello/Craigmillar', 55.931, { gender: 'Male' }), kid('3', 'Leith Walk', 55.96),
], [{ key: 'EH16 4ND', name: 'Hub', postcode: 'EH16 4ND', sessions: 4, geo: { lat: 55.93, lng: -3.13 } }], {}, { from: '2026-09-01', to: '2026-11-30', terms })

test('Where they live: a picture of the map, what stands out, and the areas', async () => {
  render(<WhereTheyLive view={view} terms={terms} palette={palette} />)
  // A placeholder with the same name stands in while the picture is drawn.
  await waitFor(() => expect(screen.getByRole('img', { name: 'Map of where 3 young people live' })).toHaveAttribute('src', 'data:image/png;base64,AAAA'))
  expect(screen.getByText(/More live in Portobello\/Craigmillar than anywhere else: 2 of 3/)).toBeInTheDocument()
  expect(screen.getByText('Portobello/Craigmillar, City of Edinburgh')).toBeInTheDocument()
  expect(screen.getByText('Within a mile')).toBeInTheDocument()
  expect(document.body.textContent).not.toContain('Hidden')
})

test('Who they are: the splits and how complete the answers are', () => {
  render(<WhoTheyAre view={view} terms={terms} palette={palette} isMobile={false} />)
  expect(screen.getByText('Gender')).toBeInTheDocument()
  expect(screen.getByText('Black, Black British, Caribbean or African')).toBeInTheDocument()
  expect(screen.getByText(/none is recorded yet for these young people/)).toBeInTheDocument()
  expect(mapSectionHint(view, terms, 'where')).toBe('3 young people who came in the period, by council ward.')
})
