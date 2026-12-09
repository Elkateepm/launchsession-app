import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import PastSessionRegister from './PastSessionRegister'

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), storage: { from: () => ({ list: async () => ({ data: [] }) }) } } }))
jest.mock('../../lib/storageUrl', () => ({ signMany: async () => [] }))
jest.mock('../../hooks/useIsMobile', () => ({ useIsMobile: () => true }))
jest.mock('../shared/SignedImg', () => () => null)
jest.mock('./AttendanceCorrectionModal', () => () => null)

const child = (id, first, extra = {}) => ({ id, first_name: first, last_name: 'Example', group_name: null, ...extra })
const session = { id: 's1', title: 'Thursday club', session_date: '2026-10-08', start_time: '10:00:00', end_time: '12:00:00', closed_at: '2026-10-08T12:05:00Z' }

function renderClosed(grouped) {
  const rows = [...grouped.expected, ...grouped.signed_in, ...grouped.absent, ...grouped.signed_out]
  render(<PastSessionRegister session={session} org={{ id: 'o1', name: 'Club' }} grouped={grouped} rows={rows} staffRows={[]} peopleProfiles={{}}
    notes={[]} auditLog={[]} userRole="staff" authUserId="u1" groupLabel={g => g || 'Ungrouped'} safeguardingCount={0}
    onClose={() => {}} onOpenNotes={() => {}} onOpenChild={() => {}} onReload={() => {}} />)
}

test('a closed register opens on the people who came, not an empty Expected tab', () => {
  renderClosed({ expected: [], signed_in: [{ child: child('a', 'Amara', { allergies: 'Nuts' }), att: { status: 'signed_in' } }], absent: [], signed_out: [] })
  expect(screen.getByText('Amara Example')).toBeInTheDocument()
  expect(screen.queryByText(/Nobody in this list/)).not.toBeInTheDocument()
})

test('it still opens on Expected when someone was never resolved', () => {
  renderClosed({ expected: [{ child: child('b', 'Ben'), att: null }], signed_in: [{ child: child('a', 'Amara'), att: { status: 'signed_in' } }], absent: [], signed_out: [] })
  expect(screen.getByText('Ben Example')).toBeInTheDocument()
  expect(screen.queryByText('Amara Example')).not.toBeInTheDocument()
})

test('someone never signed out shows as that, not as a second count of "Attended"', () => {
  renderClosed({
    expected: [],
    signed_in: [{ child: child('a', 'Amara', { allergies: 'Peanuts' }), att: { status: 'signed_in', signed_in_at: '2026-10-08T09:05:00Z' } }],
    absent: [],
    signed_out: [{ child: child('b', 'Ben'), att: { status: 'signed_out', signed_in_at: '2026-10-08T09:00:00Z', signed_out_at: '2026-10-08T11:00:00Z' } }],
  })
  expect(screen.getByRole('button', { name: /Not signed out 1/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Attended/ })).not.toBeInTheDocument()
  expect(screen.getByText(/^Signed in at .* · Not signed out$/)).toBeInTheDocument()
  // The allergy itself, not just that there is one.
  expect(screen.getByLabelText('Allergy: Peanuts')).toHaveTextContent('Peanuts')
})

function renderWithReflection(extra) {
  const grouped = { expected: [], signed_in: [], absent: [], signed_out: [{ child: child('a', 'Amara'), att: { status: 'signed_out' } }] }
  return render(<PastSessionRegister session={session} org={{ id: 'o1', name: 'Club' }} grouped={grouped} rows={grouped.signed_out} staffRows={[]} peopleProfiles={{}}
    notes={[]} auditLog={[]} userRole="staff" authUserId="u1" groupLabel={g => g || 'Ungrouped'} safeguardingCount={0}
    onClose={() => {}} onOpenNotes={() => {}} onOpenChild={() => {}} onReload={() => {}} {...extra} />)
}

test('a closed register asks for a reflection, as the dark register did after closing', () => {
  const onReflect = jest.fn()
  renderWithReflection({ onReflect })
  fireEvent.click(screen.getByRole('button', { name: /Add reflection/ }))
  expect(onReflect).toHaveBeenCalled()
})

