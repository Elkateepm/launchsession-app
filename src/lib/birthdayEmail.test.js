import { nextBirthday, canWishNow, ordinal, cleanNote, hasParentEmail, hasParentPhone, hasYoungPersonEmail, hasYoungPersonPhone, normaliseWhatsAppNumber, whatsAppUrl, birthdayWhatsApp, birthdayEmail, birthdayRecipientOptions, birthdayRecipientContacts, canMessageYoungPersonDirectly, validateYoungPersonContacts, birthdaySendKey, indexBirthdaySends, birthdaySendStates, londonToday, NOTE_MAX } from './birthdayEmail'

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

describe('normaliseWhatsAppNumber', () => {
  test('UK mobiles in their usual written forms', () => {
    expect(normaliseWhatsAppNumber('07700 900123')).toBe('447700900123')
    expect(normaliseWhatsAppNumber('07700900123')).toBe('447700900123')
    expect(normaliseWhatsAppNumber('(07700) 900-123')).toBe('447700900123')
    expect(normaliseWhatsAppNumber('+44 7700 900123')).toBe('447700900123')
    expect(normaliseWhatsAppNumber('00447700900123')).toBe('447700900123')
    expect(normaliseWhatsAppNumber('+447700900123')).toBe('447700900123')
  })

  test('numbers already carrying another country code keep it', () => {
    expect(normaliseWhatsAppNumber('+1 (415) 555-0132')).toBe('14155550132')
    expect(normaliseWhatsAppNumber('+353 87 123 4567')).toBe('353871234567')
  })

  test('landlines, short codes and free text get no button', () => {
    expect(normaliseWhatsAppNumber('020 7946 0958')).toBeNull()
    expect(normaliseWhatsAppNumber('+44 20 7946 0958')).toBeNull()
    expect(normaliseWhatsAppNumber('07700 90012')).toBeNull() // a digit short
    expect(normaliseWhatsAppNumber('12345')).toBeNull()
    expect(normaliseWhatsAppNumber('ask at the desk')).toBeNull()
    expect(normaliseWhatsAppNumber('')).toBeNull()
    expect(normaliseWhatsAppNumber(null)).toBeNull()
    expect(normaliseWhatsAppNumber(undefined)).toBeNull()
  })
})

test('hasParentPhone follows the same rule', () => {
  expect(hasParentPhone({ parent_phone: '07700 900123' })).toBe(true)
  expect(hasParentPhone({ parent_phone: '020 7946 0958' })).toBe(false)
  expect(hasParentPhone({})).toBe(false)
  expect(hasParentPhone(null)).toBe(false)
})

describe('birthdayWhatsApp', () => {
  const child = { first_name: 'Emmanuel', date_of_birth: '2013-12-12', parent_name: 'Grace Owusu' }

  test('ahead of the day: parent greeted, age and weekday named, org signed', () => {
    // 12 Dec 2026 is a Saturday; wishing on Thursday 10 Dec.
    const text = birthdayWhatsApp({ child, orgName: 'Riverside Youth Club', today: '2026-12-10' })
    expect(text).toBe("Hi Grace, it's Riverside Youth Club 🎂 Emmanuel turns 13 on Saturday — sending a very happy birthday ahead of the big day from all of us! Please pass on our best wishes. We hope Emmanuel has a brilliant day.")
  })

  test('on the day, and tomorrow', () => {
    expect(birthdayWhatsApp({ child, orgName: 'Riverside', today: '2026-12-12' })).toContain('Emmanuel turns 13 today — wishing Emmanuel a very happy birthday')
    expect(birthdayWhatsApp({ child, orgName: 'Riverside', today: '2026-12-11' })).toContain('Emmanuel turns 13 tomorrow')
  })

  test('no parent name on file still reads warmly', () => {
    const text = birthdayWhatsApp({ child: { ...child, parent_name: '' }, orgName: 'Riverside', today: '2026-12-10' })
    expect(text.startsWith("Hello! It's Riverside 🎂")).toBe(true)
  })
})

describe('whatsAppUrl', () => {
  test('number normalised, message fully encoded', () => {
    const url = whatsAppUrl('07700 900123', "Hi Grace, it's Riverside 🎂 Emmanuel turns 13 on Saturday!")
    expect(url).toBe(`https://wa.me/447700900123?text=${encodeURIComponent("Hi Grace, it's Riverside 🎂 Emmanuel turns 13 on Saturday!")}`)
    expect(url).not.toContain(' ')
    expect(url).toContain('%F0%9F%8E%82') // the cake, encoded
  })

  test('apostrophes and ampersands cannot break the link', () => {
    const url = whatsAppUrl('+447700900123', "Mary-Jane O'Brien & friends")
    // The ampersand is encoded so it cannot split the query; an apostrophe
    // is legal unescaped in a query value and wa.me reads it as-is.
    expect(url).toContain("%20%26%20friends")
    expect(decodeURIComponent(url.split('?text=')[1])).toBe("Mary-Jane O'Brien & friends")
  })

  test('no usable number, no link', () => {
    expect(whatsAppUrl('020 7946 0958', 'hi')).toBeNull()
    expect(whatsAppUrl('', 'hi')).toBeNull()
  })
})

