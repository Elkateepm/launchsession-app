import { ACCESS_MODULES, ALL_MODULE_KEYS, allowedModules } from './moduleAccess'

// What a person on the team can actually open, worked out the same way the
// database does it (module_access()):
//
//   owner / admin         -> full access, always
//   module not on plan    -> nothing, whatever is set
//   a setting for them    -> that (module_access_grants)
//   their role's setting  -> that (module_access_defaults)
//   otherwise             -> the standard: everything except HR
//
// Disciplinary records (hr_sensitive) are the exception: only a setting for
// the person opens them (hr_sensitive_can_view checks grants alone), so a role
// can never hand them out and the standard is no access.
//
// The old Access screen showed "Default" in every cell, which told an admin
// nothing about what someone could do. Every screen now shows the real level
// and where it comes from.

export const LEVELS = ['none', 'view', 'edit']
export const LEVEL_LABEL = { none: 'No access', view: 'View only', edit: 'Full access' }
export const LEVEL_SHORT = { none: 'None', view: 'View', edit: 'Full' }

export const ACCESS_GROUPS = [
  { key: 'people', label: 'Young people & safety', modules: ['people', 'safeguarding', 'medical_alerts', 'risk_assessments'] },
  { key: 'delivery', label: 'Sessions & delivery', modules: ['planner', 'registers', 'calendar', 'events_trips', 'resource_booking'] },
  { key: 'team', label: 'Volunteers & communication', modules: ['volunteers', 'messaging', 'forms', 'gallery', 'mentoring'] },
  { key: 'office', label: 'Money & insights', modules: ['payments', 'reports', 'impact_outcomes'] },
  { key: 'hr', label: 'HR', modules: ['hr', 'hr_sensitive'] },
]

export const MODULES_BY_KEY = Object.fromEntries(ACCESS_MODULES.map(m => [m.key, m]))

/** Roles that use the dashboard. Volunteers and parents have their own portals. */
export const TEAM_ROLES = ['owner', 'admin', 'manager', 'staff']
export const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', manager: 'Manager', staff: 'Staff' }
export const isAdminRole = role => role === 'owner' || role === 'admin'

/** Disciplinary records: per person only. */
export const PERSON_ONLY = ['hr_sensitive']

/**
 * Whether the organisation can open a module at all. Only paid modules can be
 * missing from a plan: `people`, `hr_sensitive` and the base modules are always
 * there. (Checking every key against the paid list is what labelled Young
 * People "Not on plan" for everyone.)
 */
export function orgHasModule(org, key) {
  return !ALL_MODULE_KEYS.includes(key) || allowedModules(org).includes(key)
}

/** The level a role gets when nobody has changed anything. */
export function standardLevel(role, key) {
  if (isAdminRole(role)) return 'edit'
  if (key === 'hr' || key === 'hr_sensitive') return 'none'
  return 'edit'
}

/** What a role gets: its setting, or the standard. */
export function roleAccess(role, key, defaults = {}) {
  if (PERSON_ONLY.includes(key)) return { level: 'none', source: 'standard' }
  const set = defaults[`${role}:${key}`]
  return set ? { level: set, source: 'role' } : { level: standardLevel(role, key), source: 'standard' }
}

/**
 * What this person can do with this module, and why.
 * source: 'admin' | 'plan' | 'person' | 'role' | 'standard'
 */
export function effectiveAccess(person, key, { grants = {}, defaults = {}, org } = {}) {
  if (isAdminRole(person?.role)) return { level: 'edit', source: 'admin' }
  if (org && !orgHasModule(org, key)) return { level: 'none', source: 'plan' }
  const mine = grants[`${person?.id}:${key}`]
  if (mine) return { level: mine, source: 'person' }
  return roleAccess(person?.role, key, defaults)
}

/** "Everything", or counts of full, view only and none. */
export function accessSummary(person, ctx) {
  if (isAdminRole(person?.role)) return 'Everything'
  const keys = ACCESS_MODULES.map(m => m.key).filter(k => !ctx?.org || orgHasModule(ctx.org, k))
  const level = Object.fromEntries(keys.map(k => [k, effectiveAccess(person, k, ctx).level]))
  const levels = Object.values(level)
  const full = levels.filter(l => l === 'edit').length
  const view = levels.filter(l => l === 'view').length
  if (full === keys.length) return 'Everything'
  const hrKeys = keys.filter(k => k === 'hr' || k === 'hr_sensitive')
  if (hrKeys.every(k => level[k] === 'none') && full === keys.length - hrKeys.length) return 'Everything except HR'
  const parts = [`${full} full`]
  if (view) parts.push(`${view} view only`)
  const none = levels.length - full - view
  if (none) parts.push(`${none} none`)
  return parts.join(' · ')
}

/** How many settings this person has of their own. */
export function personalCount(person, grants = {}) {
  return Object.keys(grants).filter(k => k.startsWith(`${person?.id}:`)).length
}

const all = level => Object.fromEntries(ACCESS_MODULES.map(m => [m.key, level]))

