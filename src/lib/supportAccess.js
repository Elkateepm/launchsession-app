// LaunchSession support access (migration 20261201120000_support_access).
// The database decides everything; these helpers only read it and word it.
import { supabase } from './supabase'

// { inside, open, can_decide } -- see my_support_access() in the migration.
// inside: this account is LaunchSession support switched into this
// organisation. open: the organisation's pending request or live grant, for
// its own owners and admins. Null when it could not be read.
export async function readSupportAccess() {
  const { data, error } = await supabase.rpc('my_support_access')
  if (error) throw error
  return data || null
}

export async function decideSupport(grantId, approve, note) {
  const { data, error } = await supabase.rpc('support_decide', { p_grant_id: grantId, p_approve: approve, p_note: note || null })
  if (error) throw error
  return data
}

export async function endSupport(grantId) {
  const { data, error } = await supabase.rpc('support_end', { p_grant_id: grantId })
  if (error) throw error
  return data
}

export async function leaveSupport() {
  const { error } = await supabase.rpc('support_leave')
  if (error) throw error
}

// Best effort: a page view that fails to log never gets in the way.
export function logSupportView(page) {
  if (!page) return Promise.resolve()
  return Promise.resolve(supabase.rpc('support_log_view', { p_page: page })).catch(() => {})
}

export async function readSupportLog(limit = 100) {
  const { data, error } = await supabase.from('support_access_log')
    .select('id, at, actor_name, actor_kind, event, detail')
    .order('at', { ascending: false }).limit(limit)
  if (error) throw error
  return data || []
}

const LONDON_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })
const LONDON_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' })
const LONDON_DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' })

// "14:05 today", "09:30 tomorrow", "09:30 on 3 Dec" (London time).
export function untilLabel(iso, now = new Date()) {
  if (!iso) return ''
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const day = LONDON_DAY.format(at)
  const today = LONDON_DAY.format(now)
  const tomorrow = LONDON_DAY.format(new Date(now.getTime() + 86400000))
  const time = LONDON_TIME.format(at)
  if (day === today) return `${time} today`
  if (day === tomorrow) return `${time} tomorrow`
  return `${time} on ${LONDON_DATE.format(at)}`
}

// "3 h 20 min left", "12 min left", "less than a minute left".
export function timeLeft(iso, now = new Date()) {
  const ms = new Date(iso).getTime() - now.getTime()
  if (!Number.isFinite(ms) || ms <= 0) return 'ended'
  const mins = Math.floor(ms / 60000)
  if (mins < 1) return 'less than a minute left'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (!h) return `${m} min left`
  return m ? `${h} h ${m} min left` : `${h} h left`
}

export function whenLabel(iso, now = new Date()) {
  if (!iso) return ''
  const at = new Date(iso)
  const day = LONDON_DAY.format(at)
  const time = LONDON_TIME.format(at)
  if (day === LONDON_DAY.format(now)) return `Today ${time}`
  if (day === LONDON_DAY.format(new Date(now.getTime() - 86400000))) return `Yesterday ${time}`
  return `${LONDON_DATE.format(at)} ${time}`
}

const EVENT_TEXT = {
  requested: 'asked for access',
  cancelled: 'withdrew the request',
  approved: 'approved access',
  declined: 'declined access',
  ended: 'ended access',
  expired: 'Access ended automatically',
  entered: 'opened your account',
  left: 'left your account',
  viewed: 'viewed',
  changed: '',
}

// One line of the access log, in words.
export function logLine(entry) {
  if (!entry) return ''
  const who = entry.actor_kind === 'system' ? '' : (entry.actor_name || (entry.actor_kind === 'support' ? 'LaunchSession support' : 'Someone'))
  const what = EVENT_TEXT[entry.event] ?? entry.event
  if (entry.event === 'expired') return entry.detail || what
  if (entry.event === 'viewed') return `${who} viewed ${entry.detail || 'a page'}`
  if (entry.event === 'changed') return `${who}: ${entry.detail || 'changed a record'}`
  if (entry.event === 'requested' && entry.detail) return `${who} ${what}: “${entry.detail}”`
  if ((entry.event === 'approved' || entry.event === 'declined') && entry.detail) return `${who} ${what} (${entry.detail})`
  return `${who} ${what}`.trim()
}

// Which tabs are worth a log line, in the organisation's words.
export function pageLabel(tab, modules = []) {
  if (!tab) return ''
  const found = modules.find(m => m.key === tab || m.tab === tab)
  if (found?.label) return found.label
  return tab.replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase())
}

// Readable message for a refused call (the functions raise plain sentences).
export function supportError(e) {
  const msg = e?.message || ''
  if (/row-level security|permission denied/i.test(msg)) return 'You do not have permission to do that.'
  return msg || 'Something went wrong. Try again.'
}
