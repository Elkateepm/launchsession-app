import { createClient } from '@supabase/supabase-js'
import { cleanInviteAccess, applyInviteAccess } from '../src/server/inviteAccess.js'
import { safeError } from '../src/server/apiGuards.js'

// Handles the edge case where signUp fails with "already registered" during
// invite acceptance — a stray auth.users row exists (e.g. left over from an
// earlier invite attempt) but was never actually activated with a real
// password. Rather than leaving the person stuck ("Account exists. Try
// signing in directly." with no password they actually know), this verifies
// their invite token server-side and force-sets the password on that account
// using the service role key, which the client can never do on its own.
export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

    const { REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY } = process.env
    if (!REACT_APP_SUPABASE_URL || !REACT_APP_SUPABASE_SERVICE_KEY) {
      console.error('complete-invite-account: missing required env vars')
      return res.status(500).json({ error: 'Server misconfiguration' })
    }

    const { email, password, invite_token } = req.body || {}
    if (!email || !password || !invite_token) return res.status(400).json({ error: 'Missing required fields' })
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' })
    const cleanEmail = email.trim().toLowerCase()

    const adminClient = createClient(REACT_APP_SUPABASE_URL, REACT_APP_SUPABASE_SERVICE_KEY)

    // The invite token is the only "credential" here (the person has no
    // session yet) — verify it's real and matches this email before touching
    // any account, same trust model CreatePassword.jsx already relies on.
    // Only a pending invite may complete. An accepted or cancelled invite
    // replayed here would otherwise re-set the password again -- the
    // last_sign_in_at guard below bounds that, but the invite's own state
    // is the direct check (claim_invite_profile requires pending too).
    const { data: invite, error: inviteErr } = await adminClient
      .from('admin_invites')
      .select('*')
      .eq('token', invite_token)
      .eq('email', cleanEmail)
      .eq('status', 'pending')
      .maybeSingle()
    if (inviteErr || !invite) return res.status(400).json({ error: 'Invalid or expired invite' })

    let matchedUser = null
    let page = 1
    const perPage = 200
    while (!matchedUser) {
      const { data: pageData, error: listErr } = await adminClient.auth.admin.listUsers({ page, perPage })
      if (listErr) return safeError(res, 500, 'Could not look up the account', listErr, 'complete-invite-account')
      matchedUser = pageData.users.find(u => u.email?.toLowerCase() === cleanEmail)
      if (matchedUser) break
      if (pageData.users.length < perPage) break
      page += 1
    }
    if (!matchedUser) return res.status(404).json({ error: 'No account found for this email' })

    // An invite token is NOT proof of mailbox ownership, so it must never be
    // able to overwrite the password of an account someone is already using.
    //
    // Live chain this closes: signup is anonymous and hands the caller an
    // admin_invite_token for whatever email they type. Submitting a victim's
    // address produced a valid token, and this endpoint then reset that
    // victim's password and moved their profile into the attacker's new org.
    //
    // The stray-row case this endpoint exists for is narrow and identifiable:
    // an auth.users row created by an earlier invite attempt that was never
    // activated. Such a row has never been signed into and owns no profile.
    // Anything else is a real account and must go through Supabase's
    // mailbox-controlled recovery flow instead.
    if (matchedUser.last_sign_in_at) {
      return res.status(409).json({
        error: 'An account already exists for this email. Please sign in, or use "Forgot password" to reset it.',
      })
    }

    const { data: existingProfile } = await adminClient
      .from('user_profiles').select('id, org_id').eq('id', matchedUser.id).maybeSingle()

    // A profile in a different organisation means this is an established user
    // being pulled across tenants -- refuse regardless of sign-in history.
    if (existingProfile && existingProfile.org_id && existingProfile.org_id !== invite.org_id) {
      console.warn('complete-invite-account: refused cross-org claim for', matchedUser.id)
      return res.status(409).json({
        error: 'An account already exists for this email. Please sign in, or use "Forgot password" to reset it.',
      })
    }

    const { error: updateErr } = await adminClient.auth.admin.updateUserById(matchedUser.id, { password })
    if (updateErr) return safeError(res, 500, 'Could not set the password', updateErr, 'complete-invite-account')

    // Same approval rule as claim_invite_profile(): an invitee waits for an
    // approver, unless they are the organisation's first owner/admin. The
    // column defaults to 'approved', so leaving it out here skipped the
    // approval step for anyone who arrived by this route. The role falls
    // back to 'staff' for the same reason claim_invite_profile's does.
    const role = invite.role || 'staff'
    let approval = 'pending'
    if (['owner', 'admin'].includes(role)) {
      const { count, error: approverErr } = await adminClient.from('user_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('org_id', invite.org_id).neq('id', matchedUser.id)
        .in('role', ['owner', 'admin', 'manager']).eq('approval_status', 'approved')
      if (approverErr) return safeError(res, 500, 'Could not check the organisation', approverErr, 'complete-invite-account')
      if (!count) approval = 'approved'
    }

    const { error: profileErr } = await adminClient.from('user_profiles').upsert({
      id: matchedUser.id, org_id: invite.org_id, email: cleanEmail,
      full_name: invite.full_name, role,
      approval_status: approval, approved_at: approval === 'approved' ? new Date().toISOString() : null, approved_by: null,
    }, { onConflict: 'id' })
    if (profileErr) return safeError(res, 500, 'Could not set up the account', profileErr, 'complete-invite-account')

    // The access an admin chose while inviting them, as claim_invite_profile()
    // applies it on the usual path.
    if (invite.access && ['manager', 'staff'].includes(invite.role)) {
      const accessErr = await applyInviteAccess(adminClient, { orgId: invite.org_id, userId: matchedUser.id, access: cleanInviteAccess(invite.access), actorId: invite.invited_by })
      if (accessErr) console.error('complete-invite-account: applying chosen access failed (non-fatal)', accessErr)
    }

    await adminClient.from('admin_invites').update({ status: 'accepted', accepted_at: new Date().toISOString() }).eq('id', invite.id)

    return res.status(200).json({ success: true, user_id: matchedUser.id })
  } catch (err) {
    console.error('complete-invite-account: unhandled exception', err)
    return safeError(res, 500, 'Internal server error', err, 'complete-invite-account')
  }
}