// Starting points an admin can apply in one go, then adjust. HR and
// disciplinary records stay closed in every preset: those are handed out one
// person at a time, on purpose.
export const PRESETS = [
  {
    key: 'full', label: 'Full access', hint: 'Everything except HR',
    levels: { ...all('edit'), hr: 'none', hr_sensitive: 'none' },
  },
  {
    key: 'sessions', label: 'Runs sessions', hint: 'Sessions, registers, safety and young people; no money or reports',
    levels: {
      ...all('none'),
      people: 'edit', safeguarding: 'edit', medical_alerts: 'view', risk_assessments: 'edit',
      planner: 'edit', registers: 'edit', calendar: 'edit', events_trips: 'edit', resource_booking: 'edit',
      volunteers: 'view', messaging: 'edit', forms: 'view', gallery: 'edit',
    },
  },
  {
    key: 'view', label: 'View only', hint: 'Can look at everything except HR, change nothing',
    levels: { ...all('view'), hr: 'none', hr_sensitive: 'none' },
  },
]

/** The preset this person's current access matches exactly, if any. */
export function matchingPreset(person, ctx) {
  if (isAdminRole(person?.role)) return null
  const keys = ACCESS_MODULES.map(m => m.key).filter(k => !ctx?.org || orgHasModule(ctx.org, k))
  return PRESETS.find(p => keys.every(k => effectiveAccess(person, k, ctx).level === p.levels[k])) || null
}

/** Rows to upsert when a preset is applied to a person. */
export function presetGrantRows(preset, { orgId, userId, grantedBy }) {
  return ACCESS_MODULES.map(m => ({ org_id: orgId, user_id: userId, module_key: m.key, level: preset.levels[m.key], granted_by: grantedBy || null }))
}

/** Rows to upsert when a preset is applied to a role (never per-person-only keys). */
export function presetDefaultRows(preset, { orgId, role }) {
  return ACCESS_MODULES.filter(m => !PERSON_ONLY.includes(m.key))
    .map(m => ({ org_id: orgId, role, module_key: m.key, level: preset.levels[m.key] }))
}

/** One line for the History tab. */
export function describeChange(row, names = {}) {
  const who = names[row.actor_id] || 'Someone'
  const whom = names[row.target_user] || 'a team member'
  const area = MODULES_BY_KEY[row.module_key]?.label || row.module_key
  const level = (LEVEL_LABEL[row.new_level] || row.new_level || '').toLowerCase()
  if (row.action === 'DELETE') return `${who} put ${whom}'s ${area} back to their role`
  if (row.action === 'INVITE') return `${whom} joined with ${area} set to ${level}, chosen by ${who}`
  return `${who} set ${whom}'s ${area} to ${level}`
}

/**
 * History rows written together (a preset, or an invite being accepted, is
 * one change to many areas) shown as one line rather than nineteen.
 */
export function groupHistory(rows = []) {
  const groups = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    const same = last && last.rows[0].actor_id === row.actor_id && last.rows[0].target_user === row.target_user
      && last.rows[0].action === row.action && String(last.rows[0].created_at).slice(0, 19) === String(row.created_at).slice(0, 19)
    if (same) last.rows.push(row)
    else groups.push({ key: row.id || `${row.created_at}-${groups.length}`, rows: [row] })
  }
  return groups
}

export function describeGroup(group, names = {}) {
  if (group.rows.length === 1) return describeChange(group.rows[0], names)
  const first = group.rows[0]
  const who = names[first.actor_id] || 'Someone'
  const whom = names[first.target_user] || 'a team member'
  const n = group.rows.length
  if (first.action === 'INVITE') return `${whom} joined with ${n} areas set when ${who} invited them`
  if (first.action === 'DELETE') return `${who} put ${n} of ${whom}'s areas back to their role`
  return `${who} set ${n} areas for ${whom}`
}

// ── Choosing access while inviting ───────────────────────────────────────
// Mirrors canChooseInviteAccess in src/server/inviteAccess.js: only admins
// choose, and only for managers and staff (admins always get everything;
// volunteers use their own app).
export const canChooseInviteAccess = (inviterRole, inviteRole) =>
  isAdminRole(inviterRole) && (inviteRole === 'manager' || inviteRole === 'staff')

/** 'role' (what everyone on the role gets) or one of the presets. */
/** 'staff member' / 'manager', for sentences. */
export const roleNoun = role => (role === 'staff' ? 'staff member' : (ROLE_LABEL[role] || 'staff member').toLowerCase())

export function inviteAccessChoices(inviteRole) {
  return [
    { key: 'role', label: `What every ${roleNoun(inviteRole)} gets`, hint: 'Follows the role in Team access' },
    ...PRESETS.map(p => ({ key: p.key, label: p.label, hint: p.hint })),
  ]
}

/** The extra fields for the invite request, or nothing for 'role'. */
export function inviteAccessBody(choiceKey) {
  const preset = PRESETS.find(p => p.key === choiceKey)
  return preset ? { access: preset.levels, access_preset: preset.label } : {}
}
