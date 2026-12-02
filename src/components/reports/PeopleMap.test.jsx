import React from 'react'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import PeopleMap from './PeopleMap'
import { geocodePostcodes, loadMapNames, loadMapPeople, loadMapSessions, loadMapVisits } from '../../lib/peopleMapService'

jest.mock('../../lib/supabase', () => ({ supabase: {} }))
jest.mock('../../lib/peopleMapService', () => ({
  loadMapPeople: jest.fn(),
  loadMapVisits: jest.fn(),
  loadMapSessions: jest.fn(),
  loadMapNames: jest.fn(),
  geocodePostcodes: jest.fn(),
}))
// Leaflet needs a real layout engine; the map surface is checked in the
// browser. Here it reports what it was given.
jest.mock('./MapCanvas', () => function MapCanvas({ mode, areas, dots, places, onSelect }) {
  return (
    <div>
      <div data-testid="map">{mode}:{mode === 'dots' ? dots.length : areas.map(a => `${a.label}=${a.count}`).join(',')}|places={places.filter(p => p.geo).length}</div>
      {mode === 'dots' && dots.map(d => <button key={d.id} type="button" onClick={() => onSelect(`person:${d.id}`)}>{`dot ${d.id}`}</button>)}
    </div>
  )
})

// Register marks per person, in loadMapVisits' shape: came to `present`,
// absent from `absent`, last came on `last`.
const marks = (entries) => new Map(entries.map(([id, present, absent = [], last = '2026-11-20']) => [id, {
  present: new Set(present), marked: new Set([...present, ...absent]), last: present.length ? last : null,
}]))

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
  loadMapVisits.mockResolvedValue(marks([['1', ['s1', 's2'], ['s3']], ['2', ['s1']], ['3', ['s2']], ['4', ['s1']]]))
  loadMapNames.mockResolvedValue(new Map([['1', { first: 'Amira', last: 'Hassan' }], ['2', { first: 'Bea', last: 'Lyons' }], ['3', { first: 'Cal', last: 'Moss' }], ['4', { first: 'Dee', last: 'Nunn' }], ['5', { first: 'Eli', last: 'Orr' }]]))
  loadMapSessions.mockResolvedValue({ sessions: [{ id: 's1', location: 'Hub, Edinburgh EH16 4ND' }, { id: 's2', location: 'Hub' }], venues: [], locations: [] })
  geocodePostcodes.mockResolvedValue(new Map([
    ['EH16 4ND', { lat: 55.93, lng: -3.13, ward: 'Portobello/Craigmillar', council: 'City of Edinburgh' }],
    ['EH7 5AA', { lat: 55.96, lng: -3.17, ward: 'Leith Walk', council: 'City of Edinburgh' }],
  ]))
})

test('maps who came by ward, with filters that count, and never a name', async () => {
  render(<PeopleMap org={{ id: 'org-t1', name: 'Club' }} terms={terms} isMobile={false} range={range} />)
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

  // Nothing about anyone by name until someone taps for it.
  expect(document.body.textContent).not.toMatch(/Amira|Hassan|Bea|Cal|Dee/)
  // Only postcodes go to the lookup.
  geocodePostcodes.mock.calls.forEach(([codes]) => codes.forEach(c => expect(c === '' || /^[A-Z0-9 ]+$/.test(c)).toBe(true)))
})

