import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { supabase } from '../../lib/supabase'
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
    rpc: jest.fn(),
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

beforeEach(() => {
  mockCalls.length = 0
  supabase.rpc.mockReset().mockImplementation(async (_, args) => ({ data: { rows: args.p_entries, session, people: [] } }))
})

test('mark everyone from the sheet, one absent, add someone, save in few requests', async () => {
  const onSaved = jest.fn()
  render(<PaperRegister session={session} orgId="o1" authUserId="u1" canStart rows={rows} childList={childList} onClose={() => {}} onSaved={onSaved} />)
  expect(await screen.findByRole('button', { name: /Open page 1 of the paper register/ })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Mark remaining attended' }))
  fireEvent.click(within(screen.getByRole('group', { name: 'Ben Okri' })).getByRole('radio', { name: 'Absent' }))
  fireEvent.change(screen.getByPlaceholderText('Search or choose a name'), { target: { value: 'dee' } })
  fireEvent.click(screen.getByRole('button', { name: /Dee Walker/ }))
  expect(screen.getByText('Added from the directory')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Save 3' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(supabase.rpc).toHaveBeenCalledTimes(1)
  expect(supabase.rpc).toHaveBeenCalledWith('save_paper_register', {
    p_org: 'o1', p_session: 's1', p_date: '2026-12-04', p_closed: false,
    p_entries: expect.arrayContaining([
      expect.objectContaining({ child_id: 'c1', status: 'signed_out', arrived: '2026-12-04T18:00:00.000Z', departed: '2026-12-04T20:30:00.000Z' }),
      expect.objectContaining({ child_id: 'c2', status: 'absent', arrived: null, departed: null }),
      expect.objectContaining({ child_id: 'c9', attendance_id: null, status: 'signed_out' }),
    ]),
  })
  expect(supabase.rpc.mock.calls[0][1].p_entries).toHaveLength(3)
  expect(onSaved.mock.calls[0][2]).toBe(3)
})

test('a missing time blocks saving and says why', () => {
  render(<PaperRegister session={session} orgId="o1" authUserId="u1" rows={rows} childList={childList} onClose={() => {}} />)
  const ada = screen.getByRole('group', { name: 'Ada Lovelace' })
  fireEvent.click(within(ada).getByRole('radio', { name: 'Attended' }))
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
  expect(supabase.rpc.mock.calls[0][1]).toMatchObject({ p_closed: true, p_entries: [{ previous_status: 'expected', status: 'absent' }] })
})

test('an empty sheet accepts a new walk-in with edited historical times and keeps the draft on conflict', async () => {
  const onSaved = jest.fn()
  supabase.rpc.mockResolvedValueOnce({ error: { code: '40001' } })
  render(<PaperRegister session={session} orgId="o1" rows={[]} childList={childList} onClose={() => {}} onSaved={onSaved} />)
  const input = screen.getByPlaceholderText('Search or choose a name')
  fireEvent.focus(input)
  expect(screen.getByRole('button', { name: /Ada Lovelace/ })).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'Jo Bell' } })
  fireEvent.click(screen.getByRole('button', { name: /New walk-in/ }))
  fireEvent.change(screen.getByLabelText('Jo Bell arrived'), { target: { value: '18:22' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save 1' }))
  expect(await screen.findByText(/changed on another device/)).toBeInTheDocument()
  expect(screen.getByLabelText('Jo Bell arrived')).toHaveValue('18:22')
  expect(supabase.rpc.mock.calls[0][1].p_entries[0]).toMatchObject({ first_name: 'Jo', last_name: 'Bell', arrived: '2026-12-04T18:22:00.000Z' })
  expect(onSaved).not.toHaveBeenCalled()
})

test('polling cannot silently turn a new live mark into a paper edit', () => {
  const props = { session, orgId: 'o1', childList, onClose: () => {} }
  const { rerender } = render(<PaperRegister {...props} rows={rows} />)
  fireEvent.click(screen.getByRole('button', { name: 'Mark remaining absent' }))
  rerender(<PaperRegister {...props} rows={rows.map(r => ({ ...r, att: { ...r.att, status: 'signed_in' } }))} />)
  fireEvent.click(screen.getByRole('button', { name: 'Save 2' }))
  expect(supabase.rpc.mock.calls[0][1].p_entries.map(e => e.previous_status)).toEqual(['expected', 'expected'])
})
