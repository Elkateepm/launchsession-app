import {
  classifySessions, badgeState, defaultSession, pickerGroups, contextStrip, endedAgoLabel,
} from './bottomBarModel'

// December: London is on UTC, so these are London wall-clock times.
const at = hm => new Date(`2026-12-12T${hm}:00Z`)
const s = (id, start, end, extra = {}) => ({
  id, title: id, session_date: '2026-12-12',
  start_time: `${start}:00`, end_time: `${end}:00`, status: 'scheduled',
  signedIn: 0, total: 0, registerTaken: true, ...extra,
})

test('a quiet day is quiet, and a session within the hour is soon', () => {
  const c = classifySessions([s('Football', '18:00', '19:00')], at('16:30'))
  expect(c.moment).toBe('quiet')
  expect(c.live).toEqual([])
  expect(classifySessions([s('Football', '18:00', '19:00')], at('17:20')).soon)
    .toEqual([expect.objectContaining({ id: 'Football', startsInMinutes: 40 })])
})

test('one live session makes the live moment; closed and cancelled do not count', () => {
  const c = classifySessions([
    s('Football', '16:00', '17:30'),
    s('Closed', '16:00', '17:30', { closed_at: '2026-12-12T16:40:00Z' }),
    s('Off', '16:00', '17:30', { cancelled_at: '2026-12-11T10:00:00Z' }),
    s('Draft', '16:00', '17:30', { status: 'draft' }),
  ], at('16:43'))
  expect(c.moment).toBe('live')
  expect(c.live.map(x => x.id)).toEqual(['Football'])
})

test('just ended: register left open, or ended within three hours', () => {
  const open = classifySessions([s('Football', '15:00', '16:30')], at('16:43'))
  expect(open.moment).toBe('ended')
  expect(open.finish.map(x => x.id)).toEqual(['Football'])
  const closed = classifySessions(
    [s('Football', '15:00', '16:30', { closed_at: '2026-12-12T16:35:00Z' })], at('16:43'))
  expect(closed.moment).toBe('ended')
  // Ended at nine, closed: the evening is quiet again, not "just ended".
  const morning = classifySessions(
    [s('Breakfast club', '08:00', '09:00', { closed_at: '2026-12-12T09:05:00Z' })], at('16:43'))
  expect(morning.moment).toBe('quiet')
})

test('live beats just-ended when both are true', () => {
  const c = classifySessions([
    s('Ended', '14:00', '15:30'),
    s('Live', '16:00', '17:30'),
  ], at('16:43'))
  expect(c.moment).toBe('live')
  expect(c.finish.map(x => x.id)).toEqual(['Ended'])
})

test('ten live at once: all counted, soonest-ending first', () => {
  const ten = Array.from({ length: 10 }, (_, i) =>
    s(`S${i}`, '16:00', `1${7 + (i % 3)}:${i % 2 ? '30' : '00'}`))
  const c = classifySessions(ten, at('16:43'))
  expect(c.live).toHaveLength(10)
  expect(c.moment).toBe('live')
})

test('badge contract: red is a job, green is live and summarised', () => {
  expect(badgeState({ attention: 1, live: [] })).toMatchObject({
    home: { tone: 'red', label: '1' }, sessions: null, registers: null,
  })
  expect(badgeState({ attention: 0, live: [s('A', '16:00', '17:00')] }).sessions)
    .toEqual({ tone: 'green', label: 'LIVE' })
  const ten = Array.from({ length: 10 }, (_, i) =>
    s(`S${i}`, '16:00', '17:00', { registerTaken: i > 1 }))
  const b = badgeState({ attention: 1, live: ten })
  expect(b.sessions).toEqual({ tone: 'green', label: '10' })
  expect(b.registers).toEqual({ tone: 'red', label: '2' })
  // Just ended: still-signed-in people are the register job.
  expect(badgeState({ attention: 2, live: [], stillSignedIn: 2 }).registers)
    .toEqual({ tone: 'red', label: '2' })
  expect(badgeState({ attention: 0, live: [], stillSignedIn: 0 }).home).toBeNull()
})

test('the default session is yours first, then the last one you opened', () => {
  const list = [
    s('Theirs', '16:00', '17:00', { lastOpened: true }),
    s('Mine', '16:00', '18:00', { mine: true }),
  ]
  expect(defaultSession(list).id).toBe('Mine')
  expect(defaultSession([list[0], s('Other', '16:00', '18:00')]).id).toBe('Theirs')
  expect(defaultSession([])).toBeNull()
})

test('picker groups: your sessions first, then venues, searchable at ten', () => {
  const venues = ['Fulham Hub', 'Watford Leisure Centre', 'Riverside Courts']
  const ten = Array.from({ length: 10 }, (_, i) => s(`Session ${i}`, '16:00', '17:00', {
    venueName: venues[i % 3],
    mine: i === 4,
  }))
  const groups = pickerGroups(ten)
  expect(groups[0]).toMatchObject({ label: 'Your sessions' })
  expect(groups[0].items.map(x => x.id)).toEqual(['Session 4'])
  expect(groups.slice(1).map(g => g.label)).toEqual([...venues].sort())
  expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(10)
  expect(pickerGroups(ten, 'watford').flatMap(g => g.items)).toHaveLength(3)
  expect(pickerGroups(ten, 'session 7').flatMap(g => g.items).map(x => x.id)).toEqual(['Session 7'])
  expect(pickerGroups(ten, 'nowhere')).toEqual([])
})

test('context strip names the session, or summarises several', () => {
  const one = s('After-School Football', '16:00', '17:30', { venueName: 'Fulham Hub', signedIn: 18, total: 24 })
  expect(contextStrip({ moment: 'live', live: [one], context: one }, at('16:43'))).toEqual({
    title: 'Live now: After-School Football',
    sub: 'Fulham Hub · 18 of 24 signed in',
    canChange: false,
  })
  const many = [one, { ...s('Cook and Create', '16:00', '17:30', { venueName: 'Fulham Hub', signedIn: 11, mine: false }), mine: false },
    s('Boxing', '16:00', '17:30', { venueName: 'Riverside Courts', signedIn: 9 })]
  one.mine = true
  const strip = contextStrip({ moment: 'live', live: many, context: one }, at('16:43'))
  expect(strip.title).toBe('3 sessions live · 38 signed in')
  expect(strip.sub).toContain('2 venues')
  expect(strip.canChange).toBe(true)
  expect(contextStrip({ moment: 'quiet', next: s('Horse racing', '09:00', '11:00', { venueName: 'Fulham' }) }, at('16:43')))
    .toMatchObject({ title: 'No session live', sub: 'Next: Horse racing 09:00 · Fulham' })
})

test('ended-ago wording is plain English', () => {
  const ended = s('Football', '15:00', '16:31')
  expect(endedAgoLabel(ended, at('16:43'))).toBe('12 min ago')
  expect(endedAgoLabel(ended, at('17:40'))).toBe('an hour ago')
  expect(endedAgoLabel(ended, at('19:00'))).toBe('2 hours ago')
})
