import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PaperRegister from './PaperRegister'

const mockCalls = []
jest.mock('../../lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    storage: { from: () => ({
      list: () => Promise.resolve({ data: [{ name: 'paper-1.jpg' }], error: null }),
      upload: (path) => { mockCalls.push({ table: 'storage', op: 'upload', path }); return Promise.resolve({ error: null }) },
      createSignedUrls: paths => Promise.resolve({ data: paths.map(p => ({ path: p, signedUrl: 'blob:' + p })) }),
      createSignedUrl: p => Promise.resolve({ data: { signedUrl: 'blob:' + p } }),
    }) },
    from: table => {
      const q = { table, op: 'select', filters: [], payload: null }
      const api = {
        select: () => api, eq: (k, v) => { q.filters.push(['eq', k, v]); return api }, is: (k, v) => { q.filters.push(['is', k, v]); return api },
        in: (k, v) => { q.filters.push(['in', k, v]); return api }, or: v => { q.filters.push(['or', v]); return api },
        update: p => { q.op = 'update'; q.payload = p; return api }, insert: p => { q.op = 'insert'; q.payload = p; return api },
        maybeSingle: () => { mockCalls.push(q); return Promise.resolve({ data: { id: 's1', opened_at: q.payload?.opened_at }, error: null }) },
        then: (res, rej) => {
          mockCalls.push(q)
          const ids = (q.filters.find(f => f[0] === 'in') || [])[2] || []
          const data = q.op === 'update' ? ids.map(id => ({ id, ...q.payload })) : q.op === 'insert' ? [].concat(q.payload).map((r, i) => ({ id: 'new' + i, ...r })) : []
          return Promise.resolve({ data, error: null }).then(res, rej)
        },
      }
      return api
    },
  },
}))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => true }))

const session = { id: 's1', title: 'Friday club', session_date: '2026-12-04', start_time: '18:00:00', end_time: '20:30:00', opened_at: null, closed_at: null }
const rows = [
  { child: { id: 'c1', first_name: 'Ada', last_name: 'Lovelace' }, att: { id: 'a1', status: 'expected' } },
  { child: { id: 'c2', first_name: 'Ben', last_name: 'Okri' }, att: { id: 'a2', status: 'expected' } },
  { child: { id: 'c3', first_name: 'Cal', last_name: 'Ng' }, att: { id: 'a3', status: 'signed_in', signed_in_at: '2026-12-04T18:10:00Z' } },
]
const childList = [...rows.map(r => r.child), { id: 'c9', first_name: 'Dee', last_name: 'Walker' }]

beforeEach(() => { mockCalls.length = 0 })

test('mark everyone from the sheet, one absent, add someone, save in few requests', async () => {
  const onSaved = jest.fn()
  render(<PaperRegister session={session} orgId="o1" authUserId="u1" canStart rows={rows} childList={childList} onClose={() => {}} onSaved={onSaved} />)
  expect(await screen.findByRole('button', { name: /Open page 1 of the paper register/ })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Mark the other 2 in & out' }))
  fireEvent.click(within(screen.getByRole('group', { name: 'Ben Okri' })).getByRole('radio', { name: 'Absent' }))
  fireEvent.change(screen.getByPlaceholderText('Type their name'), { target: { value: 'dee' } })
  fireEvent.click(screen.getByRole('button', { name: /Dee Walker/ }))
  expect(screen.getByText('Not on the register — will be added')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Save 3' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  const ups = mockCalls.filter(c => c.table === 'attendance' && c.op === 'update')
  expect(ups).toHaveLength(2)
  expect(ups[0].payload).toMatchObject({ status: 'signed_out', signed_in_at: '2026-12-04T18:00:00.000Z', signed_out_at: '2026-12-04T20:30:00.000Z' })
  expect(ups[0].filters).toEqual(expect.arrayContaining([['in', 'id', ['a1']], ['eq', 'session_id', 's1'], ['eq', 'org_id', 'o1']]))
  expect(ups[1].payload.status).toBe('absent')
  const ins = mockCalls.find(c => c.table === 'attendance' && c.op === 'insert')
  expect(ins.payload).toEqual([expect.objectContaining({ child_id: 'c9', session_id: 's1', org_id: 'o1', status: 'signed_out' })])
  // Cal was already signed in and the sheet was left alone: not touched.
  expect(JSON.stringify(mockCalls)).not.toContain('"a3"')
  // The session start moves back to the first arrival on the sheet.
  const start = mockCalls.find(c => c.table === 'sessions')
  expect(start.payload.opened_at).toBe('2026-12-04T18:00:00.000Z')
  expect(mockCalls.some(c => c.table === 'attendance_corrections')).toBe(false)
  expect(onSaved.mock.calls[0][2]).toBe(3)
})

test('a missing time blocks saving and says why', () => {
  render(<PaperRegister session={session} orgId="o1" authUserId="u1" rows={rows} childList={childList} onClose={() => {}} />)
  const ada = screen.getByRole('group', { name: 'Ada Lovelace' })
  fireEvent.click(within(ada).getByRole('radio', { name: 'In & out' }))
  fireEvent.change(within(ada).getByLabelText('Ada Lovelace left'), { target: { value: '' } })
  expect(within(ada).getByRole('alert')).toHaveTextContent('Add the time they left.')
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('on a closed register every change is logged as a correction first', async () => {
  const onSaved = jest.fn()
  render(<PaperRegister session={{ ...session, closed_at: '2026-12-04T21:00:00Z', opened_at: '2026-12-04T18:00:00Z' }} orgId="o1" authUserId="u1" canStart rows={rows} childList={childList} onClose={() => {}} onSaved={onSaved} />)
  expect(screen.getByRole('note')).toHaveTextContent(/closed/)
  fireEvent.click(within(screen.getByRole('group', { name: 'Ada Lovelace' })).getByRole('radio', { name: 'Absent' }))
  fireEvent.click(screen.getByRole('button', { name: 'Save 1' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  const kinds = mockCalls.filter(c => c.table !== 'storage').map(c => `${c.table}:${c.op}`)
  expect(kinds.indexOf('attendance_corrections:insert')).toBeLessThan(kinds.indexOf('attendance:update'))
  expect(mockCalls.find(c => c.table === 'attendance_corrections').payload[0]).toMatchObject({ reason: 'Typed up from the paper register', previous_status: 'expected', new_status: 'absent' })
  expect(mockCalls.some(c => c.table === 'sessions')).toBe(false)
})
