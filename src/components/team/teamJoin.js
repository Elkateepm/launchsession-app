import { inviteDetailBody } from '../../lib/volunteerDetails'
import { callInviteApi } from '../../lib/invitations'
import { supabase } from '../../lib/supabase'
import { inviteAccessBody } from '../../lib/accessModel'

// Shared by the Invite someone modal and the join requests on the Team page,
// so an approved request is the exact same invite as one typed in by hand.

// Which roles each role may hand out. api/invite-volunteer enforces the same
// table server-side; this copy only decides what the screen offers.
export const INVITABLE = {
  owner: ['staff', 'manager', 'admin', 'volunteer'],
  admin: ['staff', 'manager', 'admin', 'volunteer'],
  manager: ['staff', 'volunteer'],
  staff: ['volunteer'],
}
export const ROLE_NAMES = { staff: 'Staff', manager: 'Manager', admin: 'Admin', volunteer: 'Volunteer' }

// The roles that run the team: they see the join link and decide requests.
// Matches can_manage_team() in 20261010_team_join_link.sql.
export const canManageTeam = role => ['owner', 'admin', 'manager'].includes(role)

export const joinLinkUrl = code => `${window.location.origin}/join-team/${code}`

// Sends the same invite email again, with the same link.
export const resendTeamInvite = ({ org, inviteId }) => callInviteApi({ org_id: org.id, org_slug: org.slug, resend_invite_id: inviteId })

// Withdraws an invite: its link stops working. RLS allows admins of the org.
export async function cancelTeamInvite(inviteId) {
  const { data, error } = await supabase.from('admin_invites').delete().eq('id', inviteId).select('id')
  if (error) throw new Error('Could not cancel the invite. Try again.')
  // RLS lets owners and admins delete; anyone else deletes nothing, silently.
  if (!data || !data.length) throw new Error('Only an owner or admin can cancel an invite.')
}

export function sendTeamInvite({ org, email, name, role, accessChoice, volunteerDetails }) {
  return callInviteApi({ email, name, org_id: org.id, org_slug: org.slug, role, ...inviteAccessBody(accessChoice), ...(role === 'volunteer' ? inviteDetailBody(volunteerDetails) : {}) })
}
