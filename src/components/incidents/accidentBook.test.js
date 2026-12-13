import {
  personName, matchesSearch, filterAccidentRows, sortAccidentRows,
  isThisWeek, accidentStats, londonDateString, accidentCsvFilename,
  formatLondonDateTime, csvEscape, buildAccidentCsv, ACCIDENT_CSV_COLUMNS,
  fetchAllAccidentRows, ACCIDENT_PAGE_SIZE,
} from './accidentBook'

const ada = {
  id: 'i1', occurred_at: '2026-08-20T15:00:00Z', created_at: '2026-08-20T15:05:00Z',
  what_happened: 'Tripped on the step.', injury_type: 'Cut or graze', body_part: 'Knee',
  first_aid_given: 'Cleaned and covered', treated_by: 'Sam', witnesses: 'Jo',
  sent_to_hospital: false, parent_notified: false, follow_up_needed: false,
  child: { first_name: 'Ada', last_name: 'Lovelace' }, session: null,
}
const blaise = {
  id: 'i2', occurred_at: '2026-08-29T15:00:00Z', created_at: '2026-08-29T15:05:00Z',
  what_happened: 'Fell from the climbing frame.', injury_type: 'Head injury', body_part: 'Head',
  sent_to_hospital: true, parent_notified: true,
  parent_notified_at: '2026-08-29T16:00:00Z', parent_notified_method: 'Phone call',
  follow_up_needed: true, follow_up_notes: 'Check the frame fixings',
  child: { first_name: 'Blaise', last_name: 'Pascal' }, session: { title: 'Tuesday Club' },
}
const cleo = {
  id: 'i3', occurred_at: '2026-08-30T15:00:00Z', created_at: '2026-08-30T15:05:00Z',
  what_happened: 'Nosebleed, settled quickly.', sent_to_hospital: false,
  parent_notified: true, follow_up_needed: false,
  child: { first_name: 'Cleo', last_name: 'Nunn' }, session: null,
}
const rows = [ada, blaise, cleo]

describe('personName', () => {
  it('reads a matched young person, a typed name, and neither', () => {
    expect(personName(ada)).toBe('Ada Lovelace')
    expect(personName({ child: null, child_name: 'Typed Name' })).toBe('Typed Name')
    expect(personName({ child: null }, 'Unknown young person')).toBe('Unknown young person')
  })
})

describe('search', () => {
  it('matches name, session, injury type, body part and what happened', () => {
    expect(matchesSearch(ada, 'lovelace')).toBe(true)
    expect(matchesSearch(blaise, 'Tuesday Club')).toBe(true)
    expect(matchesSearch(blaise, 'head injury')).toBe(true)
    expect(matchesSearch(ada, 'knee')).toBe(true)
    expect(matchesSearch(cleo, 'nosebleed')).toBe(true)
  })

  it('is case-insensitive and needs every word to appear', () => {
    expect(matchesSearch(ada, 'ADA KNEE')).toBe(true)
    expect(matchesSearch(ada, 'ada elbow')).toBe(false)
    expect(matchesSearch(ada, 'blaise')).toBe(false)
  })

  it('matches everything on an empty search', () => {
    expect(matchesSearch(ada, '')).toBe(true)
    expect(matchesSearch(ada, '   ')).toBe(true)
    expect(matchesSearch(ada, null)).toBe(true)
  })

  it('finds an unmatched typed name', () => {
    expect(matchesSearch({ child: null, child_name: 'Typed Name' }, 'typed')).toBe(true)
  })
})

describe('filtering', () => {
  it('keeps the existing filters', () => {
    expect(filterAccidentRows(rows, 'outstanding', '').map(r => r.id)).toEqual(['i1', 'i2'])
    expect(filterAccidentRows(rows, 'hospital', '').map(r => r.id)).toEqual(['i2'])
    expect(filterAccidentRows(rows, 'all', '').map(r => r.id)).toEqual(['i1', 'i2', 'i3'])
  })

  it('filters to parents not informed', () => {
    expect(filterAccidentRows(rows, 'parent-not-informed', '').map(r => r.id)).toEqual(['i1'])
  })

  it('combines the filter with search instead of replacing it', () => {
    // Cleo matches the search but is finished, so she stays out of outstanding.
    expect(filterAccidentRows(rows, 'outstanding', 'nosebleed')).toEqual([])
    expect(filterAccidentRows(rows, 'all', 'nosebleed').map(r => r.id)).toEqual(['i3'])
    expect(filterAccidentRows(rows, 'parent-not-informed', 'ada').map(r => r.id)).toEqual(['i1'])
    expect(filterAccidentRows(rows, 'parent-not-informed', 'blaise')).toEqual([])
  })
})

