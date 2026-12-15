import React, { useState } from 'react'
import { callInviteApi, confirmInvite, inviteReceipt } from '../../lib/invitations'

export const resendVolunteerInvite = (org, v) =>
  callInviteApi({ email: v.email, name: v.full_name, org_id: org.id, org_slug: org.slug, role: 'volunteer' })

export const cancelVolunteerInvite = (org, v) =>
  callInviteApi({ action: 'cancel_volunteer_invite', org_id: org.id, user_id: v.id })

export default function VolunteerInviteActions({ org, person, onChanged, disabled, btn, setNote }) {
  const [busy, setBusy] = useState('')
  const run = async kind => {
    if (busy || disabled) return
    if (kind === 'resend' && !confirmInvite(org, { ...person, role: 'volunteer' }, true)) return
    if (kind === 'cancel' && !window.confirm(`Cancel the invite for ${person.email}? Their link will stop working.`)) return
    setBusy(kind)
    setNote(null)
    try {
      const result = kind === 'resend' ? await resendVolunteerInvite(org, person) : await cancelVolunteerInvite(org, person)
      setNote({ ok: true, text: kind === 'resend' ? inviteReceipt(result, person.email) : `Invite to ${person.email} cancelled.` })
    } catch (err) {
      setNote({ ok: false, text: err.message })
    } finally {
      await onChanged?.()
      setBusy('')
    }
  }
  const style = { ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }
  return <>
    <button type="button" disabled={disabled || !!busy} onClick={() => run('resend')} style={style}>
      {busy === 'resend' ? 'Sending…' : 'Resend'}
    </button>
    <button type="button" disabled={disabled || !!busy} onClick={() => run('cancel')} style={style}>
      {busy === 'cancel' ? 'Cancelling…' : 'Cancel'}
    </button>
  </>
}
