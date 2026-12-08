// The current versions of the documents an organisation accepts. The database
// is the source of truth (public.legal_document_versions, is_current); this
// mirrors it so the signup page can say which version the box was ticked
// against. create_trial_signup and accept_org_legal refuse a version that is
// not current. If you publish a new version, change both, and keep the old
// text under public/legal/archive/.
export const LEGAL_VERSIONS = {
  terms: '2026-12-07',
  dpa: '2026-12-07',
}

export const LEGAL_DOCS = {
  terms: { title: 'Terms of Service', href: '/terms.html' },
  dpa: { title: 'Data Processing Agreement', href: '/data-processing-agreement.html' },
  privacy: { title: 'Privacy Policy', href: '/privacy.html' },
  subprocessors: { title: 'Sub-processors', href: '/subprocessors.html' },
  safeguarding: { title: 'Our safeguarding commitment', href: '/safeguarding.html' },
  legal: { title: 'All legal documents and versions', href: '/legal.html' },
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// "7 December 2026" from "2026-12-07", without the slip new Date('2026-12-07')
// makes (UTC midnight is still the 6th west of Greenwich).
export function formatLegalVersion(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '')
  if (!m) return v || ''
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

// What org_legal_status() returned, reduced to what the screen needs.
export function legalPromptState(status) {
  if (!status || !status.needs_acceptance) return { show: false, canAccept: false, outstanding: [] }
  const outstanding = (status.documents || []).filter(d => !d.accepted)
  return { show: outstanding.length > 0, canAccept: !!status.can_accept, outstanding }
}

// "Not now" lasts for this visit, not forever: sessionStorage is cleared when
// the tab or the installed app is closed, so the prompt is back the next time
// the admin opens LaunchSession. Keyed by user so a shared device does not
// carry one admin's snooze to another.
const SNOOZE_KEY = 'ls_legal_prompt_snoozed'
export function isLegalPromptSnoozed(userId) {
  try { return !!userId && sessionStorage.getItem(SNOOZE_KEY) === userId } catch (e) { return false }
}
export function snoozeLegalPrompt(userId) {
  try { sessionStorage.setItem(SNOOZE_KEY, userId || '') } catch (e) {}
}
