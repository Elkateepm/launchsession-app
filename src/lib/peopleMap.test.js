import {
  ageBandAt, areasCsvBlocks, buildAreas, buildPlaces, dotsFor, ethnicityOf, facet, focusBounds, genderOf,
  mapFacts, matches, milesBetween, parsePostcode, postcodeInText, sessionsInScope, splitBy, toMapPerson,
  visitBand, whoSet, withoutOnlyFor,
} from './peopleMap'
import { geocodePostcodes, _forgetPostcodes } from './peopleMapService'

jest.mock('./supabase', () => ({ supabase: {} }))

const terms = { person: 'young person', people: 'young people', People: 'Young People', session: 'session', sessions: 'sessions', Sessions: 'Sessions' }

const geoAt = (lat, lng, ward = 'Portobello/Craigmillar', council = 'City of Edinburgh') => ({ lat, lng, ward, council })

test('postcodes are tidied and split into district and sector', () => {
  expect(parsePostcode('eh164nd')).toEqual({ postcode: 'EH16 4ND', district: 'EH16', sector: 'EH16 4' })
  expect(parsePostcode(' SW1A 1AA ')).toEqual({ postcode: 'SW1A 1AA', district: 'SW1A', sector: 'SW1A 1' })
  expect(parsePostcode('M1 1AE').district).toBe('M1')
  expect(parsePostcode('not a postcode')).toBeNull()
  expect(parsePostcode('')).toBeNull()
})

test('a postcode is found inside a typed address', () => {
  expect(postcodeInText('Jack Kane Sports Centre, 208 Niddrie Mains Rd, Edinburgh EH16 4ND').postcode).toBe('EH16 4ND')
  expect(postcodeInText('The Venchie, 61 Niddrie Mains Terrace, Edinburgh eh164nx').postcode).toBe('EH16 4NX')
  expect(postcodeInText('Hays Community Hub')).toBeNull()
})

test('age bands match the Insights rule: age at the end of the period', () => {
  expect(ageBandAt('2014-12-01', '2026-11-30')).toBe('age_8_11') // 11 the day before their birthday
  expect(ageBandAt('2014-11-30', '2026-11-30')).toBe('age_12_15') // 12 on the day
  expect(ageBandAt('2020-01-01', '2026-11-30')).toBe('under_8')
  expect(ageBandAt('2008-06-01', '2026-11-30')).toBe('age_16_18')
  expect(ageBandAt('2000-01-01', '2026-11-30')).toBe('age_19_plus')
  expect(ageBandAt(null, '2026-11-30')).toBe('unknown')
  expect(ageBandAt('2030-01-01', '2026-11-30')).toBe('unknown')
})

test('gender and ethnicity answers are read kindly', () => {
  expect(genderOf('female')).toBe('Female')
  expect(genderOf('M')).toBe('Male')
  expect(genderOf('')).toBe('Not recorded')
  expect(genderOf('Agender')).toBe('Other')
  expect(ethnicityOf('African')).toEqual({ group: 'Black, Black British, Caribbean or African', detail: 'African' })
  expect(ethnicityOf('white scottish')).toEqual({ group: 'White', detail: 'white scottish' })
  expect(ethnicityOf('Prefer not to say').group).toBe('Prefer not to say')
  expect(ethnicityOf(null).group).toBe('Not recorded')
  expect(ethnicityOf('Something else').group).toBe('Other ethnic group')
})

test('visit bands follow the funder report bands', () => {
  expect([0, 1, 2, 4, 5, 9, 10, 40].map(visitBand)).toEqual([null, 'attended_once', 'attended_2_4', 'attended_2_4', 'attended_5_9', 'attended_5_9', 'attended_10_plus', 'attended_10_plus'])
})

const child = (id, extra = {}) => ({ id, postcode: 'EH16 4ND', gender: 'Male', ethnicity: 'African', date_of_birth: '2013-05-01', active: true, ...extra })
const person = (id, extra = {}, opts = {}) => toMapPerson(child(id, extra), { onDate: '2026-11-30', visits: 2, geo: geoAt(55.93, -3.13), joinedOn: '2026-10-01', ...opts })

