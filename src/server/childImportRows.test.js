import { newChildRows } from './childImportRows'

test('skips names already on record and repeats within the file, exactly as the old upsert did', () => {
  const rows = [
    { first_name: 'Ada', last_name: 'Lovelace', allergies: 'Peanuts' },
    { first_name: 'Grace', last_name: 'Hopper' },
    { first_name: 'Grace', last_name: 'Hopper' },
    { first_name: 'ada', last_name: 'Lovelace' },
  ]
  const out = newChildRows(rows, [{ first_name: 'Ada', last_name: 'Lovelace' }])
  expect(out).toEqual([{ first_name: 'Grace', last_name: 'Hopper' }, { first_name: 'ada', last_name: 'Lovelace' }])
  expect(newChildRows([], [])).toEqual([])
})
