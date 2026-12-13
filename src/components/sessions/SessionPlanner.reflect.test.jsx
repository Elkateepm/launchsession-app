import React from 'react'
import { render, screen } from '@testing-library/react'
import SessionPlanner from './SessionPlanner'
import { supabase } from '../../lib/supabase'

jest.mock('../../lib/supabase', () => ({ supabase: {
  auth: { getSession: jest.fn(), getUser: jest.fn(), onAuthStateChange: jest.fn() },
  from: jest.fn(), storage: { from: jest.fn() }, rpc: jest.fn(),
} }))
jest.mock('../../hooks/useOrgSettings', () => ({ useOrgSettings: () => ({ groups: [], refetch: jest.fn() }) }))
jest.mock('../shared/SignedImg', () => () => null)
jest.mock('./ReflectionModal', () => ({ session }) => <div>Reflecting on {session.title}</div>)

const org = { id: 'o1', name: 'Example organisation' }
const past = [
  { id: 'a', org_id: 'o1', title: 'Monday club', session_date: '2026-11-30', start_time: '16:00:00', end_time: '18:00:00', status: 'scheduled' },
  { id: 'b', org_id: 'o1', title: 'Friday club', session_date: '2026-12-04', start_time: '16:00:00', end_time: '18:00:00', status: 'scheduled' },
]

beforeEach(() => {
  sessionStorage.clear()
  supabase.from.mockImplementation(table => {
    const result = { data: table === 'sessions' ? past : [], error: null }
    const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) }
    for (const method of ['select', 'eq', 'in', 'gte', 'lte', 'order', 'range', 'limit', 'not', 'is', 'single', 'maybeSingle']) query[method] = jest.fn(() => query)
    return query
  })
})

test('a reflection link opens that reflection, and a second link opens the next one', async () => {
  for (const role of ['admin', 'staff']) {
    const { rerender, unmount } = render(<SessionPlanner org={org} onNavigate={() => {}} userRole={role} initialReflectSessionId="a" />)
    expect(await screen.findByText('Reflecting on Monday club')).toBeInTheDocument()
    rerender(<SessionPlanner org={org} onNavigate={() => {}} userRole={role} initialReflectSessionId="b" />)
    expect(await screen.findByText('Reflecting on Friday club')).toBeInTheDocument()
    unmount()
  }
})