describe('ordering', () => {
  it('puts an untold parent above an open follow-up above finished, newest first within each', () => {
    const olderUntold = { ...ada, id: 'i0', occurred_at: '2026-08-01T15:00:00Z' }
    const sorted = sortAccidentRows([cleo, blaise, olderUntold, ada])
    expect(sorted.map(r => r.id)).toEqual(['i1', 'i0', 'i2', 'i3'])
  })

  it('does not reorder the rows it was given', () => {
    const input = [cleo, ada]
    sortAccidentRows(input)
    expect(input.map(r => r.id)).toEqual(['i3', 'i1'])
  })
})

describe('this week (Europe/London, Monday start)', () => {
  // Wednesday 2 September 2026; that London week runs Mon 31 Aug – Sun 6 Sep.
  const now = new Date('2026-09-02T12:00:00Z')
  const on = (iso) => ({ occurred_at: iso })

  it('counts Monday to Sunday of the current London week', () => {
    expect(isThisWeek(on('2026-08-31T09:00:00Z'), now)).toBe(true) // Monday
    expect(isThisWeek(on('2026-09-06T09:00:00Z'), now)).toBe(true) // Sunday
    expect(isThisWeek(on('2026-08-30T09:00:00Z'), now)).toBe(false) // Sunday before
    expect(isThisWeek(on('2026-09-07T09:00:00Z'), now)).toBe(false) // Monday after
  })

  it('uses the London date, not the UTC date, at the boundary', () => {
    // 23:30 UTC on Sunday 30 Aug is 00:30 BST on Monday 31 Aug in London:
    // already this week, even though UTC still says last week.
    expect(isThisWeek(on('2026-08-30T23:30:00Z'), now)).toBe(true)
    // And 23:30 UTC on Sunday 6 Sep is Monday 7 Sep in London: next week.
    expect(isThisWeek(on('2026-09-06T23:30:00Z'), now)).toBe(false)
  })

  it('is false for a missing or unusable date', () => {
    expect(isThisWeek({}, now)).toBe(false)
    expect(isThisWeek(on('not a date'), now)).toBe(false)
  })
})

describe('stats', () => {
  it('counts entries, parents not informed and this week from the loaded rows', () => {
    const now = new Date('2026-08-31T12:00:00Z') // Monday; only Ada is older than this week
    expect(accidentStats(rows, now)).toEqual({ total: 3, parentNotInformed: 1, thisWeek: 0 })
    expect(accidentStats(rows, new Date('2026-08-26T12:00:00Z')))
      .toEqual({ total: 3, parentNotInformed: 1, thisWeek: 2 })
  })
})

describe('London date helpers', () => {
  it('names the export for the London date', () => {
    // 23:30 UTC on 30 Aug is already 31 Aug in London (BST).
    expect(londonDateString(new Date('2026-08-30T23:30:00Z'))).toBe('2026-08-31')
    expect(accidentCsvFilename(new Date('2026-08-30T23:30:00Z'))).toBe('accident-book-2026-08-31.csv')
    // In winter London is UTC, so the date is unchanged.
    expect(accidentCsvFilename(new Date('2026-12-12T23:30:00Z'))).toBe('accident-book-2026-12-12.csv')
  })

  it('formats date-times in London time', () => {
    expect(formatLondonDateTime('2026-08-20T15:00:00Z')).toBe('2026-08-20 16:00') // BST
    expect(formatLondonDateTime('2026-12-20T15:00:00Z')).toBe('2026-12-20 15:00') // GMT
    expect(formatLondonDateTime(null)).toBe('')
    expect(formatLondonDateTime('not a date')).toBe('')
  })
})

