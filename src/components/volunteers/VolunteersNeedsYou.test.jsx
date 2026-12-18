import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import VolunteersNeedsYou from './VolunteersNeedsYou'
import VolunteersCoverage, { coverLook } from './VolunteersCoverage'
import { sessionCover } from './volunteerAttention'

jest.mock('../../lib/today', () => ({ todayInLondon: () => '2026-12-18' }))

const item = (key, tone, extra = {}) => ({ key, tone, icon: '⚠️', title: `Title ${key}`, detail: `Detail ${key}`, action: `Do ${key}`, go: { view: key }, ...extra })

describe('VolunteersNeedsYou', () => {
  test('an empty list says so', () => {
    render(<VolunteersNeedsYou items={[]} />)
    expect(screen.getByText("You're all caught up.")).toBeInTheDocument()
  })

  test('each item calls onGo with where it is fixed', () => {
    const onGo = jest.fn()
    render(<VolunteersNeedsYou items={[item('a', 'urgent'), item('b', 'info')]} onGo={onGo} />)
    expect(screen.getByText('1 to sort today, 1 more after that')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Do b' }))
    expect(onGo).toHaveBeenCalledWith({ view: 'b' }, expect.objectContaining({ key: 'b' }))
  })

  test('long lists fold, and open with Show more', () => {
    const items = Array.from({ length: 8 }, (_, i) => item(`k${i}`, 'soon'))
    render(<VolunteersNeedsYou items={items} limit={6} />)
    expect(screen.queryByTestId('todo-k7')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show 2 more' }))
    expect(screen.getByTestId('todo-k7')).toBeInTheDocument()
  })
})

describe('VolunteersCoverage', () => {
  const sessions = [
    { id: 'a', title: 'Friday Youth Night', session_date: '2026-12-18', start_time: '17:30:00' },
    { id: 'b', title: 'Saturday Club', session_date: '2026-12-19', start_time: '10:00:00', volunteer_limit: 2 },
    { id: 'c', title: 'Cancelled', session_date: '2026-12-19', cancelled_at: '2026-12-10' },
  ]
  // The admin leads Friday; one volunteer is on Saturday.
  const staff = [{ session_id: 'a', user_id: 'admin', role: 'support' }, { session_id: 'b', volunteer_id: 'v1', role: 'volunteer' }]

  test('no made-up target, staff do not count, cancelled sessions hidden', () => {
    const onSetTarget = jest.fn()
    const onAdd = jest.fn()
    render(<VolunteersCoverage sessions={sessions} sessionStaff={staff} volunteers={[{ id: 'v1', full_name: 'Sam' }, { id: 'v2', full_name: 'Kim Lee' }]} onSetTarget={onSetTarget} onAddVolunteers={onAdd} />)
    expect(screen.getByTestId('cover-a')).toHaveTextContent('No target set')
    expect(screen.getByTestId('cover-a')).not.toHaveTextContent('Needs')
    expect(screen.getByTestId('cover-b')).toHaveTextContent('Needs 1 more')
    expect(screen.getByTestId('cover-b')).toHaveTextContent('1 of 2')
    expect(screen.getByTestId('cover-b')).toHaveTextContent('Could help: Kim')
    expect(screen.queryByTestId('cover-c')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Set a target' })[0])
    expect(onSetTarget).toHaveBeenCalledWith(sessions[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Add volunteers' })[1])
    expect(onAdd).toHaveBeenCalledWith(sessions[1])
  })

  test('coverLook', () => {
    expect(coverLook(sessionCover({ id: 'x', volunteer_limit: 2 }, [])).label).toBe('Needs 2')
    expect(coverLook(sessionCover({ id: 'x', volunteer_limit: 1 }, [{ session_id: 'x', volunteer_id: 'v' }])).label).toBe('Covered')
    expect(coverLook(sessionCover({ id: 'x' }, [{ session_id: 'x', volunteer_id: 'v' }])).label).toBe('1 booked')
  })
})

describe('NewApplicationSpotlight', () => {
  const { default: NewApplicationSpotlight } = jest.requireActual('./NewApplicationSpotlight')
  const { reviewApplication } = jest.requireActual('./applicationReview')
  const mk = (id, extra) => {
    const app = { id, first_name: id === 'a' ? 'Rosa' : 'Ali', last_name: 'Test', email: `${id}@x.org`, submitted_at: '2026-12-18T10:00:00Z', ...extra }
    return { app, review: reviewApplication(app, { today: '2026-12-18', now: new Date('2026-12-18T12:00:00Z') }) }
  }

  test('nothing waiting shows nothing', () => {
    const { container } = render(<NewApplicationSpotlight items={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  test('the newest is open with its verdict and buttons; a decline asks first', () => {
    const onApprove = jest.fn(); const onOpen = jest.fn(); const onDecline = jest.fn()
    const items = [mk('a', { dbs_number: '1' }), mk('b')]
    render(<NewApplicationSpotlight items={items} unseen={new Set(['a'])} onApprove={onApprove} onOpen={onOpen} onDecline={onDecline} />)
    expect(screen.getByText('2 volunteer applications · 1 new')).toBeInTheDocument()
    expect(screen.getByTestId('new-pill')).toBeInTheDocument()
    expect(screen.getAllByTestId('application-verdict')[0]).toHaveAttribute('data-verdict', 'ready')
    fireEvent.click(screen.getByRole('button', { name: /Approve & invite Rosa/ }))
    expect(onApprove).toHaveBeenCalledWith(items[0].app)
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(onDecline).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, decline' }))
    expect(onDecline).toHaveBeenCalledWith(items[0].app)
    fireEvent.click(screen.getByTestId('waiting-b'))
    expect(onOpen).toHaveBeenCalledWith(items[1].app)
  })

  test('no email: approve is disabled', () => {
    render(<NewApplicationSpotlight items={[mk('a', { email: '' })]} />)
    expect(screen.getByRole('button', { name: /Approve & invite/ })).toBeDisabled()
  })

  test('add to directory sends nothing; inviting is the second choice', async () => {
    const onAccept = jest.fn().mockResolvedValue(true); const onApprove = jest.fn()
    const items = [mk('a', { dbs_number: '1' })]
    render(<NewApplicationSpotlight items={items} onAccept={onAccept} onApprove={onApprove} />)
    fireEvent.click(screen.getByRole('button', { name: /Add to directory/ }))
    expect(onAccept).toHaveBeenCalledWith(items[0].app)
    expect(onApprove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Add & invite Rosa/ }))
    expect(onApprove).toHaveBeenCalledWith(items[0].app)
  })

  test('no email: can still be added to the directory, not invited', () => {
    render(<NewApplicationSpotlight items={[mk('a', { email: '' })]} onAccept={jest.fn()} />)
    expect(screen.getByRole('button', { name: /Add to directory/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /Add & invite/ })).toBeDisabled()
  })
})
