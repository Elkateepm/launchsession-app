import { launchFocus, focusRows, focusWords, registerTarget } from './launchFocus'

// December: London is on UTC, so these are London wall-clock times.
const at = hm => new Date(`2026-12-04T${hm}:00Z`)
const s = (id, start, end, extra = {}) => ({ id, title: id, session_date: '2026-12-04', start_time: `${start}:00`, end_time: `${end}:00`, status: 'scheduled', ...extra })

test('a session running now comes first', () => {
  const list = [s('Later', '19:00', '20:00'), s('Youth club', '17:00', '19:00')]
  const [first] = launchFocus(list, at('17:30'))
  expect(first).toMatchObject({ kind: 'live', session: { id: 'Youth club' } })
})

test('once it has ended with the register open, it asks to be finished', () => {
  expect(launchFocus([s('Youth club', '17:00', '19:00')], at('19:20'))).toEqual([expect.objectContaining({ kind: 'finish' })])
  // Closed registers and cancelled or draft sessions ask for nothing.
  expect(launchFocus([s('Done', '17:00', '19:00', { closed_at: '2026-12-04T19:05:00Z' })], at('19:20'))).toEqual([])
  expect(launchFocus([s('Off', '17:00', '19:00', { cancelled_at: '2026-12-01T10:00:00Z' })], at('17:30'))).toEqual([])
  expect(launchFocus([s('Draft', '17:00', '19:00', { status: 'draft' })], at('17:30'))).toEqual([])
})

test('a session starting within the hour can have its register opened early', () => {
  const [soon] = launchFocus([s('Football', '18:00', '19:00')], at('17:20'))
  expect(soon).toMatchObject({ kind: 'soon', minutes: 40 })
  expect(launchFocus([s('Football', '18:00', '19:00')], at('16:30'))).toEqual([])
})

test('live beats ended beats soon, and only two are shown', () => {
  const list = [s('Soon', '18:00', '19:00'), s('Ended', '15:00', '17:00'), s('Live', '17:00', '18:30'), s('Also live', '16:30', '18:00')]
  expect(launchFocus(list, at('17:30')).map(f => f.session.id)).toEqual(['Also live', 'Live'])
  expect(launchFocus(list, at('17:30'), { limit: 4 }).map(f => f.kind)).toEqual(['live', 'live', 'finish', 'soon'])
})

test('the row says what it will do, in the organisation’s own word', () => {
  const terms = { session: 'class' }
  expect(focusWords({ kind: 'live', session: s('Swim', '17:00', '19:00') }, terms)).toEqual({ label: 'Open live register', hint: 'Swim · until 19:00', tag: 'Live now' })
  expect(focusWords({ kind: 'finish', session: s('Swim', '17:00', '19:00') }, terms)).toMatchObject({ label: 'Finish the class', tag: 'Ended' })
  expect(focusWords({ kind: 'soon', session: s('Swim', '18:00', '19:00'), minutes: 25 }, terms).hint).toBe('Swim starts at 18:00 (in 25 min)')
})

test('several on at once: each row is named for its session, and none is dropped quietly', () => {
  const list = [s('Football', '17:00', '19:00'), s('Netball', '17:00', '18:30'), s('Art club', '16:30', '18:00'), s('Cooking', '15:00', '17:00'), s('Drama', '18:00', '19:30')]
  const rows = focusRows(list, at('17:30'))
  expect(rows).toMatchObject({ many: true, total: 5, hidden: 2 })
  expect(rows.items.map(f => f.session.id)).toEqual(['Art club', 'Football', 'Netball'])
  expect(focusWords(rows.items[0], {}, { many: true })).toEqual({ label: 'Art club', hint: 'Open live register · until 18:00', tag: 'Live now' })
  expect(focusWords({ kind: 'finish', session: list[3] }, {}, { many: true }).label).toBe('Cooking')
  // One on its own keeps the plain wording.
  expect(focusRows([list[0]], at('17:30'))).toMatchObject({ many: false, hidden: 0, total: 1 })
})

test('Take a register goes to the register on now, or says what else to do', () => {
  const club = s('Youth club', '17:00', '19:00')
  // One on now: straight into it.
  expect(registerTarget([club], at('17:30'))).toEqual({ kind: 'open', sessionId: 'Youth club' })
  // Several on: Registers, to pick one.
  expect(registerTarget([club, s('Football', '17:00', '18:00')], at('17:30'))).toEqual({ kind: 'pick' })
  // Today's is later, or already closed: Registers shows it.
  expect(registerTarget([club], at('09:00'))).toEqual({ kind: 'today' })
  expect(registerTarget([{ ...club, closed_at: '2026-12-04T19:05:00Z' }], at('20:00'))).toEqual({ kind: 'today' })
  // Nothing today (a cancelled one does not count): plan one for today.
  expect(registerTarget([], at('10:00'))).toEqual({ kind: 'plan', date: '2026-12-04' })
  expect(registerTarget([{ ...club, cancelled_at: '2026-12-01T10:00:00Z' }], at('10:00'))).toEqual({ kind: 'plan', date: '2026-12-04' })
})
