// Decides which bell rows a delivery should write, given what the
// recipients already have. Two writers can raise the same alert: the
// session-closed trigger writes REFLECTION_DUE straight into the table
// (linked only to the Registers tab), then asks the API to push it, and the
// API used to write a second row with the session link. Now the API finds
// the trigger's row, gives it the better link, and writes nothing new.
//
// The same rule stops any sweep from stacking a second unread copy of an
// alert someone hasn't looked at yet. A copy they've already read is not a
// match: a later, genuinely new occurrence still lands.

export const DEDUPE_WINDOW_HOURS = 24
// How close the trigger's row and the API's call land (seconds in practice).
export const TWIN_WINDOW_MS = 10 * 60 * 1000

function hasSession(url) {
  return typeof url === 'string' && /[?&]session=/.test(url)
}

// existing: rows for these users with the same event_type and body, newer
//   than the window (the caller's query). { id, user_id, target_url, read_at, created_at }
// Returns { insertIds, upgradeRowIds } — users still needing a row, and
// existing rows whose link should become `url`.
export function planBellWrites(recipientIds, existing, url, now = new Date()) {
  const ids = [...new Set(recipientIds || [])].filter(Boolean)
  const covered = new Set()
  const upgradeRowIds = []
  ;(existing || []).forEach(row => {
    if (!row || !ids.includes(row.user_id)) return
    const sameLink = row.target_url === url
    const age = now.getTime() - new Date(row.created_at).getTime()
    const twinWithoutLink = !hasSession(row.target_url) && hasSession(url) && age >= 0 && age < TWIN_WINDOW_MS
    // An unread copy covers the alert; so does the trigger's unlinked twin,
    // read or not, since it is the same event, seconds old.
    if (!row.read_at || twinWithoutLink) {
      if (!sameLink && !hasSession(row.target_url) && hasSession(url)) upgradeRowIds.push(row.id)
      covered.add(row.user_id)
    }
  })
  return { insertIds: ids.filter(id => !covered.has(id)), upgradeRowIds }
}
