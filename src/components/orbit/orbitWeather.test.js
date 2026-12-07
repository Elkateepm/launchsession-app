import { orbitMoodForWeather } from './orbitWeather'

test('rain, snow and storms get the raincoat', () => {
  expect(orbitMoodForWeather({ code: 63, temp: 9 })).toBe('weather')
  expect(orbitMoodForWeather({ code: 73, temp: -1 })).toBe('weather')
  expect(orbitMoodForWeather({ code: 3, temp: 9, days: [{ code: 3, rain: 70 }] })).toBe('weather')
})

test('a dry evening is sleepy, a warm clear day is excited, otherwise happy', () => {
  expect(orbitMoodForWeather({ code: 3, temp: 9, night: true })).toBe('sleepy')
  expect(orbitMoodForWeather({ code: 0, temp: 25 })).toBe('excited')
  expect(orbitMoodForWeather({ code: 2, temp: 14 })).toBe('happy')
  expect(orbitMoodForWeather(null)).toBe('weather')
})
