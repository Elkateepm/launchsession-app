import { projectPhase, buildProjectStats, statsFor, progressOf, relativeDays, arrangeProjects, togetherSoFar, unplannedHoliday, projectTodayState, nextSession, currentSummary } from './projectsModel'

const today = '2026-11-26'
const P = (id, start, end, extra = {}) => ({ id, name: id, start_date: start, end_date: end, ...extra })

test('a project is live, upcoming, finished, undated or cancelled', () => {
  expect(projectPhase(P('a', '2026-11-20', '2026-11-30'), today)).toBe('live')
  expect(projectPhase(P('b', '2026-12-21', '2027-01-01'), today)).toBe('upcoming')
  expect(projectPhase(P('c', '2026-10-26', '2026-10-30'), today)).toBe('finished')
  expect(projectPhase(P('d', null, null), today)).toBe('unscheduled')
  expect(projectPhase(P('e', '2026-12-21', '2027-01-01', { status: 'cancelled' }), today)).toBe('cancelled')
})

test('counts days, people, check-ins and trips from sessions and registers, skipping cancelled days', () => {
  const sessions = [
    { id: 's1', project_id: 'a', session_date: '2026-11-24', title: 'Day 1' },
    { id: 's2', project_id: 'a', session_date: '2026-11-25', title: 'Trip', session_type: 'trip' },
    { id: 's3', project_id: 'a', session_date: '2026-11-26', title: 'Day 3' },
    { id: 's4', project_id: 'a', session_date: '2026-11-27', title: 'Off', cancelled_at: '2026-11-20T10:00:00Z' },
  ]
  const attendance = [
    { session_id: 's1', child_id: 'k1', status: 'signed_out' },
    { session_id: 's1', child_id: 'k2', status: 'absent' },
    { session_id: 's2', child_id: 'k1', status: 'signed_in' },
    { session_id: 's2', child_id: 'k3', status: 'signed_out' },
  ]
  const st = statsFor(buildProjectStats(sessions, attendance), 'a')
  expect(st.dates).toEqual(['2026-11-24', '2026-11-25', '2026-11-26'])
  expect(st.attended.size).toBe(2)
  expect(st.checkIns).toBe(3)
  expect(st.trips).toBe(1)
  expect(progressOf(st, today)).toEqual({ done: 2, isToday: true, total: 3, dayNumber: 3 })
  expect(statsFor(new Map(), 'nope').dates).toEqual([])
})

test('spotlights what is on now, then what is next, then what just finished', () => {
  const live = P('live', '2026-11-20', '2026-11-30')
  const soon = P('soon', '2026-12-21', '2027-01-01')
  const later = P('later', '2027-02-15', '2027-02-19')
  const done = P('done', '2026-10-26', '2026-10-30')
  const older = P('older', '2026-07-22', '2026-08-28')
  const r = arrangeProjects([older, later, done, soon, live], today)
  expect(r.spotlight).toBe(live)
  expect(r.sections.map(s => [s.key, s.list.map(p => p.id)])).toEqual([
    ['upcoming', ['soon', 'later']],
    ['finished', ['done', 'older']],
  ])
  expect(arrangeProjects([later, soon], today).spotlight).toBe(soon)
  expect(arrangeProjects([older, done], today).spotlight).toBe(done)
  expect(arrangeProjects([], today)).toEqual({ spotlight: null, sections: [] })
})

test('adds up what has been delivered, not what is still to come', () => {
  const stats = buildProjectStats(
    [{ id: 's1', project_id: 'a', session_date: '2026-11-24', session_type: 'trip' }, { id: 's2', project_id: 'a', session_date: '2026-12-01', session_type: 'trip' }],
    [{ session_id: 's1', child_id: 'k1', status: 'signed_out' }],
  )
  expect(togetherSoFar([P('a', '2026-11-24', '2026-12-01')], stats, today)).toEqual({ children: 1, checkIns: 1, days: 1, trips: 1, delivered: 1 })
})

test('offers the first school holiday no project covers yet', () => {
  const hols = [{ key: 'x', start_date: '2026-12-21', end_date: '2027-01-01' }, { key: 'y', start_date: '2027-02-15', end_date: '2027-02-19' }]
  expect(unplannedHoliday(hols, [])).toBe(hols[0])
  expect(unplannedHoliday(hols, [P('a', '2026-12-22', '2026-12-24')])).toBe(hols[1])
  expect(unplannedHoliday(hols, [P('a', '2026-12-22', '2026-12-24', { status: 'cancelled' })])).toBe(hols[0])
})

test('says when in words', () => {
  expect(relativeDays(0)).toBe('today')
  expect(relativeDays(1)).toBe('tomorrow')
  expect(relativeDays(5)).toBe('in 5 days')
  expect(relativeDays(25)).toBe('in 4 weeks')
  expect(relativeDays(-3)).toBe('3 days ago')
})

