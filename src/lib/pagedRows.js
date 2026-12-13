// Loading a whole table in ranged pages, with no silent subsetting.
//
// Several hub screens count or export from a full set of rows (the accident
// book, wellbeing checks). A plain .limit(300) silently subset any
// organisation past 300 rows, undercounting exactly the oldest entries.
// Rows are now read in ranged pages until a short page says there are no
// more, and the exact count the database reports alongside each page must
// match the rows collected. A mismatch (a row added or removed mid-load
// shifting the pages, or a server row cap below the page size) retries the
// whole load once and then fails outright: a partial set presented as
// complete is worse than an honest error with nothing shown.
//
// 500 stays under PostgREST's 1,000-row response cap, matching the paging
// already used for the HR directory. The caller must order by a stable,
// unique tiebreak (the timestamp, then id) or equal timestamps could repeat
// or skip a row across a page boundary, and must ask for { count: 'exact' }
// or there is nothing to check the pages against. Org scoping and RLS stay
// with the caller's query; this only pages what that query returns.
export const PAGED_ROWS_PAGE_SIZE = 500

const MAX_PAGES = 200 // 100,000 rows; a guard against a paging loop that never ends

export async function fetchAllRows(fetchPage, { pageSize = PAGED_ROWS_PAGE_SIZE, errorMessage = 'The full list could not be loaded.' } = {}) {
  const size = Math.max(1, Math.floor(pageSize) || PAGED_ROWS_PAGE_SIZE)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const rows = []
    const seen = new Set()
    let expected = null
    let stalled = false
    for (let page = 0; page < MAX_PAGES; page += 1) {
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
        // than counted twice.
        if (row?.id) {
          if (seen.has(row.id)) continue
          seen.add(row.id)
        }
        rows.push(row)
        added += 1
      }
      if (batch.length < size) break
      if (added === 0 || page === MAX_PAGES - 1) { stalled = true; break }
    }
    if (!stalled && (expected === null || rows.length === expected)) return rows
    // Otherwise the pages and the count disagree: retry once from a clean
    // slate, in case the table changed underneath the first attempt.
  }
  throw new Error(errorMessage)
}
