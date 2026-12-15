// Builds the deep link a notification carries, server-side. The client only
// ever supplies an event_type plus entity ids; ids are accepted strictly as
// UUIDs and the url is composed here from the catalog entry, so a client
// can never dictate where a notification lands (the same anti-abuse rule
// that keeps title/body server-generated). The one built value is used for
// both the push payload and notifications.target_url, so the bell and the
// push always agree.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value)
}

// Events that are about one session: their link carries the session id so
// the tap opens that session's register (or its planner panel), not just
// the Registers list.
export const SESSION_SCOPED_EVENTS = new Set([
  'SESSION_STARTING_SOON',
  'SESSION_CANCELLED',
  'SESSION_CREATED',
  'SESSION_EDITED',
  'STAFF_ADDED_TO_SESSION',
  'REGISTER_INCOMPLETE',
  'REGISTER_LEFT_OPEN',
  'REFLECTION_DUE',
  'VOLUNTEER_COVER_REQUIRED',
])

export function buildNotificationUrl(templateUrl, eventType, { sessionId, threadId } = {}) {
  const base = typeof templateUrl === 'string' && templateUrl ? templateUrl : '/'
  const [path, query] = base.split('?')
  const params = new URLSearchParams(query || '')
  if (SESSION_SCOPED_EVENTS.has(eventType) && isUuid(sessionId)) params.set('session', sessionId)
  if (eventType === 'NEW_MESSAGE' && isUuid(threadId)) params.set('thread', threadId)
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}
