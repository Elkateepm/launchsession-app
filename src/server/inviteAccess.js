import { ACCESS_MODULES } from '../lib/moduleAccess.js'

// What an admin chose, while inviting a manager or staff member, for them to
// be able to open. Kept on the invite (admin_invites.access) and turned into
// that person's own access settings when their account exists:
// claim_invite_profile() does it in the database for a new account; the
// helpers here do it for an existing account, from the API with the service
// key. Only known areas and levels survive; anything else is dropped.

const KEYS = ACCESS_MODULES.map(m => m.key)
const LEVELS = ['none', 'view', 'edit']

/** Only admins choose, and only for roles that access settings govern. */
export const canChooseInviteAccess = (callerRole, inviteRole) =>
  ['owner', 'admin'].includes(callerRole) && ['staff', 'manager'].includes(inviteRole)

/** { area: level } with unknown areas and levels removed, or null. */
export function cleanInviteAccess(access) {
  if (!access || typeof access !== 'object' || Array.isArray(access)) return null
  const out = {}
  for (const [key, level] of Object.entries(access)) {
    if (KEYS.includes(key) && LEVELS.includes(level)) out[key] = level
  }
  return Object.keys(out).length ? out : null
}

export const cleanPresetLabel = label =>
  typeof label === 'string' && label.trim() ? label.trim().slice(0, 60) : null

/** Rows for module_access_grants and module_access_audit. */
export function inviteAccessRows({ orgId, userId, access, actorId }) {
  const entries = Object.entries(access || {})
  return {
    grants: entries.map(([module_key, level]) => ({ org_id: orgId, user_id: userId, module_key, level, granted_by: actorId || null, note: 'Chosen when invited' })),
    audit: entries.map(([module_key, level]) => ({ org_id: orgId, actor_id: actorId || null, target_user: userId, module_key, old_level: null, new_level: level, action: 'INVITE' })),
  }
}

/** Write them with the service client. Returns an error message, or ''. */
export async function applyInviteAccess(adminClient, params) {
  const { grants, audit } = inviteAccessRows(params)
  if (!grants.length) return ''
  const { error } = await adminClient.from('module_access_grants').upsert(grants, { onConflict: 'org_id,user_id,module_key' })
  if (error) return error.message
  await adminClient.from('module_access_audit').insert(audit)
  return ''
}
