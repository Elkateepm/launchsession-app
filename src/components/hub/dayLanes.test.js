import { dayLanes } from './dayLanes'

const s = (id, start, end) => ({ id, start_time: `${start}:00`, end_time: end ? `${end}:00` : null })

test('two sessions at the same time get a row each', () => {
  const { laneOf, lanes } = dayLanes([s('Film', '15:00', '17:00'), s('Venchie', '15:00', '17:00')])
  expect(lanes).toBe(2)
  expect(new Set(Object.values(laneOf)).size).toBe(2)
})

test('sessions one after another share a row', () => {
  const { laneOf, lanes } = dayLanes([s('Run', '07:30', '08:30'), s('Football', '11:30', '13:30'), s('Film', '15:00', '17:00')])
  expect(lanes).toBe(1)
  expect(laneOf).toEqual({ Run: 0, Football: 0, Film: 0 })
})

test('a row is reused once it is free, so the ribbon only grows as much as it must', () => {
  const day = [s('A', '09:00', '12:00'), s('B', '10:00', '11:00'), s('C', '11:30', '13:00'), s('D', '12:30', '14:00')]
  const { laneOf, lanes } = dayLanes(day)
  expect(lanes).toBe(2)
  expect(laneOf).toEqual({ A: 0, B: 1, C: 1, D: 0 })
})

test('short sessions that would touch on screen are kept apart', () => {
  const close = [s('Breakfast', '08:00', '08:20'), s('Walk', '08:30', '09:00')]
  expect(dayLanes(close).lanes).toBe(1)
  expect(dayLanes(close, { minMinutes: 45 }).lanes).toBe(2)
})

test('no end time counts as an hour and a half; no start time is left off', () => {
  const { laneOf, lanes } = dayLanes([s('Open', '10:00', null), s('Later', '11:00', '12:00'), { id: 'Undated' }])
  expect(lanes).toBe(2)
  expect(laneOf.Undated).toBeUndefined()
})
