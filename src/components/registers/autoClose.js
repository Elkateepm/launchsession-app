// Registers that closed themselves at midnight (auto_close_registers() in the
// database). Closing never changes a mark, so anyone still signed in or not
// marked stays that way until someone checks the register and presses Mark as
// checked (sessions.auto_close_reviewed_at).

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** Was this register closed by the midnight sweep rather than a person? */
export const isAutoClosed = session => !!session?.auto_closed_at

/** Closed automatically, not checked yet, and someone was left on it. */
export function needsAutoCloseLook(session) {
  if (!isAutoClosed(session) || session.auto_close_reviewed_at || !session.closed_at) return false
  return (session.auto_close_onsite || 0) + (session.auto_close_unmarked || 0) > 0
}

/**
 * What a past register says about its automatic close, from the marks it has
 * now (they may have been corrected since): { title, detail, clean }.
 */
export function autoCloseNotice(session, { onsite = 0, unmarked = 0 } = {}) {
  if (!isAutoClosed(session)) return null
  const left = [onsite && `${plural(onsite, 'person', 'people')} not signed out`, unmarked && `${plural(unmarked, 'person', 'people')} not marked`].filter(Boolean)
  if (session.auto_close_reviewed_at) {
    return { title: 'Closed automatically, and checked', detail: 'Someone has checked this register since it closed itself.', clean: true }
  }
  if (!left.length) {
    return { title: 'Closed automatically at midnight', detail: 'Nobody was left signed in or unmarked, so there is nothing to fix.', clean: true }
  }
  return {
    title: 'Closed automatically at midnight',
    detail: `Nobody was signed out or marked absent for you. It still has ${left.join(' and ')}. Correct anything that's wrong, then mark it as checked.`,
    clean: false,
  }
}

/** Home's "needs a look" item from the auto-closed sessions not yet checked. */
export function autoCloseAttention(sessions) {
  const due = (sessions || []).filter(needsAutoCloseLook)
    .sort((a, b) => String(b.auto_closed_at).localeCompare(String(a.auto_closed_at)))
  if (!due.length) return null
  const first = due[0]
  const left = s => [s.auto_close_onsite && `${s.auto_close_onsite} not signed out`, s.auto_close_unmarked && `${s.auto_close_unmarked} not marked`].filter(Boolean).join(', ')
  return {
    count: due.length,
    first,
    title: due.length === 1 ? 'A register closed itself and needs a look' : `${due.length} registers closed themselves and need a look`,
    detail: `"${first.title || 'Session'}" closed at midnight with ${left(first)}.${due.length > 1 ? ' Start with this one.' : ''} Nothing was changed for you.`,
  }
}