test('says so when nobody came, and offers everyone instead', async () => {
  loadMapVisits.mockResolvedValue(new Map())
  render(<PeopleMap org={{ id: 'org-t2', name: 'Club' }} terms={terms} isMobile={false} range={range} />)
  expect(await screen.findByText('Nobody was signed in on a register in last 90 days')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show everyone on record' }))
  expect(await screen.findByText('Portobello/Craigmillar=3', { exact: false })).toBeInTheDocument()
})

test('compares with the period before, highlights a group, and hands its choices to a report', async () => {
  // Person 1 also came in the period before.
  loadMapVisits.mockImplementation(async ({ from }) => (from === '2026-09-01'
    ? marks([['1', ['s1', 's2']], ['2', ['s1']], ['3', ['s2']]])
    : marks([['1', ['p1']]])))
  const onBuildReport = jest.fn()
  render(<PeopleMap org={{ id: 'org-t3', name: 'Club' }} terms={terms} isMobile={false} range={range} period={{ key: '90d' }} onBuildReport={onBuildReport} />)
  expect(await screen.findByText(/2 more on the map than the period before \(1\)/)).toBeInTheDocument()

  fireEvent.change(screen.getByRole('combobox', { name: 'Highlight a group in each area' }), { target: { value: 'gender:Female' } })
  expect(screen.getByText(/Female \(gender\): 2 of 3 on the map/)).toBeInTheDocument()

  fireEvent.click(screen.getAllByRole('button', { name: /Add to a report/ })[0])
  expect(onBuildReport).toHaveBeenCalledWith(expect.objectContaining({
    template: 'blank',
    sections: ['narrative', 'map_where', 'map_people'],
    period: { key: '90d', from: undefined, to: undefined },
    map: expect.objectContaining({ who: 'came', highlight: 'gender:Female' }),
  }))
})

test('connects to the Young People page: an area, the ones not on the map, and records to complete', async () => {
  const onOpenPeople = jest.fn()
  render(<PeopleMap org={{ id: 'org-t4', name: 'Club' }} terms={terms} isMobile={false} range={range} onOpenPeople={onOpenPeople} />)
  await screen.findByText('Records to complete')

  fireEvent.click(screen.getByRole('button', { name: /1 not on the map/ }))
  expect(onOpenPeople).toHaveBeenLastCalledWith({ ids: ['4'], label: 'Not on the map · came in this period · last 90 days' })

  // Nobody here has the circumstances questions answered.
  const needs = screen.getByText(/circumstances never asked/).closest('div')
  fireEvent.click(within(needs).getByRole('button', { name: 'Open young people' }))
  expect(onOpenPeople.mock.calls.at(-1)[0].ids.sort()).toEqual(['1', '2', '3', '4'])

  // An area's card hands over just that area.
  fireEvent.click(screen.getByRole('button', { name: /Portobello\/Craigmillar/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'See these 2 young people' }))
  expect(onOpenPeople).toHaveBeenLastCalledWith({ ids: ['1', '3'], label: 'Portobello/Craigmillar · came in this period · last 90 days' })
})

test('arriving from a profile shows everyone on record and picks out their area', async () => {
  render(<PeopleMap org={{ id: 'org-t5', name: 'Club' }} terms={terms} isMobile={false} range={range} focusRequest={{ childId: '5', token: 1 }} />)
  // Person 5 never came, so the map switches to everyone on record.
  await waitFor(() => expect(screen.getByRole('radio', { name: /Everyone on record\s*5/ })).toBeChecked())
  expect(await screen.findByRole('dialog', { name: 'Portobello/Craigmillar' })).toBeInTheDocument()
})

test('tap a dot to see who they are and how often they came, then open their profile', async () => {
  const onOpenProfile = jest.fn()
  render(<PeopleMap org={{ id: 'org-t6', name: 'Club' }} terms={terms} isMobile={false} range={range} onOpenProfile={onOpenProfile} />)
  await screen.findByText('Portobello/Craigmillar=2', { exact: false })
  fireEvent.click(screen.getByRole('radio', { name: 'Dots' }))
  fireEvent.click(screen.getByRole('button', { name: 'dot 1' }))
  const card = await screen.findByRole('dialog', { name: 'Amira Hassan' })
  // Came to 2 of the 3 sessions they were marked for; last came 20 Nov.
  expect(within(card).getByText('2')).toBeInTheDocument()
  expect(within(card).getByText('67%')).toBeInTheDocument()
  expect(within(card).getByText('of the 3 they were marked for')).toBeInTheDocument()
  expect(within(card).getByText('20 Nov')).toBeInTheDocument()
  expect(within(card).getByText(/Lives in/)).toHaveTextContent('Lives in Portobello/Craigmillar, City of Edinburgh.')
  fireEvent.click(within(card).getByRole('button', { name: /Open profile/ }))
  expect(onOpenProfile).toHaveBeenCalledWith('1')
})

test('an area card lists who lives there, most frequent first, and a name opens their card', async () => {
  render(<PeopleMap org={{ id: 'org-t7', name: 'Club' }} terms={terms} isMobile={false} range={range} />)
  fireEvent.click(await screen.findByRole('button', { name: /^1\s*Portobello\/Craigmillar/ }))
  const area = await screen.findByRole('dialog', { name: 'Portobello/Craigmillar' })
  const rows = await within(area).findAllByRole('listitem')
  expect(rows.map(r => r.textContent)).toEqual(['AHAmira Hassan2×', 'CMCal Moss1×'])
  fireEvent.click(within(rows[1]).getByRole('button'))
  expect(await screen.findByRole('dialog', { name: 'Cal Moss' })).toBeInTheDocument()
  expect(screen.getByTestId('map').textContent).toMatch(/^dots:/)
})
