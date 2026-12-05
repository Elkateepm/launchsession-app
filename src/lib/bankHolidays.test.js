import { BANK_HOLIDAYS } from './projectSuggestions'
import { bankHolidays, easterSunday, holidaysBetween, nationFor } from './bankHolidays'

const dates = (year, nation) => bankHolidays(year, nation).map(h => h.date)

test('Easter Sunday', () => {
  expect(['2024', '2025', '2026', '2027', '2028', '2029', '2030', '2038'].map(y => easterSunday(+y)))
    .toEqual(['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28', '2028-04-16', '2029-04-01', '2030-04-21', '2038-04-25'])
})

test('England and Wales agrees with the list New project already uses, substitute days and all', () => {
  const listed = BANK_HOLIDAYS.filter(d => d >= '2026-01-01')
  expect([...dates(2026), ...dates(2027)]).toEqual(listed)
})

test('England and Wales, as GOV.UK lists them', () => {
  expect(dates(2026)).toEqual(['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28'])
  // Christmas on a Saturday: Monday and Tuesday after.
  expect(dates(2027).slice(-2)).toEqual(['2027-12-27', '2027-12-28'])
  // Christmas on a Sunday, Boxing Day on the Monday: Christmas moves to the Tuesday.
  expect(dates(2022).slice(-2)).toEqual(['2022-12-26', '2022-12-27'])
  // New Year's Day on a Saturday.
  expect(dates(2028)[0]).toBe('2028-01-03')
})

test('Scotland: 2 January and St Andrew’s Day, no Easter Monday, summer in early August', () => {
  expect(dates(2026, 'scotland')).toEqual(['2026-01-01', '2026-01-02', '2026-04-03', '2026-05-04', '2026-05-25', '2026-08-03', '2026-11-30', '2026-12-25', '2026-12-28'])
  expect(dates(2027, 'scotland')).toEqual(['2027-01-01', '2027-01-04', '2027-03-26', '2027-05-03', '2027-05-31', '2027-08-02', '2027-11-30', '2027-12-27', '2027-12-28'])
  // 1 and 2 January at the weekend: Monday and Tuesday after.
  expect(dates(2022, 'scotland').slice(0, 2)).toEqual(['2022-01-03', '2022-01-04'])
  // New Year's Day on a Sunday, 2 January on the Monday: New Year moves to the Tuesday.
  expect(dates(2023, 'scotland').slice(0, 2)).toEqual(['2023-01-02', '2023-01-03'])
})

test('Northern Ireland: St Patrick’s Day and 12 July, moved off a weekend', () => {
  expect(dates(2026, 'northern-ireland')).toEqual(['2026-01-01', '2026-03-17', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-07-13', '2026-08-31', '2026-12-25', '2026-12-28'])
  expect(dates(2027, 'northern-ireland')).toEqual(['2027-01-01', '2027-03-17', '2027-03-26', '2027-03-29', '2027-05-03', '2027-05-31', '2027-07-12', '2027-08-30', '2027-12-27', '2027-12-28'])
})

test('days off include Christmas, Boxing Day and New Year themselves at a weekend', () => {
  const off = holidaysBetween('2027-12-20', '2028-01-05')
  expect([...off.keys()]).toEqual(['2027-12-25', '2027-12-26', '2027-12-27', '2027-12-28', '2028-01-01', '2028-01-03'])
  expect(off.get('2027-12-25')).toBe('Christmas Day')
  expect(off.get('2027-12-27')).toBe('Christmas Day (substitute day)')
  expect([...holidaysBetween('2026-12-30', '2027-01-05', 'scotland').keys()]).toEqual(['2027-01-01', '2027-01-02', '2027-01-04'])
  expect(holidaysBetween('2027-01-05', '2027-01-01').size).toBe(0)
})

test('the nation comes from the charity regulator, then where the organisation is', () => {
  expect(nationFor({ charity_regulator: 'oscr', city: 'Edinburgh', country: 'United Kingdom' })).toBe('scotland')
  expect(nationFor({ charity_regulator: 'ccni' })).toBe('northern-ireland')
  expect(nationFor({ charity_regulator: 'ccew', city: 'Glasgow' })).toBe('england-and-wales')
  expect(nationFor({ country: 'Scotland' })).toBe('scotland')
  expect(nationFor({ city: ' Belfast ' })).toBe('northern-ireland')
  expect(nationFor({ city: 'Bangor' })).toBe('england-and-wales')
  expect(nationFor({ city: 'Watford', country: 'United Kingdom' })).toBe('england-and-wales')
  expect(nationFor(null)).toBe('england-and-wales')
})
