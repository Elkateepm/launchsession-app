import { supabase } from './supabase'
import { loadSessionReport, reportSessionPage, SESSION_PAGE_SIZE } from './sessionReportData'

jest.mock('./supabase', () => ({ supabase: { from: jest.fn() } }))
jest.mock('./headcount', () => ({ loadHeadcount: jest.fn(async () => null) }))

const match = { id: 's1', session_date: '2020-03-18', title: 'Art' }

function database(results) {
  const reads = {}
  supabase.from.mockImplementation(table => {
    const query = { data: [], ...results[table] }
    for (const method of ['eq', 'select', 'order', 'ilike', 'lte', 'range', 'single', 'maybeSingle', 'in']) {
      query[method] = jest.fn(() => query)
    }
    reads[table] = query
    return query
  })
  return reads
}

test('searches the organisation and chosen day, escapes wildcards, paginates and skips cancelled sessions', async () => {
  const cancelled = { ...match, status: 'cancelled' }
  const reads = database({ sessions: { data: [match, ...Array(SESSION_PAGE_SIZE).fill(cancelled)] } })
  const page = await reportSessionPage('org', { search: 'Art_5%', date: match.session_date, offset: 50 })
  expect(reads.sessions.eq).toHaveBeenCalledWith('org_id', 'org')
  expect(reads.sessions.eq).toHaveBeenCalledWith('session_date', match.session_date)
  expect(reads.sessions.ilike).toHaveBeenCalledWith('title', '%Art\\_5\\%%')
  expect(reads.sessions.range).toHaveBeenCalledWith(50, 100)
  expect(page).toEqual({ rows: [match], more: true })
})

test('scopes reads by organisation and session, and marks failed optional reads', async () => {
  const reads = database({
    sessions: { data: match },
    form_submissions: { data: [{ session_id: 's1', form_id: 'q' }] },
    org_forms: { error: new Error('unavailable') },
    session_reflections: { error: new Error('unavailable') },
  })
  const result = await loadSessionReport('org', 's1')
  Object.values(reads).forEach(query => expect(query.eq).toHaveBeenCalledWith('org_id', 'org'))
  expect(reads.sessions.eq).toHaveBeenCalledWith('id', 's1')
  for (const table of ['form_submissions', 'session_reflections', 'attendance', 'session_follow_up_actions']) {
    expect(reads[table].eq).toHaveBeenCalledWith('session_id', 's1')
  }
  expect(reads.org_forms.in).toHaveBeenCalledWith('id', ['q'])
  expect(result).toMatchObject({ feedbackUnavailable: true, reflectionUnavailable: true, forms: [] })
})
