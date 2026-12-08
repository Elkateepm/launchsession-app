import {
  CHALLENGES, COMPLIMENTS, JOKES, ORBIT_LINES, SEASONS, SEASON_THEME, WOULD_YOU_RATHER,
  daysToChristmas, nextIndex, seasonForDate, seasonalChip, splitFor, vibeFor,
} from './orbitPlayContent'

test('seasonForDate follows the London calendar quarters', () => {
  expect(seasonForDate('2026-12-08')).toBe('winter')
  expect(seasonForDate('2027-01-15')).toBe('winter')
  expect(seasonForDate('2027-02-28')).toBe('winter')
  expect(seasonForDate('2027-03-01')).toBe('spring')
  expect(seasonForDate('2027-05-31')).toBe('spring')
  expect(seasonForDate('2027-06-01')).toBe('summer')
  expect(seasonForDate('2027-08-31')).toBe('summer')
  expect(seasonForDate('2027-09-01')).toBe('autumn')
  expect(seasonForDate('2027-11-30')).toBe('autumn')
})

test('daysToChristmas counts to Christmas Day and rolls into next year', () => {
  expect(daysToChristmas('2026-12-08')).toBe(17)
  expect(daysToChristmas('2026-12-25')).toBe(0)
  expect(daysToChristmas('2026-12-26')).toBe(364)
  expect(daysToChristmas('2026-01-01')).toBe(358)
  expect(daysToChristmas('')).toBeNull()
})

test('splitFor is stable, sums to 100 and never looks like a walkover', () => {
  for (const season of SEASONS) {
    for (const q of WOULD_YOU_RATHER[season]) {
      const first = splitFor(q)
      expect(splitFor(q)).toEqual(first)
      expect(first.a + first.b).toBe(100)
      expect(first.a).toBeGreaterThanOrEqual(32)
      expect(first.a).toBeLessThanOrEqual(68)
    }
  }
})

test('nextIndex never repeats the current pick', () => {
  expect(nextIndex(1, 0)).toBe(0)
  expect(nextIndex(5, 2, () => 0.4)).toBe(3) // rng lands on current, steps on
  expect(nextIndex(5, 2, () => 0)).toBe(0)
  for (let i = 0; i < 50; i += 1) expect(nextIndex(8, 3)).not.toBe(3)
})

test('vibeFor reads the day it is given', () => {
  expect(vibeFor({ season: 'winter', sessionsToday: 1, birthdays: 2, daysToXmas: 17 })).toBe('Festively chaotic (in a good way)')
  expect(vibeFor({ season: 'winter', sessionsToday: 1, birthdays: 0, daysToXmas: 17 })).toBe('Cosy, busy, slightly tinsel-dusted')
  expect(vibeFor({ season: 'winter', sessionsToday: 0, birthdays: 0, daysToXmas: 17 })).toBe('Calm before the festive storm')
  expect(vibeFor({ season: 'winter', sessionsToday: 0, birthdays: 0, daysToXmas: 0 })).toBe('Christmas Day. Orbit is wearing his best hat.')
  expect(vibeFor({ season: 'summer', sessionsToday: 2, birthdays: 0 })).toBe('Sunshine and sign-in sheets')
  expect(vibeFor({ season: 'autumn', sessionsToday: 0, birthdays: 0 })).toBe('Leaf-kicking weather out there')
})

test('seasonalChip counts down in December and changes its tune after', () => {
  expect(seasonalChip({ season: 'winter', today: '2026-12-08', daysToXmas: 17 })).toBe('17 days to Christmas')
  expect(seasonalChip({ season: 'winter', today: '2026-12-24', daysToXmas: 1 })).toBe('Christmas Eve')
  expect(seasonalChip({ season: 'winter', today: '2026-12-25', daysToXmas: 0 })).toBe('Christmas Day')
  expect(seasonalChip({ season: 'winter', today: '2027-01-10', daysToXmas: 349 })).toBe('New year, fresh games')
  expect(seasonalChip({ season: 'winter', today: '2027-02-10', daysToXmas: 318 })).toBe('Lighter evenings coming')
  expect(seasonalChip({ season: 'autumn', today: '2026-10-20' })).toBe('Spooky season (friendly kind)')
})

test('every season has a full, usable content pool', () => {
  for (const season of SEASONS) {
    expect(JOKES[season].length).toBeGreaterThanOrEqual(10)
    for (const j of JOKES[season]) {
      expect(j.setup.length).toBeGreaterThan(5)
      expect(j.punchline.length).toBeGreaterThan(2)
      expect(j.groan).toBeGreaterThanOrEqual(1)
      expect(j.groan).toBeLessThanOrEqual(5)
    }
    expect(WOULD_YOU_RATHER[season].length).toBeGreaterThanOrEqual(8)
    for (const q of WOULD_YOU_RATHER[season]) {
      expect(q.a.length).toBeGreaterThan(2)
      expect(q.b.length).toBeGreaterThan(2)
      expect(q.a).not.toBe(q.b)
    }
    expect(CHALLENGES[season].length).toBeGreaterThanOrEqual(8)
    for (const c of CHALLENGES[season]) {
      expect(c.title.length).toBeGreaterThan(2)
      expect(c.how.length).toBeGreaterThan(10)
    }
    expect(COMPLIMENTS[season].length).toBeGreaterThanOrEqual(8)
    expect(ORBIT_LINES[season].length).toBeGreaterThanOrEqual(4)
    expect(SEASON_THEME[season].confetti.length).toBeGreaterThanOrEqual(4)
  }
})