test('once one is written it offers to show it instead', () => {
  renderWithReflection({ onReflect: () => {}, hasReflection: true })
  expect(screen.getByRole('button', { name: /View reflection/ })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Add reflection/ })).not.toBeInTheDocument()
})

test('no reflection button where there is nowhere to write one', () => {
  renderWithReflection({})
  expect(screen.queryByRole('button', { name: /reflection/i })).not.toBeInTheDocument()
})

test('staff can type a closed sheet without reopening, including people missing from the roster', () => {
  renderWithReflection({ childList: [child('b', 'Ben')] })
  fireEvent.click(screen.getByRole('button', { name: /Enter from paper/ }))
  expect(screen.getByRole('note')).toHaveTextContent('correction')
  fireEvent.focus(screen.getByPlaceholderText('Search or choose a name'))
  expect(screen.getByRole('button', { name: /Ben Example/ })).toBeInTheDocument()
})

test('volunteers cannot change a closed sheet', () => {
  renderWithReflection({ userRole: 'volunteer' })
  expect(screen.queryByRole('button', { name: /Enter from paper/ })).not.toBeInTheDocument()
})

// ── Closed automatically at midnight ────────────────────────────────────────

test('a register that closed itself says so, keeps the marks, and staff can mark it checked', async () => {
  const { supabase } = require('../../lib/supabase')
  const q = { update: jest.fn(() => q), eq: jest.fn(() => q), then: r => Promise.resolve({ error: null }).then(r) }
  supabase.from.mockReturnValue(q)
  const onReload = jest.fn()
  const auto = { ...session, closed_at: '2026-12-10T00:10:00Z', closed_by: null, auto_closed_at: '2026-12-10T00:10:00Z', auto_close_onsite: 1, auto_close_unmarked: 1 }
  const grouped = { expected: [{ child: child('b', 'Ben'), att: null }], signed_in: [{ child: child('a', 'Amara'), att: { status: 'signed_in' } }], absent: [], signed_out: [] }
  render(<PastSessionRegister session={auto} org={{ id: 'o1', name: 'Club' }} grouped={grouped} rows={[...grouped.expected, ...grouped.signed_in]} staffRows={[]} peopleProfiles={{}}
    notes={[]} auditLog={[]} userRole="staff" authUserId="u1" groupLabel={g => g || 'Ungrouped'} safeguardingCount={0}
    onClose={() => {}} onOpenNotes={() => {}} onOpenChild={() => {}} onReload={onReload} />)
  expect(screen.getByText(/Closed automatically .* by LaunchSession/)).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Closed automatically at midnight')
  expect(screen.getByRole('alert')).toHaveTextContent('Nobody was signed out or marked absent for you')
  expect(screen.getByRole('alert')).toHaveTextContent('It still has 1 person not signed out and 1 person not marked')
  fireEvent.click(screen.getByRole('button', { name: 'Mark as checked' }))
  await screen.findByRole('button', { name: 'Mark as checked' })
  await new Promise(r => setTimeout(r, 0))
  expect(supabase.from).toHaveBeenCalledWith('sessions')
  expect(q.update).toHaveBeenCalledWith(expect.objectContaining({ auto_close_reviewed_by: 'u1' }))
  expect(q.eq).toHaveBeenCalledWith('org_id', 'o1')
  expect(onReload).toHaveBeenCalled()
})

test('a volunteer sees the notice but cannot mark it checked', () => {
  const auto = { ...session, auto_closed_at: '2026-12-10T00:10:00Z', auto_close_onsite: 1, auto_close_unmarked: 0 }
  const grouped = { expected: [], signed_in: [{ child: child('a', 'Amara'), att: { status: 'signed_in' } }], absent: [], signed_out: [] }
  render(<PastSessionRegister session={auto} org={{ id: 'o1', name: 'Club' }} grouped={grouped} rows={grouped.signed_in} staffRows={[]} peopleProfiles={{}}
    notes={[]} auditLog={[]} userRole="volunteer" authUserId="u2" groupLabel={g => g || 'Ungrouped'} safeguardingCount={0}
    onClose={() => {}} onOpenNotes={() => {}} onOpenChild={() => {}} onReload={() => {}} />)
  expect(screen.getByRole('alert')).toHaveTextContent('1 person not signed out')
  expect(screen.queryByRole('button', { name: 'Mark as checked' })).not.toBeInTheDocument()
})
