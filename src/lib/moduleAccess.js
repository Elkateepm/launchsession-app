// Which modules an organisation can actually open.
//
// Three separate components were each deciding this from org.modules directly,
// which meant the answer could drift between the sidebar, the Hub and the
// Calendar. This is the single definition.
//
// The distinction that matters: org.modules is the SUGGESTED / purchased set,
// not the permitted set. Since organisation-type presets were introduced, a
// sports club no longer gets 'fundraising' by default -- but "not suggested for
// your type" is not the same as "you must pay for this", and treating the two
// the same put a £19.99 paywall in front of modules during a free trial that
// explicitly promises "full access to everything, free for 14 days".

// Every module key in the product. Kept here so the trial grant can't fall out
// of step with the nav when a module is added.
export const ALL_MODULE_KEYS = [
  'calendar', 'registers', 'planner', 'volunteers', 'messaging', 'gallery',
  'safeguarding', 'forms', 'risk_assessments', 'medical_alerts',
  'reports', 'impact_outcomes', 'fundraising',
  'hr', 'payments', 'resource_booking', 'events_trips',
  'parent_portal', 'mentoring',
]

// Always available regardless of plan -- you cannot run the product without
// being able to see a calendar, plan a session or record a risk assessment.
export const BASE_MODULE_KEYS = [
  'home', 'calendar', 'planner', 'events_trips', 'team', 'settings',
  'templates', 'risk_assessments',
  // A permission, not a product. 'hr' is a paid module and stays in
  // ALL_MODULE_KEYS; 'hr_sensitive' only decides who inside an organisation
  // may open disciplinary material, so it is always available to grant and
  // must not be labelled "not on your plan".
  'hr_sensitive',
  // Also a permission: who may read personal details on people's records.
  'personal_details',
]

/**
 * True while the organisation is inside an active free trial.
 * A null trial_expires_at is treated as still running: several existing orgs
 * have no expiry set, and locking them out because a column is empty would be
 * the wrong way to resolve that ambiguity.
 */
// The plan's name as people see it. organisations.plan holds the
// plan_entitlements key, and showing that raw put "PLATFORM_OFFICE_BRANDING
// PLAN" on the home screen. Mirrors plan_entitlements.label; anything not
// listed is tidied rather than shown as a key.
const PLAN_LABELS = {
  trial: 'Free trial',
  expired: 'Trial ended',
  platform: 'Complete Platform',
  platform_office: 'Platform + Office',
  platform_office_branding: 'Platform + Office + Branding',
  starter: 'Starter',
  advanced: 'Advanced',
  pro_plus: 'Pro+',
}
export function planLabel(plan) {
  if (!plan) return 'Free trial'
  return PLAN_LABELS[plan] || String(plan).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase())
}

export function isTrialActive(org, now = new Date()) {
  if (!org) return false
  if (org.plan !== 'trial') return false
  if (!org.trial_expires_at) return true
  const expiry = new Date(org.trial_expires_at)
  if (isNaN(expiry)) return true
  return expiry > now
}

const DAY_MS = 86400000

/**
 * Whole days left on the trial, rounded up, never below zero.
 * Returns null when the question doesn't apply -- not on a trial, or on a
 * trial with no expiry (which isTrialActive treats as open-ended).
 */
export function trialDaysRemaining(org, now = new Date()) {
  if (!org || org.plan !== 'trial' || !org.trial_expires_at) return null
  const expiry = new Date(org.trial_expires_at)
  if (isNaN(expiry)) return null
  return Math.max(0, Math.ceil((expiry - now) / DAY_MS))
}

/**
 * Milliseconds until trialDaysRemaining() next changes -- the next whole-day
 * step, or the expiry itself -- or null once there is nothing left to count.
 *
 * The count is worked out when something renders, so a tab or the installed
 * app left open would otherwise keep showing yesterday's number, and would not
 * show the trial-ended wall at expiry until something else caused a render.
 */
