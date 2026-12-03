// The rules behind the Resource Centre, kept free of React and Supabase so
// they can be tested on their own. Every date here is the browser's local
// time, matching how bookings are entered (a date and a clock time).

export const LIVE_BOOKING = ['pending', 'confirmed']
export const isLiveBooking = b => LIVE_BOOKING.includes(b?.status)
// Still on someone's list: live, or sent back to the requester to change.
const OPEN_BOOKING = ['pending', 'confirmed', 'changes_requested']
const OUT = ['checked_out', 'overdue']

const pad = n => String(n).padStart(2, '0')
const asDate = d => (d instanceof Date ? d : new Date(d))

export function localDate(d) {
  const x = asDate(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}
export function localTime(d) {
  const x = asDate(d)
  return `${pad(x.getHours())}:${pad(x.getMinutes())}`
}
export function dayStart(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(dateStr, n) {
  const d = dayStart(dateStr)
  d.setDate(d.getDate() + n)
  return localDate(d)
}
export function atTime(dateStr, hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number)
  const d = dayStart(dateStr)
  d.setHours(h || 0, m || 0, 0, 0)
  return d
}
export function minutesOf(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
export function hhmm(minutes) {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)))
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

export function clock(d) {
  return asDate(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
export function shortDay(d) {
  return asDate(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

// "Today", "Tomorrow", "Yesterday" or "Wed 2 Dec".
export function dayLabel(dateStr, todayStr) {
  if (dateStr === todayStr) return 'Today'
  if (dateStr === addDays(todayStr, 1)) return 'Tomorrow'
  if (dateStr === addDays(todayStr, -1)) return 'Yesterday'
  return shortDay(dayStart(dateStr))
}

// "today", "tomorrow" or "on Wed 2 Dec", to sit inside a sentence.
export function onDayWords(dateStr, todayStr) {
  const label = dayLabel(dateStr, todayStr)
  return ['Today', 'Tomorrow', 'Yesterday'].includes(label) ? label.toLowerCase() : `on ${label}`
}

// When, in words, relative to now: "15:30", "Tomorrow 09:00", "Wed 2 Dec 09:00".
export function whenLabel(d, now = new Date()) {
  const ds = localDate(d)
  const today = localDate(now)
  return ds === today ? clock(d) : `${dayLabel(ds, today)} ${clock(d)}`
}

const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && aEnd > bStart

const activeLoans = (checkouts, resourceId) => (checkouts || [])
  .filter(c => c.resource_id === resourceId && OUT.includes(c.status) && !c.returned_at)

export const isLowStock = r => !!r.low_stock_threshold && r.quantity_available <= r.low_stock_threshold
export const isBookable = r => !!r && !r.archived_at && !['maintenance', 'unavailable'].includes(r.status)

/**
 * Where a resource is right now, in one line a person can act on.
 * tone: ok | info | out | warn | danger | muted
 */
export function resourceNow(resource, bookings, checkouts, now = new Date()) {
  if (resource.status === 'maintenance') return { key: 'maintenance', tone: 'danger', label: 'In maintenance', detail: 'Not bookable until it is back in service' }
  if (resource.status === 'unavailable') return { key: 'unavailable', tone: 'muted', label: 'Unavailable', detail: 'Switched off for booking' }

  const t = now.getTime()
  const mine = (bookings || []).filter(b => b.resource_id === resource.id && isLiveBooking(b))
  const loans = activeLoans(checkouts, resource.id)
  const multi = (resource.quantity_total || 1) > 1
  // With several of an item, one on loan does not take the rest away.
  const allOut = loans.length > 0 && (!multi || resource.quantity_available <= 0)
  if (allOut) {
    const due = loans.map(c => c.expected_return_at).filter(Boolean).sort()[0]
    if (due && new Date(due).getTime() < t) return { key: 'overdue', tone: 'danger', label: 'Overdue back', detail: `Was due ${whenLabel(due, now)}` }
    return { key: 'out', tone: 'out', label: 'Out on loan', detail: due ? `Back ${whenLabel(due, now)}` : 'No return time set' }
  }
  const current = mine.find(b => new Date(b.start_time).getTime() <= t && new Date(b.end_time).getTime() > t)
  if (current) {
    return { key: 'in_use', tone: 'info', label: 'In use', detail: `Until ${whenLabel(current.end_time, now)}${current.purpose ? ` · ${current.purpose}` : ''}`, booking: current }
  }
  if (isLowStock(resource)) return { key: 'low_stock', tone: 'warn', label: 'Running low', detail: `${resource.quantity_available} left` }
  const next = mine.filter(b => new Date(b.start_time).getTime() > t).sort((a, b) => new Date(a.start_time) - new Date(b.start_time))[0]
  if (!next) return { key: 'free', tone: 'ok', label: 'Free', detail: 'Nothing booked' }
  const sameDay = localDate(next.start_time) === localDate(now)
  return { key: 'free', tone: 'ok', label: sameDay ? 'Free now' : 'Free', detail: sameDay ? `Booked from ${clock(next.start_time)}` : `Next booked ${whenLabel(next.start_time, now)}`, next }
}

/**
 * A clash with another live booking, allowing for the resource's turnaround
 * time. The database's exclusion constraint is the real guard against double
 * booking; this only lets the screen say so before anyone presses Book.
 */
export function findClash(bookings, resourceId, startISO, endISO, { excludeId, bufferMinutes = 0 } = {}) {
  const buffer = (bufferMinutes || 0) * 60000
  const s = new Date(startISO).getTime()
  const e = new Date(endISO).getTime()
  return (bookings || [])
    .filter(b => b.id !== excludeId && b.resource_id === resourceId && isLiveBooking(b))
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
    .find(b => overlaps(s, e, new Date(b.start_time).getTime() - buffer, new Date(b.end_time).getTime() + buffer)) || null
}

// The first start time at or after `fromISO` where `durationMs` fits.
export function nextFreeStart(bookings, resourceId, durationMs, fromISO, { excludeId, bufferMinutes = 0 } = {}) {
  const buffer = (bufferMinutes || 0) * 60000
  const busy = (bookings || [])
    .filter(b => b.id !== excludeId && b.resource_id === resourceId && isLiveBooking(b))
    .map(b => [new Date(b.start_time).getTime() - buffer, new Date(b.end_time).getTime() + buffer])
    .sort((a, b) => a[0] - b[0])
  let candidate = new Date(fromISO).getTime()
  for (const [s, e] of busy) {
    if (candidate + durationMs <= s) break
    if (candidate < e) candidate = e
  }
  return new Date(candidate)
}

/**
 * Everything wrong with a booking before it is made. `problems` stop the
 * booking; `warnings` are worth saying but the person may go ahead.
 */
export function checkDraft(draft, resource, bookings, now = new Date()) {
  const problems = []
  const warnings = []
  if (!resource) return { problems: [{ key: 'resource', text: 'Pick something to book.' }], warnings, clash: null, nextFree: null }
  if (!isBookable(resource)) problems.push({ key: 'status', text: resource.status === 'maintenance' ? `${resource.name} is in maintenance.` : `${resource.name} is switched off for booking.` })
  if (!draft.date || !draft.start || !draft.end) {
    problems.push({ key: 'time', text: 'Choose a day and a start and end time.' })
    return { problems, warnings, clash: null, nextFree: null }
  }
  const start = atTime(draft.date, draft.start)
  const end = atTime(draft.date, draft.end)
  if (end <= start) {
    problems.push({ key: 'order', text: 'The end time needs to be after the start.' })
    return { problems, warnings, clash: null, nextFree: null }
  }
  const opts = { excludeId: draft.id, bufferMinutes: resource.buffer_minutes }
  const clash = findClash(bookings, resource.id, start.toISOString(), end.toISOString(), opts)
  let nextFree = null
  if (clash) {
    nextFree = nextFreeStart(bookings, resource.id, end - start, start.toISOString(), opts)
    const pending = clash.status === 'pending' ? ' (waiting for approval)' : ''
    problems.push({ key: 'clash', text: `Already booked ${clock(clash.start_time)}–${clock(clash.end_time)}${clash.purpose ? ` for ${clash.purpose}` : ''}${pending}.` })
  }
  const qty = Number(draft.quantity) || 1
  if ((resource.quantity_total || 1) > 1 && qty > resource.quantity_available) {
    problems.push({ key: 'quantity', text: `Only ${resource.quantity_available} available right now.` })
  }
  const minutes = (end - start) / 60000
  if (resource.booking_limit_minutes && minutes > resource.booking_limit_minutes) {
    warnings.push({ key: 'limit', text: `${resource.name} is usually booked for up to ${durationWords(resource.booking_limit_minutes)} at a time.` })
  }
  if (end < now) warnings.push({ key: 'past', text: 'This time has already passed.' })
  return { problems, warnings, clash, nextFree }
}

export function durationWords(minutes) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m} min`
  return m ? `${h} hr ${m} min` : `${h} hr${h > 1 ? 's' : ''}`
}

/**
 * The things on this page that need a person, most pressing first:
 * loans overdue back, requests to approve, loans due back today, kit in
 * maintenance, stock running low.
 */
export function needsYou({ resources, bookings, checkouts }, now = new Date()) {
  const byId = new Map((resources || []).map(r => [r.id, r]))
  const live = r => r && !r.archived_at
  const today = localDate(now)
  const items = []

  for (const c of checkouts || []) {
    const r = byId.get(c.resource_id)
    if (!live(r) || !OUT.includes(c.status) || c.returned_at || !c.expected_return_at) continue
    const due = new Date(c.expected_return_at)
    if (due < now) items.push({ key: `overdue-${c.id}`, kind: 'overdue', rank: 0, at: due.getTime(), resource: r, checkout: c, title: `${r.name} is overdue back`, detail: `Was due ${whenLabel(due, now)}` })
    else if (localDate(due) === today) items.push({ key: `due-${c.id}`, kind: 'due_today', rank: 2, at: due.getTime(), resource: r, checkout: c, title: `${r.name} due back today`, detail: `By ${clock(due)}` })
  }

  for (const b of bookings || []) {
    const r = byId.get(b.resource_id)
    if (!live(r) || b.status !== 'pending') continue
    const past = new Date(b.end_time) < now
    const clash = findClash(bookings.filter(x => x.status === 'confirmed'), b.resource_id, b.start_time, b.end_time, { excludeId: b.id })
    items.push({
      key: `req-${b.id}`, kind: 'request', rank: 1, at: new Date(b.start_time).getTime(), resource: r, booking: b, clash, past,
      title: `${r.name} · ${dayLabel(localDate(b.start_time), today)} ${clock(b.start_time)}–${clock(b.end_time)}`,
      detail: past ? 'This time has passed' : (b.purpose || 'Waiting for approval'),
    })
  }

  for (const r of resources || []) {
    if (!live(r)) continue
    if (r.status === 'maintenance') items.push({ key: `maint-${r.id}`, kind: 'maintenance', rank: 3, at: 0, resource: r, title: `${r.name} is in maintenance`, detail: r.notes || 'Put it back in service when it is fixed' })
    else if (isLowStock(r)) items.push({ key: `low-${r.id}`, kind: 'low_stock', rank: 4, at: 0, resource: r, title: `${r.name} running low`, detail: `${r.quantity_available} of ${r.quantity_total} left` })
  }

  return items.sort((a, b) => a.rank - b.rank || a.at - b.at)
}

/**
 * The hours a day board shows: 07:00 to 21:00, stretched to fit anything
 * booked earlier or later that day.
 */
export function dayWindow(bookings, dateStr, base = [7, 21]) {
  const from = dayStart(dateStr).getTime()
  const to = from + 86400000
  let [start, end] = base
  for (const b of bookings || []) {
    if (!isLiveBooking(b) && b.status !== 'changes_requested') continue
    const s = new Date(b.start_time).getTime()
    const e = new Date(b.end_time).getTime()
    if (!overlaps(s, e, from, to)) continue
    const sh = s <= from ? 0 : new Date(s).getHours()
    const eh = e >= to ? 24 : Math.ceil((new Date(e).getHours() * 60 + new Date(e).getMinutes()) / 60)
    start = Math.min(start, sh)
    end = Math.max(end, eh)
  }
  return { start, end }
}

/**
 * One lane per resource for a single day, each booking placed as a share of
 * the window (0 to 1) so the board can draw it at any width.
 */
export function dayLanes(resources, bookings, dateStr, win) {
  const from = dayStart(dateStr)
  const winStart = from.getTime() + win.start * 3600000
  const winEnd = from.getTime() + win.end * 3600000
  const span = winEnd - winStart
  return (resources || []).map(resource => {
    const blocks = (bookings || [])
      .filter(b => b.resource_id === resource.id && OPEN_BOOKING.includes(b.status))
      .map(b => ({ b, s: new Date(b.start_time).getTime(), e: new Date(b.end_time).getTime() }))
      .filter(x => overlaps(x.s, x.e, winStart, winEnd))
      .sort((x, y) => x.s - y.s)
      .map(({ b, s, e }) => {
        const cs = Math.max(s, winStart)
        const ce = Math.min(e, winEnd)
        return { booking: b, left: (cs - winStart) / span, width: Math.max((ce - cs) / span, 0.004), startsBefore: s < winStart, endsAfter: e > winEnd }
      })
    return { resource, blocks }
  })
}

// The half-hour slot under a point on the lane, as a one-hour booking.
export function slotAt(fraction, win) {
  const minutes = (win.start + Math.max(0, Math.min(1, fraction)) * (win.end - win.start)) * 60
  let start = Math.floor(minutes / 30) * 30
  const latest = win.end * 60 - 30
  if (start > latest) start = latest
  const end = Math.min(start + 60, win.end * 60, 24 * 60 - 1)
  return { start: hhmm(start), end: hhmm(end) }
}

// Where "now" sits on today's board, or null when outside it.
export function nowFraction(dateStr, win, now = new Date()) {
  if (localDate(now) !== dateStr) return null
  const minutes = now.getHours() * 60 + now.getMinutes()
  const f = (minutes - win.start * 60) / ((win.end - win.start) * 60)
  return f < 0 || f > 1 ? null : f
}

// The next `n` days with how many bookings each holds.
export function weekStrip(bookings, todayStr, n = 7) {
  return Array.from({ length: n }, (_, i) => {
    const date = addDays(todayStr, i)
    const d = dayStart(date)
    const count = (bookings || []).filter(b => isLiveBooking(b) && localDate(b.start_time) === date).length
    return { date, count, isToday: i === 0, dow: d.toLocaleDateString('en-GB', { weekday: 'short' }), num: d.getDate(), month: d.toLocaleDateString('en-GB', { month: 'short' }) }
  })
}

// Bookings still to come, grouped under a heading for each day.
export function upcomingByDay(bookings, now = new Date(), limit = 12) {
  const today = localDate(now)
  const list = (bookings || [])
    .filter(b => OPEN_BOOKING.includes(b.status) && new Date(b.end_time) >= now)
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
  const shown = list.slice(0, limit)
  const groups = []
  for (const b of shown) {
    const key = localDate(b.start_time) < today ? today : localDate(b.start_time)
    let g = groups[groups.length - 1]
    if (!g || g.key !== key) { g = { key, label: dayLabel(key, today), list: [] }; groups.push(g) }
    g.list.push(b)
  }
  return { groups, more: list.length - shown.length }
}

// Today's figures for the banner.
export function todaySummary({ bookings, checkouts }, now = new Date()) {
  const today = localDate(now)
  const booked = (bookings || []).filter(b => isLiveBooking(b) && localDate(b.start_time) === today).length
  const out = (checkouts || []).filter(c => OUT.includes(c.status) && !c.returned_at).length
  const parts = [`${booked} ${booked === 1 ? 'booking' : 'bookings'}`]
  if (out) parts.push(`${out} out on loan`)
  return parts.join(' · ')
}

/**
 * The starting values for the booking sheet. `from` says where the person
 * came from: a resource's Book button, a gap on the day board, a booking to
 * change, or a booking to repeat next week.
 */
export function draftFor(from = {}, now = new Date()) {
  const today = localDate(now)
  const blank = { id: null, resource_id: '', date: today, start: '', end: '', session_id: '', assigned_to: '', purpose: '', notes: '', quantity: 1 }
  const b = from.booking
  if (b) {
    const date = localDate(b.start_time)
    const base = { ...blank, resource_id: b.resource_id, start: localTime(b.start_time), end: localTime(b.end_time), session_id: b.session_id || '', assigned_to: b.assigned_to || '', purpose: b.purpose || '', notes: b.notes || '', quantity: b.quantity || 1 }
    return from.again ? { ...base, date: addDays(date, 7) } : { ...base, id: b.id, date, status: b.status }
  }
  // A sensible first guess: the next half hour today, for an hour, unless
  // that runs past 9pm, then tomorrow morning.
  let date = from.date || today
  let start = from.start
  let end = from.end
  if (!start) {
    if (date === today) {
      const m = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30
      if (m + 60 <= 21 * 60) { start = hhmm(m); end = hhmm(m + 60) } else { date = addDays(today, 1); start = '09:00'; end = '10:00' }
    } else { start = '09:00'; end = '10:00' }
  }
  if (!end) end = hhmm(Math.min(minutesOf(start) + 60, 24 * 60 - 1))
  return { ...blank, resource_id: from.resourceId || '', date, start, end }
}

// A session's own day and times, for when a booking is linked to one.
export function timesFromSession(session) {
  if (!session?.session_date) return null
  const start = session.start_time ? String(session.start_time).slice(0, 5) : null
  let end = session.end_time ? String(session.end_time).slice(0, 5) : null
  if (start && (!end || minutesOf(end) <= minutesOf(start))) end = hhmm(minutesOf(start) + 60)
  return { date: session.session_date, ...(start ? { start, end } : {}) }
}
