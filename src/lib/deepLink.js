// Deep-link parsing for push-notification taps, bell clicks and cold-start
// URLs. One parser feeds one applier in Dashboard, so every entry point
// lands in the same place. Entity ids are only honoured as UUIDs — anything
// else degrades to a plain tab navigation rather than being handed to a
// query or a screen.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value)
}

const EMPTY = { tab: null, sub: null, section: null, sessionId: null, registerId: null, threadId: null }

// Accepts the relative urls the server builds ('/?tab=registers&session=…'),
// full urls, and the bell's stored target_url. Never throws: a malformed
// link returns the empty shape and the caller falls back to tab-only.
export function parseDeepLink(urlString) {
  if (!urlString || typeof urlString !== 'string') return { ...EMPTY }
  let params
  try {
    params = new URL(urlString, 'https://launchsession.invalid').searchParams
  } catch (e) {
    return { ...EMPTY }
  }
  const session = params.get('session')
  const register = params.get('register')
  const thread = params.get('thread')
  return {
    tab: params.get('tab') || null,
    sub: params.get('sub') || null,
    section: params.get('section') || null,
    sessionId: isUuid(session) ? session : null,
    registerId: isUuid(register) ? register : null,
    threadId: isUuid(thread) ? thread : null,
  }
}

// Params that name a specific place inside a tab, as opposed to the tab
// itself. register= is excluded from the mount-time check because
// Dashboard's pastRegister state already restores it synchronously.
export function hasEntityParams(link) {
  return !!(link && (link.sessionId || link.threadId || link.sub || link.section))
}

// The tab a link belongs on when it names a record but no tab (older stored
// notifications, hand-shared links). Null means "no opinion — stay put".
export function resolveDeepLinkTab(link) {
  if (!link) return null
  if (link.tab) return link.tab
  if (link.sessionId || link.registerId) return 'registers'
  if (link.threadId) return 'messaging'
  if (link.sub === 'requests') return 'children'
  return null
}

// What opening a session's register means once the org-scoped fetch has
// answered. A null row (foreign id, deleted session, RLS said no) opens
// nothing — the caller lands on the tab instead of an error.
export function decideSessionOpen(sessionRow) {
  if (!sessionRow) return 'none'
  return sessionRow.closed_at ? 'past' : 'sheet'
}