export function msUntilTrialChange(org, now = new Date()) {
  if (!org || org.plan !== 'trial' || !org.trial_expires_at) return null
  const left = new Date(org.trial_expires_at) - now
  if (isNaN(left) || left <= 0) return null
  return left % DAY_MS || DAY_MS
}

/**
 * True when the organisation may read but not write.
 *
 * This mirrors org_write_locked() in the database, which is what actually
 * enforces it -- the client copy exists so the UI can explain the block before
 * a save fails, not so the UI can be the block. Keep the two in step:
 * past_due is deliberately absent from both, because Stripe retries a failed
 * card for about two weeks before giving up.
 */
export function isPlanEnded(org, now = new Date()) {
  if (!org) return false
  if (org.plan === 'expired') return true
  if (['canceled', 'unpaid'].includes(org.subscription_status)) return true
  if (org.plan === 'trial' && org.trial_expires_at) {
    const expiry = new Date(org.trial_expires_at)
    if (!isNaN(expiry) && expiry <= now) return true
  }
  return false
}

/**
 * The module keys this organisation may open right now.
 */
export function allowedModules(org) {
  if (isTrialActive(org)) return [...BASE_MODULE_KEYS, ...ALL_MODULE_KEYS]
  return [...BASE_MODULE_KEYS, ...(org?.modules || [])]
}

/**
 * hasModule(key) for a given org.
 */
export function makeHasModule(org) {
  const allowed = allowedModules(org)
  return (key) => allowed.includes(key)
}

// ─────────────────────────────────────────────────────────────────────────
// Per-member access levels
//
// Layer three, beneath the organisation's purchased modules (above) and the
// role checks. The authoritative resolution lives in the database function
// module_access(), which the RLS policies consult; the client reads the same
// answer through the my_module_access() RPC rather than recomputing it, so the
// nav cannot disagree with what the policies will actually allow.
// ─────────────────────────────────────────────────────────────────────────

export const LEVELS = { NONE: 'none', VIEW: 'view', EDIT: 'edit' }

export function levelRank(level) {
  if (level === 'edit') return 2
  if (level === 'view') return 1
  return 0
}

// Modules that can be granted per member, in the order the Access screens
// list them. `people` and `planner` cover the core records that have no
// purchasable module of their own but still need to be restrictable.
export const ACCESS_MODULES = [
  { key: 'people', label: 'Young People', icon: '👧', hint: 'The directory — browsing, adding and editing' },
  { key: 'planner', label: 'Sessions & Projects', icon: '🚀', hint: 'Planning, notes, reflections and participants' },
  { key: 'registers', label: 'Registers', icon: '✅', hint: 'Attendance and corrections' },
  { key: 'calendar', label: 'Calendar', icon: '📅' },
  { key: 'safeguarding', label: 'Safeguarding Hub', icon: '🛡', hint: 'Concerns, cases and safeguarding documents' },
  { key: 'risk_assessments', label: 'Risk Assessments', icon: '⚠️' },
  { key: 'medical_alerts', label: 'Medical Alerts', icon: '💊', hint: 'Allergies, medication, EpiPens, SEND and behaviour plans on young people\'s records, and the Medical Alerts page' },
  // A permission, not a page: without it a young person's record shows their
  // name and group, and everything personal reads "Ask an admin for access".
  { key: 'personal_details', label: 'Personal details', icon: '🔒', hint: 'Young people\'s dates of birth, addresses, family and emergency contacts, background and consents; volunteer applications; colleagues\' private details' },
  { key: 'forms', label: 'Forms', icon: '📝' },
  { key: 'volunteers', label: 'Volunteers', icon: '❤️' },
  { key: 'messaging', label: 'Messaging', icon: '💬', hint: 'Threads and announcements' },
  // The Gallery page was removed; the key still gates the Photos widget on
  // Home, and the gallery_photos policies check it.
  { key: 'gallery', label: 'Photos', icon: '🖼', hint: 'The photos widget on Home' },
  { key: 'reports', label: 'Reports', icon: '📈' },
  { key: 'impact_outcomes', label: 'Impact & Outcomes', icon: '🌱' },
  { key: 'payments', label: 'Payments', icon: '💳' },
  // Fundraising levels map to money capabilities in the database, not the
  // generic read/write split: donor details, exports and refunds stay with
  // admins at every level; a manager's View opens totals and the grants
  // pipeline; a staff member's Full access means record event cash only.
  { key: 'fundraising', label: 'Fundraising', icon: '💷', hint: 'Donations, Gift Aid and grants — donor details stay with admins; staff Full access records event cash only' },
  { key: 'resource_booking', label: 'Resource Booking', icon: '🗓' },
  { key: 'events_trips', label: 'Events & Trips', icon: '✈️' },
  { key: 'mentoring', label: 'Mentoring', icon: '🤝' },
  // HR is not granted to managers by default -- the brief is explicit that a
  // manager must not automatically see the organisation's HR records. Granting
  // 'hr' opens employment, compliance, training, supervision and absence, and
  // even then only for the people that manager line-manages: the RLS adds
  // hr_staff_in_my_remit() on top of this grant.
  { key: 'hr', label: 'HR & Staff', icon: '🧑‍💼', hint: 'Employment, compliance, training, supervision and absence — for their own reports only' },
  // Disciplinary material sits behind a second, separate grant. Owners and
  // admins hold it inherently; nobody else does without this being set.
  { key: 'hr_sensitive', label: 'Disciplinary & warnings', icon: '🛡', hint: 'HR cases that have escalated, investigations, hearings, outcomes, warnings and appeals' },
]