describe('direct-to-young-person recipients', () => {
  const turning13 = { first_name: 'Emmanuel', date_of_birth: '2013-12-12', parent_name: 'Grace Owusu', parent_email: 'grace@example.org', parent_phone: '07700 900123', young_person_email: 'emmanuel@example.org', young_person_phone: '07700 900456' }
  const turning12 = { ...turning13, date_of_birth: '2014-12-12' }

  test('age gate: turning 13 may be wished directly, turning 12 may not', () => {
    expect(canMessageYoungPersonDirectly(turning13, '2026-12-10')).toBe(true)
    expect(canMessageYoungPersonDirectly(turning12, '2026-12-10')).toBe(false)
    expect(canMessageYoungPersonDirectly({ ...turning13, date_of_birth: null }, '2026-12-10')).toBe(false)
  })

  test('recipient options: parent first, direct only at 13+ with own contacts', () => {
    const both = birthdayRecipientOptions(turning13, '2026-12-10')
    expect(both.map(o => o.recipient)).toEqual(['parent', 'young_person'])
    expect(both[0]).toMatchObject({ label: 'Parent/carer', email: true, whatsapp: true, available: true })
    expect(both[1]).toMatchObject({ label: 'Emmanuel directly', email: true, whatsapp: true, available: true })

    expect(birthdayRecipientOptions(turning12, '2026-12-10').map(o => o.recipient)).toEqual(['parent'])
    expect(birthdayRecipientOptions({ ...turning13, young_person_email: '', young_person_phone: '020 7946 0958' }, '2026-12-10').map(o => o.recipient)).toEqual(['parent'])
    expect(birthdayRecipientOptions({ ...turning13, young_person_email: '', young_person_phone: '07700 900456' }, '2026-12-10')[1])
      .toMatchObject({ recipient: 'young_person', email: false, whatsapp: true })
  })

  test('recipient contacts resolve from the record, trimmed', () => {
    expect(birthdayRecipientContacts({ parent_email: ' mum@example.org ', parent_phone: ' 07700 900123 ' }, 'parent'))
      .toEqual({ recipient: 'parent', email: true, whatsapp: true, emailAddress: 'mum@example.org', phone: '07700 900123' })
    expect(birthdayRecipientContacts(turning13, 'young_person'))
      .toEqual({ recipient: 'young_person', email: true, whatsapp: true, emailAddress: 'emmanuel@example.org', phone: '07700 900456' })
    expect(hasYoungPersonEmail({ young_person_email: 'nope' })).toBe(false)
    expect(hasYoungPersonPhone({ young_person_phone: '020 7946 0958' })).toBe(false)
  })

  test('direct WhatsApp wording addresses the young person', () => {
    expect(birthdayWhatsApp({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-12', recipient: 'young_person' }))
      .toBe('Hi Emmanuel! 🎂 Happy 13th birthday from all of us at Riverside Youth Club — we hope you have a brilliant day!')
    expect(birthdayWhatsApp({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-10', recipient: 'young_person' }))
      .toBe('Hi Emmanuel! 🎂 Happy 13th birthday for Saturday from all of us at Riverside Youth Club — we hope you have a brilliant day!')
    expect(birthdayWhatsApp({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-11', recipient: 'young_person' }))
      .toContain('Happy 13th birthday for tomorrow')
    expect(birthdayWhatsApp({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-12', recipient: 'young_person' }))
      .not.toContain('pass on')
  })

  test('direct email wording addresses the young person, parent wording unchanged', () => {
    const direct = birthdayEmail({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-12', recipient: 'young_person' })
    expect(direct.html).toContain('Hi Emmanuel,')
    expect(direct.html).toContain('Happy 13th birthday from all of us at Riverside Youth Club — we hope you have a brilliant day!')
    expect(direct.html).not.toContain('pass on our best wishes')
    const ahead = birthdayEmail({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-10', recipient: 'young_person' })
    expect(ahead.html).toContain('Happy 13th birthday for Saturday 12 December')
    const parent = birthdayEmail({ child: turning13, orgName: 'Riverside Youth Club', today: '2026-12-12' })
    expect(parent.html).toContain('Hi Grace,')
    expect(parent.html).toContain('Please pass on our best wishes.')
  })

  test('send states are independent per recipient and channel', () => {
    const rows = [
      { child_id: 'c9', birthday_year: 2026, channel: 'email', recipient: 'parent', status: 'sent' },
      { child_id: 'c9', birthday_year: 2026, channel: 'whatsapp', recipient: 'young_person', status: 'shared' },
    ]
    const sends = indexBirthdaySends(rows)
    expect(birthdaySendKey('c9', 2026, 'email', 'parent')).toBe('c9:2026:email:parent')
    const states = birthdaySendStates(sends, 'c9', 2026)
    expect(states.parent.email).toMatchObject({ status: 'sent' })
    expect(states.parent.whatsapp).toBeNull()
    expect(states.young_person.email).toBeNull()
    expect(states.young_person.whatsapp).toMatchObject({ status: 'shared' })
    // Legacy rows without a recipient read as parent wishes.
    expect(indexBirthdaySends([{ child_id: 'c1', birthday_year: 2026, channel: 'email', status: 'sent' }])['c1:2026:email:parent']).toBeTruthy()
  })

  test('record-field validation: optional, but present values must be usable', () => {
    expect(validateYoungPersonContacts({})).toEqual({})
    expect(validateYoungPersonContacts({ young_person_phone: '07700 900123', young_person_email: 'emmanuel@example.org' })).toEqual({})
    expect(validateYoungPersonContacts({ young_person_phone: '020 7946 0958' }).young_person_phone).toMatch(/mobile number WhatsApp can reach/)
    expect(validateYoungPersonContacts({ young_person_email: 'not-an-address' }).young_person_email).toMatch(/email address/)
    expect(validateYoungPersonContacts({ young_person_phone: '  ', young_person_email: '' })).toEqual({})
  })
})
