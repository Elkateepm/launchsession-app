import { nextBirthday, canWishNow, ordinal, cleanNote, hasParentEmail, birthdayEmail, londonToday, NOTE_MAX } from './birthdayEmail'

describe('nextBirthday', () => {
  test('today', () => {
    expect(nextBirthday('2009-12-01', '2026-12-01')).toEqual({ date: '2026-12-01', year: 2026, age: 17, daysAway: 0, isToday: true })
  })
  test('later this week', () => {
    expect(nextBirthday('2010-12-02', '2026-12-01')).toMatchObject({ date: '2026-12-02', age: 16, daysAway: 1, isToday: false })
  })
  test('already passed this year rolls to next year', () => {
    expect(nextBirthday('2010-11-30', '2026-12-01')).toMatchObject({ date: '2027-11-30', year: 2027, age: 17 })
  })
  test('across new year', () => {
    expect(nextBirthday('2012-01-03', '2026-12-30')).toMatchObject({ date: '2027-01-03', year: 2027, age: 15, daysAway: 4 })
  })
  test('29 February falls on the 28th in other years', () => {
    expect(nextBirthday('2012-02-29', '2027-02-20')).toMatchObject({ date: '2027-02-28', age: 15 })
    expect(nextBirthday('2012-02-29', '2028-02-20')).toMatchObject({ date: '2028-02-29', age: 16 })
  })
  test('accepts a timestamp-shaped date of birth', () => {
    expect(nextBirthday('2009-12-01T00:00:00', '2026-12-01')).toMatchObject({ age: 17, isToday: true })
  })
  test('missing, broken or future dates give null', () => {
    expect(nextBirthday(null, '2026-12-01')).toBeNull()
    expect(nextBirthday('not a date', '2026-12-01')).toBeNull()
    expect(nextBirthday('2010-13-01', '2026-12-01')).toBeNull()
    expect(nextBirthday('2026-12-05', '2026-12-01')).toBeNull()
    expect(nextBirthday('2010-12-02', 'bad')).toBeNull()
  })
})

describe('canWishNow', () => {
  test('within the week, today included', () => {
    expect(canWishNow('2010-12-01', '2026-12-01')).toBe(true)
    expect(canWishNow('2010-12-07', '2026-12-01')).toBe(true)
  })
  test('a week or more away, or just passed', () => {
    expect(canWishNow('2010-12-08', '2026-12-01')).toBe(false)
    expect(canWishNow('2010-11-30', '2026-12-01')).toBe(false)
    expect(canWishNow(null, '2026-12-01')).toBe(false)
  })
})

test('ordinal', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 17, 21, 22, 23, 101, 111].map(ordinal))
    .toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '17th', '21st', '22nd', '23rd', '101st', '111th'])
})

describe('cleanNote', () => {
  test('trims, keeps single line breaks, squeezes long runs', () => {
    expect(cleanNote('  Have a great day!\r\n\r\n\r\n\r\nSee you Friday  ')).toBe('Have a great day!\n\nSee you Friday')
  })
  test('drops control characters and caps the length', () => {
    expect(cleanNote('a\u0000b\u0007c')).toBe('abc')
    expect(cleanNote('x'.repeat(NOTE_MAX + 50))).toHaveLength(NOTE_MAX)
  })
  test('empty for nothing', () => {
    expect(cleanNote(undefined)).toBe('')
    expect(cleanNote('   ')).toBe('')
  })
})

test('hasParentEmail', () => {
  expect(hasParentEmail({ parent_email: ' mum@example.com ' })).toBe(true)
  expect(hasParentEmail({ parent_email: '' })).toBe(false)
  expect(hasParentEmail({ parent_email: 'not an address' })).toBe(false)
  expect(hasParentEmail(null)).toBe(false)
})

describe('birthdayEmail', () => {
  const child = { first_name: 'Beniamin', last_name: 'Sek', date_of_birth: '2009-12-01', parent_name: 'Anna Sek' }

  test('on the day: subject, age, greeting to the parent, org sign-off', () => {
    const e = birthdayEmail({ child, orgName: 'Livity Youth Edinburgh', primaryColor: '#C2410C', today: '2026-12-01' })
    expect(e.subject).toBe('Happy birthday, Beniamin! 🎂')
    expect(e.html).toContain('Happy 17th birthday, Beniamin!')
    expect(e.html).toContain('Hi Anna,')
    expect(e.html).toContain('turns 17 today')
    expect(e.html).toContain('Everyone at Livity Youth Edinburgh')
    expect(e.html).toContain('#C2410C')
    expect(e.birthday).toMatchObject({ isToday: true, age: 17 })
  })

  test('ahead of the day says when', () => {
    const e = birthdayEmail({ child: { ...child, date_of_birth: '2010-12-03' }, orgName: 'Org', today: '2026-12-01' })
    expect(e.html).toContain('turns 16 on Thursday 3 December')
    const t = birthdayEmail({ child: { ...child, date_of_birth: '2010-12-02' }, orgName: 'Org', today: '2026-12-01' })
    expect(t.html).toContain('turns 16 tomorrow')
  })

  test('only the first name of the young person and the parent', () => {
    const e = birthdayEmail({ child, orgName: 'Org', today: '2026-12-01' })
    expect(e.html).not.toContain('Sek')
  })

  test('no parent name: a plain hello', () => {
    const e = birthdayEmail({ child: { ...child, parent_name: '' }, orgName: 'Org', today: '2026-12-01' })
    expect(e.html).toContain('Hello,')
  })

  test('personal line is escaped, keeps line breaks, and is signed', () => {
    const e = birthdayEmail({ child, orgName: 'Org', senderName: 'Sam Lee', note: 'Have a <b>great</b> day!\nSee you Friday', today: '2026-12-01' })
    expect(e.html).toContain('Have a &lt;b&gt;great&lt;/b&gt; day!<br />See you Friday')
    expect(e.html).toContain('— Sam Lee')
    expect(e.html).not.toContain('<b>great')
  })

  test('no personal line, no quote box or signature', () => {
    const e = birthdayEmail({ child, orgName: 'Org', senderName: 'Sam Lee', note: '  ', today: '2026-12-01' })
    expect(e.html).not.toContain('— Sam Lee')
  })

  test('names and org are escaped; a bad colour falls back', () => {
    const e = birthdayEmail({ child: { ...child, first_name: '<script>' }, orgName: 'A & B "Club"', primaryColor: 'red;background:url(x)', today: '2026-12-01' })
    expect(e.html).toContain('&lt;script&gt;')
    expect(e.html).toContain('A &amp; B &quot;Club&quot;')
    expect(e.html).not.toContain('url(x)')
    expect(e.html).toContain('#1B9AAA')
  })
})

test('londonToday uses London, not UTC', () => {
  // 23:30 UTC on 30 June is 00:30 on 1 July in London (BST).
  expect(londonToday(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07-01')
  expect(londonToday(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-01')
})