// Roles whose access can be templated.
//
// Owner and admin are absent because they always resolve to 'edit' -- making
// administrators restrictable means one bad save locks an organisation out of
// the screen that would undo it.
//
// Volunteers and parents are absent because a per-member grant is not how
// their access is decided: both are routed to their own portals, so a row here
// would be a control that looks like it does something and does not. The
// database refuses rows for these roles outright rather than storing that lie.
//
// Absent from THIS screen is not the same as ungoverned. module_access() in the
// database decides what a portal role may write, and the RLS policies consult
// it whoever is asking -- a volunteer holds an ordinary session and can call
// PostgREST directly, portal or no portal. Reading "they never reach the
// dashboard" as "this layer does not apply to them" is what put a blanket
// 'edit' behind those roles and opened seventeen tables to them.
export const TEMPLATABLE_ROLES = [
  { key: 'manager', label: 'Managers' },
  { key: 'staff', label: 'Staff' },
]

// Roles this layer deliberately does not govern, and why -- shown in place of
// the editor rather than presenting controls that would be refused on save.
export const UNGOVERNED_ROLES = {
  owner: 'Owners can reach every module. To restrict this person, change their account role to Staff first.',
  admin: 'Administrators can reach every module. To restrict this person, change their account role to Staff first.',
  volunteer: 'Volunteers use the volunteer portal, not the dashboard. What they can reach is fixed in the database, not set per person here.',
  parent: 'Parents use the parent portal, not the dashboard. What they can reach is fixed in the database, not set per person here.',
}

export const LEVEL_OPTIONS = [
  { key: 'none', label: 'No access', desc: 'Hidden from the menu and blocked in the database' },
  { key: 'view', label: 'View only', desc: 'Can open and read, cannot add, change or delete' },
  { key: 'edit', label: 'Full access', desc: 'Can read and make changes' },
]

/**
 * Combines all three layers into the single question a component asks:
 * what can this person do with this module, right now?
 *
 * A module the organisation has not enabled is 'none' regardless of any grant
 * -- a grant narrows, it never buys.
 */
export function makeModuleLevel(org, levels) {
  const allowed = allowedModules(org)
  return (key) => {
    // Base modules are always org-allowed; `people` and `planner` are among
    // them, so a grant is the only thing that can restrict those.
    if (!allowed.includes(key) && ALL_MODULE_KEYS.includes(key)) return 'none'
    return (levels && levels[key]) || 'edit'
  }
}
