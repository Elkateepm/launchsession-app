// The pure rules for headcounts at the door (see headcount.js for the
// reads and writes). No Supabase here, so reports can use them freely.

export const EMPTY = Object.freeze({ new: 0, returning: 0 })

/** A row (or nothing) in the shape the screens use. */
export function fromRow(row) {
  if (!row) return { ...EMPTY }
  return {
    new: Math.max(0, Number(row.new_count) || 0),
    returning: Math.max(0, Number(row.returning_count) || 0),
    correctedAt: row.corrected_at || null,
  }
}

export const headcountTotal = h => (h ? (h.new || 0) + (h.returning || 0) : 0)

/** Should the tally show on a register? On walk-in sessions, or once anyone was counted. */
export const showTally = (session, h) => !!session?.allow_walk_ins || headcountTotal(h) > 0

/** Named sign-ins plus the headcount: everyone who was there. */
export const attendedTotal = (named, h) => (named || 0) + headcountTotal(h)

/** "15 new · 27 returning", or '' when nothing was counted. */
export function headcountWords(h) {
  if (!headcountTotal(h)) return ''
  return `${h.new || 0} new · ${h.returning || 0} returning`
}

/** The counts after a tap, as the screen shows it before the server answers. */
export function afterTap(h, kind, delta) {
  const next = { ...EMPTY, ...h }
  next[kind] = Math.max(0, (next[kind] || 0) + delta)
  return next
}

/** A problem with corrected counts typed in, or null. */
export function countProblem(value) {
  const s = String(value ?? '').trim()
  if (!/^\d{1,5}$/.test(s)) return 'Enter a whole number, 0 or more.'
  return null
}