test('a map person carries no name and no contact details', () => {
  const p = toMapPerson({ ...child('a'), first_name: 'Sam', last_name: 'Lee', parent_phone: '0770', free_school_meals: 'yes', young_carer: 'no' }, { onDate: '2026-11-30', visits: 3, geo: geoAt(1, 2) })
  expect(JSON.stringify(p)).not.toMatch(/Sam|Lee|0770/)
  expect(p).toMatchObject({ gender: 'Male', age: 'age_12_15', ethnicity: 'Black, Black British, Caribbean or African', needs: ['free_school_meals'], visit_band: 'attended_2_4' })
})

test('a person without a usable postcode is never placed, whatever geo is passed', () => {
  expect(toMapPerson(child('a', { postcode: 'nope' }), { onDate: '2026-11-30', geo: geoAt(1, 2) }).geo).toBeNull()
})

test('filters: either within one, all across them; circumstances match any', () => {
  const girl = person('g', { gender: 'Female', free_school_meals: 'yes' })
  const boy = person('b', { gender: 'Male', young_carer: 'yes' })
  const older = person('o', { gender: 'Female', date_of_birth: '2008-01-01' })
  expect(matches(girl, { gender: ['Female', 'Non-binary'] })).toBe(true)
  expect(matches(boy, { gender: ['Female'] })).toBe(false)
  expect(matches(older, { gender: ['Female'], age: ['age_12_15'] })).toBe(false)
  expect(matches(girl, { needs: ['free_school_meals', 'young_carer'] })).toBe(true)
  expect(matches(boy, { needs: ['free_school_meals', 'young_carer'] })).toBe(true)
  expect(matches(older, { needs: ['free_school_meals'] })).toBe(false)
  expect(matches(boy, { gender: ['Female'] }, 'gender')).toBe(true) // skipping a filter ignores it
})

test('option counts are what ticking that option would show', () => {
  const people = [
    person('1', { gender: 'Female', date_of_birth: '2013-01-01' }),
    person('2', { gender: 'Female', date_of_birth: '2008-01-01' }),
    person('3', { gender: 'Male', date_of_birth: '2013-01-01' }),
    person('4', { gender: 'Kite' }),
  ]
  // With 12-15 chosen, gender counts are among 12-15s only; age counts ignore the age filter itself.
  const g = facet(people, { age: ['age_12_15'] }, 'gender')
  expect(g.map(o => [o.value, o.count])).toEqual([['Female', 1], ['Male', 1], ['Other', 1]])
  const a = facet(people, { age: ['age_12_15'] }, 'age')
  expect(a.find(o => o.value === 'age_16_18').count).toBe(1)
  // Options nobody has are hidden unless ticked.
  expect(facet(people, { gender: ['Non-binary'] }, 'gender').map(o => o.value)).toContain('Non-binary')
  expect(facet(people, {}, 'gender').map(o => o.value)).not.toContain('Non-binary')
})

test('free-text ethnicity outside the census list still gets its own option in detail', () => {
  const people = [person('1', { ethnicity: 'Kurdish' }), person('2', { ethnicity: 'Kurdish' }), person('3')]
  const d = facet(people, {}, 'ethnicity_detail')
  expect(d.find(o => o.value === 'Kurdish').count).toBe(2)
})

test('"how often they came" only applies to people who came', () => {
  expect(withoutOnlyFor({ visits: ['attended_once'], gender: ['Male'] }, 'all')).toEqual({ gender: ['Male'] })
  expect(withoutOnlyFor({ visits: ['attended_once'] }, 'came')).toEqual({ visits: ['attended_once'] })
})

test('who: came, new in the period, everyone active; groups narrow each', () => {
  const people = [
    person('came', { group_name: 'Juniors' }, { visits: 3, joinedOn: '2025-01-01' }),
    person('new', { group_name: 'Seniors' }, { visits: 0, joinedOn: '2026-11-01' }),
    person('gone', { active: false }, { visits: 0, joinedOn: '2024-01-01' }),
  ]
  const range = { from: '2026-09-01', to: '2026-11-30' }
  expect(whoSet(people, 'came', range).map(p => p.id)).toEqual(['came'])
  expect(whoSet(people, 'new', range).map(p => p.id)).toEqual(['new'])
  expect(whoSet(people, 'all', range).map(p => p.id)).toEqual(['came', 'new'])
  expect(whoSet(people, 'all', { ...range, groups: ['Seniors'] }).map(p => p.id)).toEqual(['new'])
})

