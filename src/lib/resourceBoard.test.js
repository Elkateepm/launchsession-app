import {
  addDays, atTime, checkDraft, dayLanes, dayLabel, dayWindow, draftFor, findClash, localDate, needsYou,
  nextFreeStart, nowFraction, onDayWords, resourceNow, slotAt, timesFromSession, todaySummary, upcomingByDay, weekStrip,
} from './resourceBoard'

// A fixed Monday morning, local time, so the tests read like a diary.
const NOW = new Date(2026, 10, 30, 10, 0) // Mon 30 Nov 2026, 10:00
const TODAY = '2026-11-30'
const iso = (date, time) => atTime(date, time).toISOString()
const booking = (id, resource_id, date, start, end, extra = {}) => ({ id, resource_id, start_time: iso(date, start), end_time: iso(date, end), status: 'confirmed', ...extra })

const bus = { id: 'bus', name: 'Minibus', category: 'vehicle', status: 'available', quantity_total: 1, quantity_available: 1 }
const hall = { id: 'hall', name: 'Main hall', category: 'room', status: 'available', quantity_total: 1, quantity_available: 1, buffer_minutes: 15 }
const laptops = { id: 'lap', name: 'Laptops', category: 'technology', status: 'available', quantity_total: 6, quantity_available: 2, low_stock_threshold: 2 }