describe('CSV escaping', () => {
  it('quotes commas, quotes and newlines, doubling inner quotes', () => {
    expect(csvEscape('plain')).toBe('plain')
    expect(csvEscape('one, two')).toBe('"one, two"')
    expect(csvEscape('said "ow"')).toBe('"said ""ow"""')
    expect(csvEscape('line one\nline two')).toBe('"line one\nline two"')
    expect(csvEscape('line one\r\nline two')).toBe('"line one\r\nline two"')
  })

  it('renders missing values empty and other values as text', () => {
    expect(csvEscape(null)).toBe('')
    expect(csvEscape(undefined)).toBe('')
    expect(csvEscape(0)).toBe('0')
  })

  it('stops free text becoming a spreadsheet formula', () => {
    expect(csvEscape('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(csvEscape('@handle')).toBe("'@handle")
  })
})

describe('CSV export', () => {
  it('writes the agreed header, then one line per entry', () => {
    const csv = buildAccidentCsv([ada])
    const [header, line] = csv.split('\r\n')
    expect(header).toBe(ACCIDENT_CSV_COLUMNS.join(','))
    expect(header).toBe(
      'Date/time,Person,Session,What happened,Injury type,Body part,First aid given,'
      + 'Treated by,Witnesses,Hospital/doctor,Parent informed,Parent informed how,'
      + 'Parent informed when,Follow-up needed,Follow-up notes,Logged at')
    expect(line).toBe(
      '2026-08-20 16:00,Ada Lovelace,,Tripped on the step.,Cut or graze,Knee,'
      + 'Cleaned and covered,Sam,Jo,No,No,,,No,,2026-08-20 16:05')
  })

  it('maps a hospital entry with a told parent and an open follow-up', () => {
    const line = buildAccidentCsv([blaise]).split('\r\n')[1]
    expect(line).toBe(
      '2026-08-29 16:00,Blaise Pascal,Tuesday Club,Fell from the climbing frame.,'
      + 'Head injury,Head,,,,Yes,Yes,Phone call,2026-08-29 17:00,Yes,'
      + 'Check the frame fixings,2026-08-29 16:05')
  })

  it('escapes commas, quotes and newlines inside fields', () => {
    const messy = {
      ...cleo,
      what_happened: 'Slipped, then said "ow"\nand sat down.',
      follow_up_notes: 'Ring home, again',
    }
    const csv = buildAccidentCsv([messy])
    expect(csv).toContain('"Slipped, then said ""ow""\nand sat down."')
    expect(csv).toContain('"Ring home, again"')
    // The embedded newline is inside quotes, so the record still ends once.
    expect(csv.split('\r\n')).toHaveLength(2)
  })

  it('leaves how and when blank until a parent has been told', () => {
    const stray = { ...ada, parent_notified_method: 'Phone call', parent_notified_at: '2026-08-20T16:00:00Z' }
    const line = buildAccidentCsv([stray]).split('\r\n')[1]
    expect(line).toContain(',No,No,,,No,')
  })

  it('exports just the header when nothing is showing', () => {
    expect(buildAccidentCsv([])).toBe(ACCIDENT_CSV_COLUMNS.join(','))
  })
})

describe('loading the whole book (pagination)', () => {
  const makeRows = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }))
  const pager = (all, calls) => (from, to) => {
    if (calls) calls.push([from, to])
    return Promise.resolve({ data: all.slice(from, to + 1), error: null, count: all.length })
  }

  it('pages past the old 300 cap and past one full page', async () => {
    const all = makeRows(1201)
    const calls = []
    const loaded = await fetchAllAccidentRows(pager(all, calls))
    expect(loaded).toHaveLength(1201)
    expect(loaded[1200].id).toBe('r1200')
    expect(calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
    expect(ACCIDENT_PAGE_SIZE).toBe(500)
  })

  it('handles a book that is an exact multiple of the page size', async () => {
    const all = makeRows(1000)
    const calls = []
    const loaded = await fetchAllAccidentRows(pager(all, calls))
    expect(loaded).toHaveLength(1000)
    // The third, empty page is what proves there is nothing more.
    expect(calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
  })

  it('loads an empty book in one page', async () => {
    await expect(fetchAllAccidentRows(pager([]))).resolves.toEqual([])
  })

  it('fails rather than returning a partial book when a later page errors', async () => {
    const all = makeRows(700)
    const fetchPage = (from, to) => (from === 0
      ? Promise.resolve({ data: all.slice(from, to + 1), error: null, count: all.length })
      : Promise.resolve({ data: null, error: new Error('connection dropped'), count: null }))
    await expect(fetchAllAccidentRows(fetchPage)).rejects.toThrow('connection dropped')
  })

  it('retries once when the count disagrees with the pages, then succeeds', async () => {
    const all = makeRows(10)
    let attempt = 0
    const fetchPage = (from, to) => {
      if (from === 0) attempt += 1
      // First attempt: the book changed mid-load, so the count is ahead of
      // the rows the pages can produce.
      const count = attempt === 1 ? 11 : all.length
      return Promise.resolve({ data: all.slice(from, to + 1), error: null, count })
    }
    const loaded = await fetchAllAccidentRows(fetchPage, 5)
    expect(loaded).toHaveLength(10)
    expect(attempt).toBe(2)
  })

  it('fails outright when the count still disagrees after the retry', async () => {
    // A server row cap below the page size looks like this: short pages,
    // but the exact count says entries are missing. Never subset silently.
    const all = makeRows(10)
    const fetchPage = (from, to) => Promise.resolve({
      data: all.slice(from, Math.min(to + 1, from + 3)), error: null, count: 351,
    })
    await expect(fetchAllAccidentRows(fetchPage)).rejects.toThrow(/full accident book could not be loaded/i)
  })

  it('drops a row repeated across a page boundary instead of counting it twice', async () => {
    const pages = [
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }],
      [{ id: 'e' }, { id: 'f' }, { id: 'g' }, { id: 'h' }],
    ]
    let call = 0
    const fetchPage = () => {
      const data = pages[call] || []
      call += 1
      return Promise.resolve({ data, error: null, count: 8 })
    }
    const loaded = await fetchAllAccidentRows(fetchPage, 5)
    expect(loaded.map(r => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
  })
})

describe('a book larger than the old 300 cap', () => {
  // 351 entries, newest first as loaded; only the oldest is unfinished and
  // only the oldest carries the search needle. Under the old limit(300)
  // every assertion below silently lost it.
  const book = Array.from({ length: 351 }, (_, i) => ({
    id: `b${i}`,
    occurred_at: new Date(Date.UTC(2026, 7, 31) - i * 864e5).toISOString(),
    created_at: new Date(Date.UTC(2026, 7, 31) - i * 864e5).toISOString(),
    what_happened: i === 350 ? 'Oldest entry, the needle.' : `Entry ${i}.`,
    sent_to_hospital: i === 350,
    parent_notified: i !== 350,
    follow_up_needed: false,
    child: { first_name: `Person${i}`, last_name: 'Test' },
    session: null,
  }))

  it('searches the oldest entry', () => {
    expect(filterAccidentRows(book, 'all', 'needle').map(r => r.id)).toEqual(['b350'])
    expect(filterAccidentRows(book, 'parent-not-informed', 'person350').map(r => r.id)).toEqual(['b350'])
  })

  it('counts every entry in the stats and filters', () => {
    expect(accidentStats(book, new Date('2026-08-31T12:00:00Z')).total).toBe(351)
    expect(accidentStats(book, new Date('2026-08-31T12:00:00Z')).parentNotInformed).toBe(1)
    expect(filterAccidentRows(book, 'all', '')).toHaveLength(351)
    expect(filterAccidentRows(book, 'outstanding', '').map(r => r.id)).toEqual(['b350'])
    expect(filterAccidentRows(book, 'hospital', '').map(r => r.id)).toEqual(['b350'])
  })

  it('exports every entry to CSV, oldest included', () => {
    const csv = buildAccidentCsv(sortAccidentRows(filterAccidentRows(book, 'all', '')))
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(352) // header + 351 entries
    expect(csv).toContain('Person0 Test')
    expect(csv).toContain('Person350 Test')
    expect(csv).toContain('Oldest entry, the needle.')
  })
})
