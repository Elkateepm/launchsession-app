// Pure helpers for the accident book (InjuryLog): loading every entry,
// search, filtering, ordering, the stats row and the CSV export.
//
// Everything here works on rows the database already returned. RLS decides
// which rows those are (an org admin sees the whole book, anyone else only
// the entries they logged); nothing here widens or narrows that by org, and
// nothing here may start doing so -- see the note at the top of InjuryLog.

const LONDON = 'Europe/London'

// ─── Loading the whole book ──────────────────────────────────
// The book used to load only the newest 300 entries, so search, the stats
// and the "Everything" CSV silently subset any organisation past 300 --
// exactly the file an insurer would be handed. Entries are now read in
// ranged pages until a short page says there are no more, and the exact
// count the database reports alongside each page must match the rows
// collected. A mismatch (an entry added or removed mid-load shifting the
// pages, or a server row cap below the page size) retries the whole load
// once and then fails outright: a partial book presented as complete is
// worse than an honest error with nothing shown.
//
// 500 stays under PostgREST's 1,000-row response cap, matching the paging
// already used for the HR directory. The caller must order by a stable,
// unique tiebreak (occurred_at, then id) or equal timestamps could repeat
// or skip a row across a page boundary.
export const ACCIDENT_PAGE_SIZE = 500

// How many entries the list renders at once. This only batches rendering
// so a book with thousands of entries stays usable on a phone; search,
// filtering, the stats and the CSV always work on every loaded entry,
// and the screen says plainly how many of the matching entries are on
// show. It must never become a data limit again.
export const ACCIDENT_RENDER_BATCH = 100

const MAX_ACCIDENT_PAGES = 200 // 100,000 entries; a guard against a paging loop that never ends

export async function fetchAllAccidentRows(fetchPage, pageSize = ACCIDENT_PAGE_SIZE) {
  const size = Math.max(1, Math.floor(pageSize) || ACCIDENT_PAGE_SIZE)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const rows = []
    const seen = new Set()
    let expected = null
    let stalled = false
    for (let page = 0; page < MAX_ACCIDENT_PAGES; page += 1) {
      const from = page * size
      // eslint-disable-next-line no-await-in-loop -- pages are sequential by definition
      const { data, error, count } = await fetchPage(from, from + size - 1)
      if (error) throw error
      if (typeof count === 'number') expected = count
      const batch = data || []
      let added = 0
      for (const row of batch) {
        // Offset pages can repeat a row if an entry is added at the front
        // mid-load; the id is the identity, so a repeat is dropped rather
        // than counted twice in the stats or the export.
        if (row?.id) {
          if (seen.has(row.id)) continue
          seen.add(row.id)
        }
        rows.push(row)
        added += 1
      }
      if (batch.length < size) break
      if (added === 0 || page === MAX_ACCIDENT_PAGES - 1) { stalled = true; break }
    }
    if (!stalled && (expected === null || rows.length === expected)) return rows
    // Otherwise the pages and the count disagree: retry once from a clean
    // slate, in case the book changed underneath the first attempt.
  }
  throw new Error('The full accident book could not be loaded.')
}

// A report from someone with no account carries a typed name until a person
// matches it to a young person, so both shapes have to read as a name.
export function personName(row, unknownLabel = 'Unknown') {
  if (row?.child) return `${row.child.first_name || ''} ${row.child.last_name || ''}`.trim() || unknownLabel
  return row?.child_name || unknownLabel
}

// Case-insensitive, and every word typed has to appear somewhere in the
// entry, so "ada knee" finds Ada's knee without needing the exact phrase.
export function matchesSearch(row, query) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = [
    personName(row, ''),
    row?.child_name,
    row?.session?.title,
    row?.injury_type,
    row?.body_part,
    row?.what_happened,
  ].filter(Boolean).join(' ').toLowerCase()
  return words.every(w => haystack.includes(w))
}

export const isOutstanding = (row) => !row.parent_notified || !!row.follow_up_needed
export const isParentNotInformed = (row) => !row.parent_notified

// Filter chip first, then search on top of it: the two combine, so searching
// inside "Parent not informed" never quietly pulls finished entries back in.
export function filterAccidentRows(rows, filter, query) {
  const list = filter === 'outstanding' ? rows.filter(isOutstanding)
    : filter === 'hospital' ? rows.filter(r => r.sent_to_hospital)
      : filter === 'parent-not-informed' ? rows.filter(isParentNotInformed)
        : rows
  return list.filter(r => matchesSearch(r, query))
}