test('distance in miles is about right', () => {
  // Edinburgh Waverley to Glasgow Queen Street is about 42 miles as the crow flies.
  const m = milesBetween({ lat: 55.952, lng: -3.189 }, { lat: 55.862, lng: -4.251 })
  expect(m).toBeGreaterThan(40)
  expect(m).toBeLessThan(44)
})

test('areas group by ward, district or sector, biggest first, at the middle of their postcodes', () => {
  const people = [
    person('1', { postcode: 'EH16 4ND' }, { geo: geoAt(55.93, -3.12) }),
    person('2', { postcode: 'EH16 4NX' }, { geo: geoAt(55.94, -3.14) }),
    person('3', { postcode: 'EH7 5AA' }, { geo: geoAt(55.96, -3.17, 'Leith Walk') }),
    person('4', { postcode: 'EH16 5AB' }, { geo: geoAt(55.92, -3.15, 'Liberton/Gilmerton') }),
    person('5', { postcode: 'nope' }),
  ]
  const wards = buildAreas(people, 'ward')
  expect(wards.map(a => [a.label, a.count])).toEqual([['Portobello/Craigmillar', 2], ['Leith Walk', 1], ['Liberton/Gilmerton', 1]])
  expect(wards[0].lat).toBeCloseTo(55.935)
  expect(wards[0].sub).toBe('City of Edinburgh')
  expect(buildAreas(people, 'district').map(a => [a.label, a.count])).toEqual([['EH16', 3], ['EH7', 1]])
  expect(buildAreas(people, 'sector').map(a => [a.label, a.count])).toEqual([['EH16 4', 2], ['EH16 5', 1], ['EH7 5', 1]])
})

test('brothers and sisters at one postcode are spread, not stacked', () => {
  const people = [person('1'), person('2'), person('3')]
  const dots = dotsFor(people)
  expect(new Set(dots.map(d => `${d.lat},${d.lng}`)).size).toBe(3)
  dots.forEach(d => expect(milesBetween(d, people[0].geo)).toBeLessThan(0.1))
})

test('the frame leaves out the furthest tenth so one move away does not shrink the map', () => {
  const near = Array.from({ length: 18 }, (_, i) => ({ lat: 55.93 + i * 0.001, lng: -3.13 }))
  const far = [{ lat: 55.86, lng: -4.25 }, { lat: 51.5, lng: -0.12 }]
  const f = focusBounds([...near, ...far])
  expect(f.outside).toBe(2)
  expect(f.bounds[0][1]).toBeGreaterThan(-3.2)
  expect(focusBounds([{ lat: 1, lng: 2 }, far[0]]).outside).toBe(0) // too few to judge an outlier
  expect(focusBounds([])).toBeNull()
})

test('places: one per postcode, named as most sessions there were, name-only sessions borrow a postcode', () => {
  const sessions = [
    { id: 's1', location: "Sandy's Community Centre, 76 Craigmillar Castle Ave, Edinburgh EH16 4DW" },
    { id: 's2', location: "Sandy's Community Centre" },
    { id: 's3', location: 'The Venchie, 61 Niddrie Mains Terrace, Edinburgh EH16 4NX' },
    { id: 's4', location: '61 Niddrie Mains Terrace, Edinburgh EH16 4NX' },
    { id: 's5', location: 'The Venchie, 61 Niddrie Mains Terrace, Edinburgh EH16 4NX' },
    { id: 's6', location: 'Hays Community Hub' },
    { id: 's7', location: null, venue_id: 'v1' },
    { id: 's8', location: 'Main hall' },
  ]
  const { places, unplaced } = buildPlaces(sessions, {
    venues: [{ id: 'v1', name: 'Jack Kane Sports Centre', address: '208 Niddrie Mains Rd, Edinburgh EH16 4ND' }],
    locations: [{ name: 'Main hall', postcode: 'eh7 5aa' }],
  })
  expect(places.map(p => [p.name, p.postcode, p.sessions])).toEqual([
    ['The Venchie', 'EH16 4NX', 3],
    ["Sandy's Community Centre", 'EH16 4DW', 2],
    ['Jack Kane Sports Centre', 'EH16 4ND', 1],
    ['Main hall', 'EH7 5AA', 1],
  ])
  expect(unplaced).toBe(1)
})