describe('dates', () => {
  test('labels nearby days in words', () => {
    expect(dayLabel(TODAY, TODAY)).toBe('Today')
    expect(dayLabel(addDays(TODAY, 1), TODAY)).toBe('Tomorrow')
    expect(dayLabel(addDays(TODAY, -1), TODAY)).toBe('Yesterday')
    expect(dayLabel('2026-12-02', TODAY)).toMatch(/Wed/)
    expect(onDayWords(addDays(TODAY, 1), TODAY)).toBe('tomorrow')
    expect(onDayWords('2026-12-02', TODAY)).toMatch(/^on Wed/)
  })
  test('addDays crosses month ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('resourceNow', () => {
  test('free with nothing booked', () => {
    expect(resourceNow(bus, [], [], NOW)).toMatchObject({ key: 'free', label: 'Free', detail: 'Nothing booked' })
  })
  test('free now, booked later today', () => {
    const r = resourceNow(bus, [booking('b1', 'bus', TODAY, '14:00', '16:00')], [], NOW)
    expect(r).toMatchObject({ key: 'free', label: 'Free now', detail: 'Booked from 14:00' })
  })
  test('in use during a booking, with its purpose', () => {
    const r = resourceNow(bus, [booking('b1', 'bus', TODAY, '09:00', '11:30', { purpose: 'School run' })], [], NOW)
    expect(r).toMatchObject({ key: 'in_use', tone: 'info', detail: 'Until 11:30 · School run' })
  })
  test('cancelled and declined bookings do not count', () => {
    const r = resourceNow(bus, [booking('b1', 'bus', TODAY, '09:00', '11:30', { status: 'cancelled' }), booking('b2', 'bus', TODAY, '09:00', '11:30', { status: 'declined' })], [], NOW)
    expect(r.key).toBe('free')
  })
  test('out on loan, and overdue once the return time passes', () => {
    const out = [{ id: 'c1', resource_id: 'bus', status: 'checked_out', expected_return_at: iso(TODAY, '17:00') }]
    expect(resourceNow(bus, [], out, NOW)).toMatchObject({ key: 'out', detail: 'Back 17:00' })
    const late = [{ id: 'c1', resource_id: 'bus', status: 'checked_out', expected_return_at: iso(addDays(TODAY, -1), '17:00') }]
    expect(resourceNow(bus, [], late, NOW)).toMatchObject({ key: 'overdue', tone: 'danger', detail: 'Was due Yesterday 17:00' })
  })
  test('one of several on loan leaves the rest bookable', () => {
    const out = [{ id: 'c1', resource_id: 'lap', status: 'checked_out' }]
    expect(resourceNow({ ...laptops, low_stock_threshold: null }, [], out, NOW).key).toBe('free')
  })
  test('maintenance and unavailable win over everything', () => {
    expect(resourceNow({ ...bus, status: 'maintenance' }, [], [], NOW).key).toBe('maintenance')
    expect(resourceNow({ ...bus, status: 'unavailable' }, [], [], NOW).key).toBe('unavailable')
  })
  test('running low', () => {
    expect(resourceNow(laptops, [], [], NOW)).toMatchObject({ key: 'low_stock', detail: '2 left' })
  })
})

describe('clashes', () => {
  const day = [booking('b1', 'hall', TODAY, '12:00', '13:00'), booking('b2', 'hall', TODAY, '14:00', '15:00', { status: 'pending' })]
  test('overlap is a clash, touching ends are not', () => {
    expect(findClash(day, 'hall', iso(TODAY, '12:30'), iso(TODAY, '13:30'))?.id).toBe('b1')
    expect(findClash(day, 'hall', iso(TODAY, '13:00'), iso(TODAY, '14:00'))).toBeNull()
  })
  test('pending bookings hold the slot, as the database does', () => {
    expect(findClash(day, 'hall', iso(TODAY, '14:30'), iso(TODAY, '15:30'))?.id).toBe('b2')
  })
  test('turnaround time widens each booking', () => {
    expect(findClash(day, 'hall', iso(TODAY, '13:00'), iso(TODAY, '13:30'), { bufferMinutes: 15 })?.id).toBe('b1')
  })
  test('a booking does not clash with itself when changed', () => {
    expect(findClash(day, 'hall', iso(TODAY, '12:00'), iso(TODAY, '13:00'), { excludeId: 'b1' })).toBeNull()
  })
  test('next free start skips back-to-back bookings', () => {
    // 13:00–14:00 is free: an hour fits there, ninety minutes does not.
    const hour = nextFreeStart(day, 'hall', 60 * 60000, iso(TODAY, '12:30'))
    expect(localDate(hour)).toBe(TODAY)
    expect(hour.getHours()).toBe(13)
    const longer = nextFreeStart(day, 'hall', 90 * 60000, iso(TODAY, '12:30'))
    expect(longer.getHours()).toBe(15)
  })
})

describe('checkDraft', () => {
  const bookings = [booking('b1', 'hall', TODAY, '12:00', '13:00', { purpose: 'Parents evening' })]
  const draft = over => ({ id: null, resource_id: 'hall', date: TODAY, start: '11:00', end: '12:00', quantity: 1, ...over })
  test('needs a resource', () => {
    expect(checkDraft(draft(), null, bookings, NOW).problems[0].key).toBe('resource')
  })
  test('end before start', () => {
    expect(checkDraft(draft({ end: '10:30' }), hall, bookings, NOW).problems.map(p => p.key)).toEqual(['order'])
  })
  test('a clash names the booking and offers the next free time', () => {
    const c = checkDraft(draft({ start: '12:30', end: '13:30' }), { ...hall, buffer_minutes: 0 }, bookings, NOW)
    expect(c.problems[0].text).toMatch(/12:00–13:00 for Parents evening/)
    expect(c.nextFree.getHours()).toBe(13)
  })
  test('turnaround time counts', () => {
    const c = checkDraft(draft(), hall, bookings, NOW)
    expect(c.problems.map(p => p.key)).toEqual(['clash'])
    expect(c.nextFree.getHours()).toBe(13)
    expect(c.nextFree.getMinutes()).toBe(15)
  })
  test('free slot passes, with a warning past the booking limit', () => {
    const c = checkDraft(draft({ start: '14:00', end: '17:00' }), { ...hall, booking_limit_minutes: 120 }, bookings, NOW)
    expect(c.problems).toEqual([])
    expect(c.warnings.map(w => w.key)).toEqual(['limit'])
  })
  test('asking for more than are in', () => {
    const c = checkDraft(draft({ resource_id: 'lap', quantity: 4 }), laptops, [], NOW)
    expect(c.problems.map(p => p.key)).toEqual(['quantity'])
  })
  test('maintenance blocks booking', () => {
    expect(checkDraft(draft({ start: '14:00', end: '15:00' }), { ...hall, status: 'maintenance' }, [], NOW).problems[0].key).toBe('status')
  })
})

describe('needsYou', () => {
  test('orders overdue, requests, due today, maintenance, low stock', () => {
    const resources = [bus, hall, laptops, { id: 'van', name: 'Van', status: 'maintenance' }]
    const bookings = [booking('r1', 'hall', addDays(TODAY, 1), '10:00', '11:00', { status: 'pending' })]
    const checkouts = [
      { id: 'c1', resource_id: 'bus', status: 'checked_out', expected_return_at: iso(TODAY, '09:00') },
      { id: 'c2', resource_id: 'lap', status: 'checked_out', expected_return_at: iso(TODAY, '18:00') },
      { id: 'c3', resource_id: 'lap', status: 'returned', returned_at: iso(TODAY, '08:00'), expected_return_at: iso(TODAY, '07:00') },
    ]
    expect(needsYou({ resources, bookings, checkouts }, NOW).map(i => i.kind)).toEqual(['overdue', 'request', 'due_today', 'maintenance', 'low_stock'])
  })
  test('a request that clashes with a confirmed booking says so', () => {
    const bookings = [booking('b1', 'hall', TODAY, '12:00', '13:00'), booking('r1', 'hall', TODAY, '12:30', '13:30', { status: 'pending' })]
    // The database would not allow this pair; old data or a race could.
    const [req] = needsYou({ resources: [hall], bookings, checkouts: [] }, NOW)
    expect(req.clash.id).toBe('b1')
  })
  test('archived resources drop out', () => {
    expect(needsYou({ resources: [{ ...bus, status: 'maintenance', archived_at: 'x' }], bookings: [], checkouts: [] }, NOW)).toEqual([])
  })
})

describe('day board', () => {
  test('window stretches to fit an early or late booking', () => {
    expect(dayWindow([], TODAY)).toEqual({ start: 7, end: 21 })
    expect(dayWindow([booking('b1', 'bus', TODAY, '06:00', '22:30')], TODAY)).toEqual({ start: 6, end: 23 })
    expect(dayWindow([booking('b1', 'bus', addDays(TODAY, -1), '20:00', '23:00')], TODAY)).toEqual({ start: 7, end: 21 })
  })
  test('places a booking as a share of the window', () => {
    const win = { start: 8, end: 18 }
    const [lane] = dayLanes([bus], [booking('b1', 'bus', TODAY, '10:00', '12:00')], TODAY, win)
    expect(lane.blocks).toHaveLength(1)
    expect(lane.blocks[0].left).toBeCloseTo(0.2)
    expect(lane.blocks[0].width).toBeCloseTo(0.2)
  })
  test('clips an overnight booking at the window edge', () => {
    const b = { id: 'b1', resource_id: 'bus', status: 'confirmed', start_time: iso(addDays(TODAY, -1), '18:00'), end_time: iso(TODAY, '09:00') }
    const [lane] = dayLanes([bus], [b], TODAY, { start: 7, end: 21 })
    expect(lane.blocks[0]).toMatchObject({ left: 0, startsBefore: true, endsAfter: false })
  })
  test('a click becomes an hour from the half hour under it', () => {
    expect(slotAt(0.5, { start: 8, end: 18 })).toEqual({ start: '13:00', end: '14:00' })
    expect(slotAt(0.52, { start: 8, end: 18 })).toEqual({ start: '13:00', end: '14:00' })
    expect(slotAt(1, { start: 8, end: 18 })).toEqual({ start: '17:30', end: '18:00' })
  })
  test('now line only on today', () => {
    expect(nowFraction(TODAY, { start: 8, end: 18 }, NOW)).toBeCloseTo(0.2)
    expect(nowFraction(addDays(TODAY, 1), { start: 8, end: 18 }, NOW)).toBeNull()
  })
  test('week strip counts live bookings per day', () => {
    const days = weekStrip([booking('a', 'bus', TODAY, '09:00', '10:00'), booking('b', 'bus', TODAY, '11:00', '12:00', { status: 'cancelled' }), booking('c', 'bus', addDays(TODAY, 2), '09:00', '10:00')], TODAY)
    expect(days.map(d => d.count)).toEqual([1, 0, 1, 0, 0, 0, 0])
    expect(days[0].isToday).toBe(true)
  })
})

describe('lists and summaries', () => {
  test('coming up groups by day and keeps what is still running', () => {
    const bookings = [
      booking('a', 'bus', TODAY, '09:00', '11:00'),
      booking('b', 'bus', TODAY, '07:00', '08:00'),
      booking('c', 'hall', addDays(TODAY, 1), '09:00', '10:00', { status: 'changes_requested' }),
      booking('d', 'hall', addDays(TODAY, 1), '11:00', '12:00', { status: 'declined' }),
    ]
    const { groups, more } = upcomingByDay(bookings, NOW)
    expect(groups.map(g => [g.label, g.list.map(b => b.id)])).toEqual([['Today', ['a']], ['Tomorrow', ['c']]])
    expect(more).toBe(0)
  })
  test('today summary', () => {
    expect(todaySummary({ bookings: [booking('a', 'bus', TODAY, '09:00', '11:00')], checkouts: [{ status: 'checked_out' }] }, NOW)).toBe('1 booking · 1 out on loan')
    expect(todaySummary({ bookings: [], checkouts: [] }, NOW)).toBe('0 bookings')
  })
})

describe('draftFor', () => {
  test('defaults to the next half hour today', () => {
    expect(draftFor({}, NOW)).toMatchObject({ date: TODAY, start: '10:30', end: '11:30' })
  })
  test('late in the evening it moves to tomorrow morning', () => {
    expect(draftFor({}, new Date(2026, 10, 30, 20, 40))).toMatchObject({ date: '2026-12-01', start: '09:00', end: '10:00' })
  })
  test('editing keeps the booking, book again moves it a week on', () => {
    const b = booking('b1', 'bus', TODAY, '14:00', '16:00', { purpose: 'Trip', assigned_to: 'u2' })
    expect(draftFor({ booking: b }, NOW)).toMatchObject({ id: 'b1', date: TODAY, start: '14:00', end: '16:00', purpose: 'Trip', assigned_to: 'u2' })
    expect(draftFor({ booking: b, again: true }, NOW)).toMatchObject({ id: null, date: '2026-12-07', start: '14:00' })
  })
  test('a gap on the board fills resource and times', () => {
    expect(draftFor({ resourceId: 'hall', date: '2026-12-02', start: '13:00', end: '14:00' }, NOW)).toMatchObject({ resource_id: 'hall', date: '2026-12-02', start: '13:00', end: '14:00' })
  })
  test('session times fill the booking', () => {
    expect(timesFromSession({ session_date: '2026-12-05', start_time: '10:00:00', end_time: '13:00:00' })).toEqual({ date: '2026-12-05', start: '10:00', end: '13:00' })
    expect(timesFromSession({ session_date: '2026-12-05', start_time: '10:00:00', end_time: null })).toEqual({ date: '2026-12-05', start: '10:00', end: '11:00' })
    expect(timesFromSession({ session_date: '2026-12-05' })).toEqual({ date: '2026-12-05' })
  })
})
