import { fetchAllRows, PAGED_ROWS_PAGE_SIZE } from './pagedRows'

describe('loading a whole table (pagination)', () => {
  const makeRows = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }))
  const pager = (all, calls) => (from, to) => {
    if (calls) calls.push([from, to])
    return Promise.resolve({ data: all.slice(from, to + 1), error: null, count: all.length })
  }

  it('pages past the old 300 cap and past one full page', async () => {
    const all = makeRows(1201)
    const calls = []
    const loaded = await fetchAllRows(pager(all, calls))
    expect(loaded).toHaveLength(1201)
    expect(loaded[1200].id).toBe('r1200')
    expect(calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
    expect(PAGED_ROWS_PAGE_SIZE).toBe(500)
  })

  it('handles a table that is an exact multiple of the page size', async () => {
    const all = makeRows(1000)
    const calls = []
    const loaded = await fetchAllRows(pager(all, calls))
    expect(loaded).toHaveLength(1000)
    // The third, empty page is what proves there is nothing more.
    expect(calls).toEqual([[0, 499], [500, 999], [1000, 1499]])
  })

  it('loads an empty table in one page', async () => {
    await expect(fetchAllRows(pager([]))).resolves.toEqual([])
  })

  it('fails rather than returning a partial set when a later page errors', async () => {
    const all = makeRows(700)
    const fetchPage = (from, to) => (from === 0
      ? Promise.resolve({ data: all.slice(from, to + 1), error: null, count: all.length })
      : Promise.resolve({ data: null, error: new Error('connection dropped'), count: null }))
    await expect(fetchAllRows(fetchPage)).rejects.toThrow('connection dropped')
  })

  it('retries once when the count disagrees with the pages, then succeeds', async () => {
    const all = makeRows(10)
    let attempt = 0
    const fetchPage = (from, to) => {
      if (from === 0) attempt += 1
      // First attempt: the table changed mid-load, so the count is ahead of
      // the rows the pages can produce.
      const count = attempt === 1 ? 11 : all.length
      return Promise.resolve({ data: all.slice(from, to + 1), error: null, count })
    }
    const loaded = await fetchAllRows(fetchPage, { pageSize: 5 })
    expect(loaded).toHaveLength(10)
    expect(attempt).toBe(2)
  })

  it('fails outright when the count still disagrees after the retry', async () => {
    // A server row cap below the page size looks like this: short pages,
    // but the exact count says rows are missing. Never subset silently.
    const all = makeRows(10)
    const fetchPage = (from, to) => Promise.resolve({
      data: all.slice(from, Math.min(to + 1, from + 3)), error: null, count: 351,
    })
    await expect(fetchAllRows(fetchPage, { errorMessage: 'The full list could not be loaded.' }))
      .rejects.toThrow('The full list could not be loaded.')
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
    const loaded = await fetchAllRows(fetchPage, { pageSize: 5 })
    expect(loaded.map(r => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
  })
})
