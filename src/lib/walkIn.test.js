import { splitName, exactNameMatches, walkInRecord } from './walkIn'

test('splits a typed name into first and last', () => {
  expect(splitName('  Alex   Van Dyke ')).toEqual({ first_name: 'Alex', last_name: 'Van Dyke' })
  expect(splitName('Cher')).toEqual({ first_name: 'Cher', last_name: '' })
  expect(splitName('')).toEqual({ first_name: '', last_name: '' })
})

test('finds people with exactly the same full name, ignoring case and spacing', () => {
  const people = [
    { id: 1, first_name: 'Ben', last_name: 'Okri' },
    { id: 2, first_name: 'ben', last_name: 'okri ' },
    { id: 3, first_name: 'Benjamin', last_name: 'Okri' },
  ]
  expect(exactNameMatches(people, 'Ben  Okri').map(p => p.id)).toEqual([1, 2])
  expect(exactNameMatches(people, 'Ben')).toEqual([])
  expect(exactNameMatches(people, ' ')).toEqual([])
})

test('a walk-in record is org-scoped and flagged for details later', () => {
  expect(walkInRecord('o1', 'Alex Van Dyke')).toEqual({
    org_id: 'o1', first_name: 'Alex', last_name: 'Van Dyke',
    emergency_contact_name: null, emergency_contact_phone: null,
    is_walk_in: true, profile_incomplete: true, active: true,
  })
})