test('inside its dates is not live: live now, on today, or between sessions', () => {
  const at10 = new Date('2026-11-26T10:00:00Z') // 10:00 in London (GMT)
  const stats = buildProjectStats([
    { id: 'r1', project_id: 'running', session_date: '2026-11-26', start_time: '09:00:00', end_time: '11:00:00' },
    { id: 't1', project_id: 'tonight', session_date: '2026-11-26', start_time: '18:00:00', end_time: '20:00:00' },
    { id: 'd1', project_id: 'done-today', session_date: '2026-11-26', start_time: '07:30:00', end_time: '08:30:00', closed_at: '2026-11-26T08:31:00Z' },
    { id: 'w1', project_id: 'weekly', session_date: '2026-11-24', start_time: '18:00:00', end_time: '20:00:00' },
    { id: 'w2', project_id: 'weekly', session_date: '2026-12-01', start_time: '18:00:00', end_time: '20:00:00' },
    { id: 'x1', project_id: 'weekly', session_date: '2026-11-26', start_time: '09:00:00', end_time: '11:00:00', status: 'draft' },
    { id: 'm1', project_id: 'residential', session_date: '2026-11-25', end_date: '2026-11-27', session_type: 'residential', start_time: '09:00:00', end_time: '17:00:00' },
  ], [])
  expect(projectTodayState(statsFor(stats, 'running'), today, at10)).toBe('live-now')
  expect(projectTodayState(statsFor(stats, 'tonight'), today, at10)).toBe('on-today')
  expect(projectTodayState(statsFor(stats, 'done-today'), today, at10)).toBe('on-today')
  // A draft session today does not make the project on today.
  expect(projectTodayState(statsFor(stats, 'weekly'), today, at10)).toBe('in-progress')
  expect(projectTodayState(statsFor(stats, 'residential'), today, at10)).toBe('live-now')
  expect(nextSession(statsFor(stats, 'weekly'), today).id).toBe('w2')
  expect(nextSession(statsFor(stats, 'running'), today)).toBeNull()
})

test('in-progress ordering puts what is on today first, and the spotlight follows', () => {
  const at10 = new Date('2026-11-26T10:00:00Z')
  const weekly = P('weekly', '2026-03-08', '2027-02-17')
  const tonight = P('tonight', '2026-11-20', '2026-11-30')
  const running = P('running', '2026-11-25', '2026-11-27')
  const stats = buildProjectStats([
    { id: 'w1', project_id: 'weekly', session_date: '2026-12-09' },
    { id: 't1', project_id: 'tonight', session_date: '2026-11-26', start_time: '18:00:00', end_time: '20:00:00' },
    { id: 'r1', project_id: 'running', session_date: '2026-11-26', start_time: '09:00:00', end_time: '11:00:00' },
  ], [])
  const r = arrangeProjects([weekly, tonight, running], today, stats, at10)
  expect(r.spotlight).toBe(running)
  expect(r.sections).toEqual([{ key: 'live', title: 'In progress', list: [tonight, weekly] }])
})

test('the current summary says what is on now, on today, or next up', () => {
  const at10 = new Date('2026-11-26T10:00:00Z')
  const weekly = P('weekly', '2026-03-08', '2027-02-17')
  const tonight = P('tonight', '2026-11-20', '2026-11-30')
  const running = P('running', '2026-11-25', '2026-11-27')
  const stats = buildProjectStats([
    { id: 'w1', project_id: 'weekly', session_date: '2026-12-08', start_time: '19:00:00' },
    { id: 'w2', project_id: 'weekly', session_date: '2026-12-01', start_time: '16:00:00' },
    { id: 't1', project_id: 'tonight', session_date: '2026-11-26', start_time: '18:00:00', end_time: '20:00:00' },
    { id: 'r1', project_id: 'running', session_date: '2026-11-26', start_time: '09:00:00', end_time: '11:00:00' },
  ], [])
  const live = currentSummary([weekly, tonight, running], stats, today, at10)
  expect(live.kind).toBe('live-now')
  expect(live.items.map(x => x.project.id)).toEqual(['running'])
  const onToday = currentSummary([weekly, tonight], stats, today, at10)
  expect(onToday.kind).toBe('on-today')
  expect(onToday.items[0].session.id).toBe('t1')
  const next = currentSummary([weekly], stats, today, at10)
  expect(next.kind).toBe('next')
  expect(next.items[0].session.id).toBe('w2')
  expect(currentSummary([P('soon', '2026-12-21', '2027-01-01')], stats, today, at10)).toEqual({ kind: 'none', items: [] })
  const spent = buildProjectStats([{ id: 's1', project_id: 'weekly', session_date: '2026-11-24' }], [])
  expect(currentSummary([weekly], spent, today, at10)).toEqual({ kind: 'none', items: [] })
})
