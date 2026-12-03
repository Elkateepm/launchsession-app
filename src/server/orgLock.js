// Server half of "read-only once the plan ends".
//
// The database refuses a read-only organisation's writes (org_write_locked()
// and the trg_org_write_lock trigger), but it lets service_role through: the
// Stripe webhook's own write is what lifts the lock. So every api/ route that
// uses the service key to act for a signed-in member has to ask here first,
// or it becomes the way round the lock. Nothing in the browser imports this.

export const READ_ONLY_CODE = 'ORG_BILLING_LOCKED'
export const READ_ONLY_MESSAGE =
  'This organisation is read-only because its plan has ended. An owner or administrator can choose a plan in Settings > Billing.'

/**
 * True when orgId is read-only for userId. Same rule as the database:
 * org_write_locked() decides, and LaunchSession staff are never locked out
 * (that function exempts them by auth.uid(), which is empty under the service
 * key, so it is checked here instead). Throws if it cannot tell.
 */
export async function orgIsReadOnly(admin, orgId, userId) {
  if (!orgId) return false
  const { data: locked, error } = await admin.rpc('org_write_locked', { p_org_id: orgId })
  if (error) throw error
  if (!locked) return false
  if (userId) {
    const { data: staff } = await admin.from('super_admins').select('id').eq('id', userId).maybeSingle()
    if (staff) return false
  }
  return true
}

/**
 * Sends the refusal and returns true when the organisation is read-only, so a
 * route can `if (await refuseIfReadOnly(...)) return`. Fails closed: if the
 * plan cannot be checked, nothing is written.
 */
export async function refuseIfReadOnly(res, admin, orgId, userId) {
  try {
    if (!(await orgIsReadOnly(admin, orgId, userId))) return false
    res.status(403).json({ error: READ_ONLY_MESSAGE, code: READ_ONLY_CODE })
  } catch (err) {
    console.error('read-only check failed:', err?.message || err)
    res.status(503).json({ error: 'Could not check your plan just now. Try again in a moment.' })
  }
  return true
}
