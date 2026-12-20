import { LEVELS, levelFor, weekStart, weeklyBuckets, weekStreak, bestStreak, favouriteDay, longestStint, comparisons } from './hourTracker'

const entry = (day, minutes) => ({ day, minutes })
// Wednesday 16 December 2026, midday in London.
const now = new Date('2026-12-16T12:00:00Z')

test('levels follow the hub milestones and report progress to the next', () => {
  expect(levelFor(0).level.name).toBe('Getting started')
  expect(levelFor(5 * 60)).toMatchObject({ index: 0, progress: 0.5, toGoMinutes: 300 })
  expect(levelFor(10 * 60).level.name).toBe('Spark')
  expect(levelFor(120 * 60).level.name).toBe('Champion')
  const top = levelFor(600 * 60)
  expect(top.level).toBe(LEVELS[LEVELS.length - 1])
  expect(top).toMatchObject({ next: null, progress: 1, toGoMinutes: 0 })
})

test('weeks start on Monday', () => {
  expect(weekStart('2026-12-16')).toBe('2026-12-14')
  expect(weekStart('2026-12-14')).toBe('2026-12-14')
  expect(weekStart('2026-12-20')).toBe('2026-12-14')
  expect(weekStart('2027-01-01')).toBe('2026-12-28')
})

test('the weekly strip covers twelve weeks, oldest first, and ignores older time', () => {
  const buckets = weeklyBuckets([entry('2026-12-15', 90), entry('2026-12-16', 30), entry('2026-12-08', 60), entry('2025-01-01', 999)], now)
  expect(buckets).toHaveLength(12)
  expect(buckets[11]).toEqual({ start: '2026-12-14', minutes: 120, sessions: 2 })
  expect(buckets[10]).toEqual({ start: '2026-12-07', minutes: 60, sessions: 1 })
  expect(buckets[0].start).toBe('2026-09-28')
  expect(buckets.reduce((t, b) => t + b.minutes, 0)).toBe(180)
})

test('a streak counts weeks in a row and survives a week that has not happened yet', () => {
  const runs = [entry('2026-12-08', 60), entry('2026-12-01', 60), entry('2026-11-24', 60), entry('2026-11-10', 60)]
  // Nothing yet this week: last week's run of three still stands.
  expect(weekStreak(runs, now)).toBe(3)
  expect(weekStreak([...runs, entry('2026-12-15', 30)], now)).toBe(4)
  // Two empty weeks break it.
  expect(weekStreak([entry('2026-11-24', 60)], now)).toBe(0)
  expect(weekStreak([], now)).toBe(0)
  expect(bestStreak(runs)).toBe(3)
  expect(bestStreak([])).toBe(0)
})

test('favourite day, longest stint and comparisons', () => {
  const list = [entry('2026-12-15', 60), entry('2026-12-08', 200), entry('2026-12-12', 30)]
  expect(favouriteDay(list)).toBe('Tuesday')
  expect(favouriteDay([entry('2026-12-15', 60)])).toBeNull()
  expect(longestStint(list).minutes).toBe(200)
  expect(longestStint([])).toBeNull()
  expect(comparisons(30)).toEqual([])
  expect(comparisons(15 * 60)).toEqual([
    { icon: '📅', count: 2, label: 'full working days' },
    { icon: '🏃', count: 3.3, label: 'marathons, at a steady jog' },
    { icon: '🚌', count: 1.6, label: 'coach rides from London to Edinburgh' },
  ])
})