test('with groups chosen, places come from sessions planned for them or that their people came to', () => {
  const sessions = [{ id: 'a', bubbles: ['Juniors'] }, { id: 'b', bubbles: [] }, { id: 'c', bubbles: null }]
  expect(sessionsInScope(sessions, {}).length).toBe(3)
  expect(sessionsInScope(sessions, { groups: ['Juniors'], groupSessionIds: new Set(['c']) }).map(s => s.id)).toEqual(['a', 'c'])
})

test('facts say where most live, how near sessions are, and who is missing', () => {
  const mapped = [
    person('1', {}, { geo: geoAt(55.930, -3.130) }),
    person('2', {}, { geo: geoAt(55.931, -3.131) }),
    person('3', {}, { geo: geoAt(55.990, -3.400, 'Almond') }),
  ]
  const shown = [...mapped, person('4', { postcode: '' })]
  const areas = buildAreas(mapped, 'ward')
  const places = [{ key: 'p', name: 'Hub', geo: { lat: 55.93, lng: -3.13 } }]
  const facts = mapFacts({ shown, mapped, areas, places, level: 'ward', terms })
  const text = facts.map(f => f.text).join(' | ')
  expect(text).toContain('More live in Portobello/Craigmillar than anywhere else: 2 of 3 (67%)')
  expect(text).toContain('67% live within a mile of a place you ran sessions')
  expect(text).toContain('1 of the 4 young people shown is not on the map')
  expect(mapFacts({ shown: [], mapped: [], areas: [], places, level: 'ward', terms })).toEqual([])
})

test('the download is counts by area, no names', () => {
  const mapped = [person('1', { first_name: 'Sam' }), person('2')]
  const blocks = areasCsvBlocks({ areas: buildAreas(mapped, 'district'), places: [], level: 'district', total: 2, terms, rangeLabel: 'Last 90 days', whoLabel: 'Came in this period' })
  expect(blocks[1].rows).toEqual([['EH16', 'City of Edinburgh', 2, 100, '']])
  expect(JSON.stringify(blocks)).not.toContain('Sam')
})

test('splitBy counts an area by one filter, biggest first', () => {
  const people = [person('1', { gender: 'Female' }), person('2', { gender: 'Female' }), person('3')]
  expect(splitBy(people, 'gender').map(r => [r.label, r.count])).toEqual([['Female', 2], ['Male', 1]])
})