// What is unfinished first, then the most recent. Within that, a child who
// went to hospital and whose parent has not been told outranks a graze.
export function sortAccidentRows(rows) {
  const score = (r) => (r.parent_notified ? 0 : 2) + (r.follow_up_needed ? 1 : 0)
  return [...rows].sort((a, b) => {
    const d = score(b) - score(a)
    if (d) return d
    return new Date(b.occurred_at) - new Date(a.occurred_at)
  })
}

// ─── Dates, in Europe/London ─────────────────────────────────
// The organisations are in the UK and the database is UTC, so "today" and
// "this week" are London calendar days, not UTC ones. Comparing London
// calendar dates (rather than instants) also keeps the week boundary right
// across the clock changes without any offset arithmetic.

// The London calendar date of an instant, as a UTC-midnight timestamp so
// calendar dates can be compared and subtracted directly. Null if unusable.
function londonCalendarDay(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: LONDON, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(date).map(p => [p.type, p.value]))
  return Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))
}

const DAY_MS = 24 * 60 * 60 * 1000

// "This week" is the London week containing `now`, Monday to Sunday. An
// entry counts by the London date it occurred on, so one logged late on
// Sunday night BST is still Sunday's entry, not Monday's.
export function isThisWeek(row, now = new Date()) {
  const day = londonCalendarDay(row?.occurred_at)
  const today = londonCalendarDay(now)
  if (day === null || today === null) return false
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7
  const monday = today - sinceMonday * DAY_MS
  return day >= monday && day < monday + 7 * DAY_MS
}

export function accidentStats(rows, now = new Date()) {
  return {
    total: rows.length,
    parentNotInformed: rows.filter(isParentNotInformed).length,
    thisWeek: rows.filter(r => isThisWeek(r, now)).length,
  }
}

// YYYY-MM-DD in London, for the export filename: an export taken just after
// midnight BST must not be named for yesterday.
export function londonDateString(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: LONDON }).format(now)
}

export const accidentCsvFilename = (now = new Date()) => `accident-book-${londonDateString(now)}.csv`

// "2026-08-20 15:00" in London time -- unambiguous in a spreadsheet and
// sorts correctly as text, unlike the display format.
export function formatLondonDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: LONDON, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(p => [p.type, p.value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

// ─── CSV export ──────────────────────────────────────────────

export const ACCIDENT_CSV_COLUMNS = [
  'Date/time', 'Person', 'Session', 'What happened', 'Injury type', 'Body part',
  'First aid given', 'Treated by', 'Witnesses', 'Hospital/doctor',
  'Parent informed', 'Parent informed how', 'Parent informed when',
  'Follow-up needed', 'Follow-up notes', 'Logged at',
]

// Quote when the value contains a comma, quote or newline, doubling any
// quotes inside. A leading =, +, - or @ is prefixed with an apostrophe so a
// free-text "what happened" cannot turn into a spreadsheet formula when the
// file is opened in Excel.
export function csvEscape(value) {
  let text = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const yesNo = (v) => (v ? 'Yes' : 'No')

export function accidentCsvRow(row, unknownLabel = 'Unknown') {
  return [
    formatLondonDateTime(row.occurred_at),
    personName(row, unknownLabel),
    row.session?.title || '',
    row.what_happened || '',
    row.injury_type || '',
    row.body_part || '',
    row.first_aid_given || '',
    row.treated_by || '',
    row.witnesses || '',
    yesNo(row.sent_to_hospital),
    yesNo(row.parent_notified),
    // How and when only mean anything once a parent has actually been told;
    // a stray method on an untold entry would read as if they had.
    row.parent_notified ? (row.parent_notified_method || '') : '',
    row.parent_notified ? formatLondonDateTime(row.parent_notified_at) : '',
    yesNo(row.follow_up_needed),
    row.follow_up_notes || '',
    formatLondonDateTime(row.created_at),
  ]
}

export function buildAccidentCsv(rows, { unknownPerson = 'Unknown' } = {}) {
  const lines = [ACCIDENT_CSV_COLUMNS, ...rows.map(r => accidentCsvRow(r, unknownPerson))]
  return lines.map(line => line.map(csvEscape).join(',')).join('\r\n')
}