describe('postcode lookup', () => {
  beforeEach(() => _forgetPostcodes())

  test('sends postcodes only, in batches of 100, and remembers answers', async () => {
    const bodies = []
    const fetchImpl = jest.fn(async (url, init) => {
      const { postcodes } = JSON.parse(init.body)
      bodies.push(init.body)
      return {
        ok: true,
        json: async () => ({ result: postcodes.map(q => ({ query: q, result: q === 'ZZ9 9ZZ' ? null : { latitude: 55.9, longitude: -3.1, admin_ward: 'W', admin_district: 'C' } })) }),
      }
    })
    const codes = Array.from({ length: 150 }, (_, i) => `EH${Math.floor(i / 9) + 1} ${(i % 9) + 1}AB`).concat(['ZZ9 9ZZ', 'eh16 4nd', 'rubbish'])
    const out = await geocodePostcodes(codes, { fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    bodies.forEach(b => expect(Object.keys(JSON.parse(b))).toEqual(['postcodes']))
    expect(out.get('EH16 4ND')).toEqual({ lat: 55.9, lng: -3.1, ward: 'W', council: 'C' })
    expect(out.get('ZZ9 9ZZ')).toBeNull()
    expect(out.has('rubbish')).toBe(false)
    await geocodePostcodes(['EH16 4ND'], { fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('a failed lookup says so', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false }))
    await expect(geocodePostcodes(['EH16 4ND'], { fetchImpl })).rejects.toThrow(/postcode lookup/)
  })
})

describe('reporting from the map', () => {
  const {
    buildMapView, describeMapSettings, demographicSplits, highlightChoices, parseHighlight, recordingNotes, sanitizeMapSettings,
  } = require('./peopleMap')
  const at = (lat, lng, ward) => geoAt(lat, lng, ward)
  // Came now: 1, 2, 3 (EH16 ward) and 4 (Leith Walk). Came before: 1 and 5 (Leith Walk).
  const people = [
    person('1', { gender: 'Female', free_school_meals: 'yes' }, { visits: 2, prevVisits: 1, geo: at(55.93, -3.13) }),
    person('2', { gender: 'Female', free_school_meals: 'no' }, { visits: 6, prevVisits: 0, geo: at(55.931, -3.131) }),
    person('3', { gender: 'Male' }, { visits: 1, prevVisits: 0, geo: at(55.932, -3.132) }),
    person('4', { gender: 'Male', postcode: 'EH7 5AA' }, { visits: 1, prevVisits: 0, geo: at(55.96, -3.17, 'Leith Walk') }),
    person('5', { gender: 'Male', postcode: 'EH7 5AB' }, { visits: 0, prevVisits: 3, geo: at(55.961, -3.171, 'Leith Walk') }),
  ]
  const ctx = { from: '2026-09-01', to: '2026-11-30', prevFrom: '2026-06-03', prevTo: '2026-08-31', terms }

  test('saved settings are checked and filled in', () => {
    expect(sanitizeMapSettings(null)).toEqual({ who: 'came', level: 'ward', showPlaces: true, highlight: '', filters: {} })
    const s = sanitizeMapSettings({ who: 'everyone', level: 'galaxy', highlight: 'shoe:size', filters: { gender: ['Female', 3, '', 'Female'], bogus: ['x'] }, showPlaces: false })
    expect(s).toEqual({ who: 'came', level: 'ward', showPlaces: false, highlight: '', filters: { gender: ['Female'] } })
    expect(sanitizeMapSettings({ highlight: 'gender:Female' }).highlight).toBe('gender:Female')
    expect(parseHighlight('needs:free_school_meals')).toMatchObject({ dim: 'needs', value: 'free_school_meals', label: 'Free school meals' })
    expect(parseHighlight('ethnicity_detail:African')).toBeNull() // only the main groups
  })

  test('each area carries the period before, by the same rule', () => {
    const v = buildMapView(people, [], {}, ctx)
    expect(v.areas.map(a => [a.label, a.count, a.prev])).toEqual([['Portobello/Craigmillar', 3, 1], ['Leith Walk', 1, 1]])
    expect(v.previous).toMatchObject({ mapped: 2, newAreas: 0 })
    const text = v.facts.map(f => f.text).join(' | ')
    expect(text).toContain('2 more on the map than the period before (2)')
    expect(text).toContain('Biggest rise: Portobello/Craigmillar, 3 up from 1')
  })

  test('"everyone on record" has no period before to compare with', () => {
    expect(buildMapView(people, [], { who: 'all' }, ctx).previous).toBeNull()
  })

  test('filters apply to the period before too', () => {
    const v = buildMapView(people, [], { filters: { gender: ['Male'] } }, ctx)
    expect(v.areas.map(a => [a.label, a.count, a.prev])).toEqual([['Leith Walk', 1, 1], ['Portobello/Craigmillar', 1, 0]])
  })

  test('a highlight counts the group in each area and says where its share is highest', () => {
    const many = [
      ...Array.from({ length: 6 }, (_, i) => person(`a${i}`, { gender: i < 4 ? 'Female' : 'Male' }, { geo: at(55.93, -3.13) })),
      ...Array.from({ length: 5 }, (_, i) => person(`b${i}`, { gender: i < 1 ? 'Female' : 'Male', postcode: 'EH7 5AA' }, { geo: at(55.96, -3.17, 'Leith Walk') })),
    ]
    const v = buildMapView(many, [], { highlight: 'gender:Female' }, ctx)
    expect(v.areas.map(a => [a.label, a.hl])).toEqual([['Portobello/Craigmillar', 4], ['Leith Walk', 1]])
    const text = v.facts.map(f => f.text).join(' | ')
    expect(text).toContain('Female (gender): 5 of 11 on the map (45%)')
    expect(text).toContain('highest in Portobello/Craigmillar (67%) and lowest in Leith Walk (20%)')
    expect(highlightChoices(many).find(g => g.key === 'gender').options.map(o => o.value)).toEqual(['gender:Female', 'gender:Male'])
  })

  test('who they are: every answer counted, not recorded kept, circumstances asked or not', () => {
    const v = buildMapView(people, [], {}, ctx)
    const s = demographicSplits(v.shown, { who: 'came' })
    expect(s.total).toBe(4)
    expect(s.gender.map(r => [r.label, r.count])).toEqual([['Female', 2], ['Male', 2]])
    expect(s.needs.map(r => [r.value, r.count])).toEqual([['free_school_meals', 1]])
    expect(s.needsAsked).toBe(2)
    expect(s.visits.map(r => [r.value, r.count])).toEqual([['attended_once', 2], ['attended_2_4', 1], ['attended_5_9', 1]])
    expect(demographicSplits(v.shown, { who: 'all' }).visits).toEqual([])
  })

  test('recording notes say how complete the answers are, never "not recorded in this system"', () => {
    const v = buildMapView([...people, person('6', { gender: '', ethnicity: '', postcode: '' }, { visits: 1 })], [], {}, ctx)
    const notes = recordingNotes(v, terms).join(' | ')
    expect(notes).toContain('1 of the 5 young people have no gender recorded')
    expect(notes).toContain('1 of the 5 young people have no ethnicity recorded')
    expect(notes).toContain('1 of the 5 have no postcode recorded')
    expect(notes).toContain('recorded for 2 of the 5')
    expect(notes).not.toMatch(/in this system/)
  })

  test('settings in words, for hints and downloads', () => {
    expect(describeMapSettings({ who: 'new', level: 'district', filters: { gender: ['Female'], age: ['age_12_15'] } }, terms)).toEqual({
      who: 'New in this period', whoText: 'young people new in the period', level: 'Postcode district', filters: ['Gender: Female', 'Age: 12–15'],
    })
    // "How often they came" only means something for people who came.
    expect(describeMapSettings({ who: 'all', filters: { visits: ['attended_once'] } }, terms).filters).toEqual([])
  })
})

test('record gaps list who is missing what, so they can be opened and filled in', () => {
  const { recordGaps } = require('./peopleMap')
  const people = [
    person('1', { free_school_meals: 'no' }),
    person('2', { postcode: '', gender: '', ethnicity: '' }),
    person('3', { date_of_birth: null }),
  ]
  const gaps = recordGaps(people, terms)
  expect(gaps.map(g => [g.key, g.ids])).toEqual([
    ['postcode', ['2']], ['gender', ['2']], ['ethnicity', ['2']], ['age', ['3']], ['needs', ['2', '3']],
  ])
  expect(gaps[0].text).toBe('1 young person with no postcode, or one that could not be found')
  expect(recordGaps([person('9', { free_school_meals: 'yes' })], terms)).toEqual([])
})


describe('one person', () => {
  const { attendanceSummary, peopleByVisits, shortName } = require('./peopleMap')

  test('a person carries their register marks, still no name', () => {
    const p = toMapPerson({ id: 'x', first_name: 'Sam', postcode: 'EH16 4ND' }, { onDate: '2026-11-30', visits: 4, marked: 5, lastCame: '2026-11-26', prevVisits: 1 })
    expect(p).toMatchObject({ visits: 4, marked: 5, lastCame: '2026-11-26', prevVisits: 1 })
    expect(JSON.stringify(p)).not.toContain('Sam')
  })

  test('attendance in words and figures, rate only over sessions they were marked for', () => {
    expect(attendanceSummary({ visits: 4, marked: 5, lastCame: '2026-11-26', prevVisits: 1 })).toEqual({
      visits: 4, marked: 5, rate: 80, lastCame: '2026-11-26', prev: 1, change: 3, pattern: 'Comes now and then',
    })
    expect(attendanceSummary({ visits: 12, marked: 12, lastCame: null, prevVisits: 0 }).pattern).toBe('One of your regulars')
    expect(attendanceSummary({ visits: 0, marked: 0, lastCame: null }).rate).toBeNull()
    expect(attendanceSummary({ visits: 0, marked: 3, lastCame: null }).pattern).toBe('Did not come in this period')
  })

  test('names: short form, and an area listed most frequent first then by name', () => {
    expect(shortName({ first: 'Sam', last: 'Lee' })).toBe('Sam L.')
    expect(shortName({ first: 'Sam', last: '' })).toBe('Sam')
    expect(shortName(null)).toBeNull()
    const names = new Map([['a', { first: 'Zoe', last: 'A' }], ['b', { first: 'Amy', last: 'B' }], ['c', { first: 'Cy', last: 'C' }]])
    expect(peopleByVisits([{ id: 'a', visits: 2 }, { id: 'b', visits: 2 }, { id: 'c', visits: 5 }], names).map(p => p.id)).toEqual(['c', 'b', 'a'])
  })
})
